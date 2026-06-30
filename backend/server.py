import logging
import os
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

from fastapi import APIRouter, Depends, FastAPI, File, Form, HTTPException, UploadFile
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, EmailStr, Field
from starlette.middleware.cors import CORSMiddleware

from auth import (
    create_access_token,
    get_current_user,
    hash_password,
    require_role,
    verify_password,
)
from mistral_service import embed_texts
from rag_service import (
    answer_question,
    generate_flashcards,
    generate_quiz,
    generate_summary,
    grade_answer,
    parse_and_chunk,
    rank_chunks,
)

logging.basicConfig(
    level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s"
)
logger = logging.getLogger(__name__)

mongo_url = os.environ["MONGO_URL"]
mongo_client = AsyncIOMotorClient(mongo_url)
db = mongo_client[os.environ["DB_NAME"]]

app = FastAPI(title="Eğitim Koçu API")
api = APIRouter(prefix="/api")


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def new_id() -> str:
    return str(uuid.uuid4())


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------


class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6)
    full_name: str = Field(min_length=1)
    role: str = Field(pattern="^(teacher|student)$")


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class AuthOut(BaseModel):
    token: str
    user: dict


class LibraryCreate(BaseModel):
    name: str = Field(min_length=1)
    description: str = ""


class LibraryUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    is_public: Optional[bool] = None


class ChatThreadCreate(BaseModel):
    title: str = Field(min_length=1)
    library_id: str


class ChatMessageIn(BaseModel):
    question: str


class TopicIn(BaseModel):
    topic: str
    library_id: str


class QuizGradeIn(BaseModel):
    question: dict
    student_answer: str


# ---------------------------------------------------------------------------
# Auth
# ---------------------------------------------------------------------------


@api.post("/auth/register", response_model=AuthOut)
async def register(payload: RegisterIn):
    existing = await db.users.find_one({"email": payload.email.lower()})
    if existing:
        raise HTTPException(status_code=400, detail="Bu e-posta zaten kayıtlı")
    user_id = new_id()
    user_doc = {
        "id": user_id,
        "email": payload.email.lower(),
        "password_hash": hash_password(payload.password),
        "full_name": payload.full_name,
        "role": payload.role,
        "created_at": now_iso(),
    }
    await db.users.insert_one(user_doc)
    token = create_access_token(user_id, payload.role, payload.email.lower())
    return AuthOut(
        token=token,
        user={
            "id": user_id,
            "email": payload.email.lower(),
            "full_name": payload.full_name,
            "role": payload.role,
        },
    )


@api.post("/auth/login", response_model=AuthOut)
async def login(payload: LoginIn):
    user = await db.users.find_one({"email": payload.email.lower()})
    if not user or not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="E-posta veya şifre hatalı")
    token = create_access_token(user["id"], user["role"], user["email"])
    return AuthOut(
        token=token,
        user={
            "id": user["id"],
            "email": user["email"],
            "full_name": user["full_name"],
            "role": user["role"],
        },
    )


@api.get("/auth/me")
async def me(user: dict = Depends(get_current_user)):
    db_user = await db.users.find_one({"id": user["id"]}, {"_id": 0, "password_hash": 0})
    if not db_user:
        raise HTTPException(status_code=404, detail="Kullanıcı bulunamadı")
    return db_user


# ---------------------------------------------------------------------------
# Libraries (teacher manages, both can list)
# ---------------------------------------------------------------------------


@api.post("/libraries")
async def create_library(payload: LibraryCreate, user: dict = Depends(require_role("teacher"))):
    doc = {
        "id": new_id(),
        "name": payload.name,
        "description": payload.description,
        "owner_id": user["id"],
        "owner_email": user["email"],
        "is_public": False,
        "doc_count": 0,
        "chunk_count": 0,
        "created_at": now_iso(),
    }
    await db.libraries.insert_one(doc)
    doc.pop("_id", None)
    return doc


@api.get("/libraries")
async def list_libraries(user: dict = Depends(get_current_user)):
    if user["role"] == "teacher":
        cursor = db.libraries.find({"owner_id": user["id"]}, {"_id": 0})
    else:
        cursor = db.libraries.find({"is_public": True}, {"_id": 0})
    return await cursor.to_list(500)


@api.patch("/libraries/{library_id}")
async def update_library(
    library_id: str,
    payload: LibraryUpdate,
    user: dict = Depends(require_role("teacher")),
):
    lib = await db.libraries.find_one({"id": library_id, "owner_id": user["id"]})
    if not lib:
        raise HTTPException(status_code=404, detail="Kütüphane bulunamadı")
    update = {k: v for k, v in payload.model_dump(exclude_none=True).items()}
    if update:
        await db.libraries.update_one({"id": library_id}, {"$set": update})
    lib = await db.libraries.find_one({"id": library_id}, {"_id": 0})
    return lib


@api.delete("/libraries/{library_id}")
async def delete_library(library_id: str, user: dict = Depends(require_role("teacher"))):
    lib = await db.libraries.find_one({"id": library_id, "owner_id": user["id"]})
    if not lib:
        raise HTTPException(status_code=404, detail="Kütüphane bulunamadı")
    await db.libraries.delete_one({"id": library_id})
    await db.documents.delete_many({"library_id": library_id})
    await db.chunks.delete_many({"library_id": library_id})
    return {"ok": True}


# ---------------------------------------------------------------------------
# Documents / Ingestion
# ---------------------------------------------------------------------------


@api.post("/libraries/{library_id}/documents")
async def upload_document(
    library_id: str,
    file: UploadFile = File(...),
    user: dict = Depends(require_role("teacher")),
):
    lib = await db.libraries.find_one({"id": library_id, "owner_id": user["id"]})
    if not lib:
        raise HTTPException(status_code=404, detail="Kütüphane bulunamadı")

    fname = file.filename or "document"
    lower = fname.lower()
    if not (lower.endswith(".md") or lower.endswith(".json")):
        raise HTTPException(
            status_code=400, detail="Sadece .md ve .json dosyaları desteklenir"
        )

    content = await file.read()
    chunks_text = parse_and_chunk(fname, content)
    if not chunks_text:
        raise HTTPException(status_code=400, detail="Dosya boş veya ayrıştırılamadı")

    try:
        embeddings = await embed_texts(chunks_text)
    except Exception as e:
        logger.exception("Embedding failed: %s", e)
        raise HTTPException(status_code=502, detail=f"Embedding hatası: {e}")

    doc_id = new_id()
    doc = {
        "id": doc_id,
        "library_id": library_id,
        "owner_id": user["id"],
        "name": fname,
        "kind": "json" if lower.endswith(".json") else "md",
        "size_bytes": len(content),
        "chunk_count": len(chunks_text),
        "created_at": now_iso(),
    }
    await db.documents.insert_one(doc)

    chunk_docs = [
        {
            "id": new_id(),
            "library_id": library_id,
            "document_id": doc_id,
            "document_name": fname,
            "chunk_index": i,
            "text": chunks_text[i],
            "embedding": embeddings[i],
            "created_at": now_iso(),
        }
        for i in range(len(chunks_text))
    ]
    if chunk_docs:
        await db.chunks.insert_many(chunk_docs)

    await db.libraries.update_one(
        {"id": library_id},
        {
            "$inc": {"doc_count": 1, "chunk_count": len(chunk_docs)},
        },
    )
    doc.pop("_id", None)
    return doc


@api.get("/libraries/{library_id}/documents")
async def list_documents(library_id: str, user: dict = Depends(get_current_user)):
    lib = await db.libraries.find_one({"id": library_id}, {"_id": 0})
    if not lib:
        raise HTTPException(status_code=404, detail="Kütüphane bulunamadı")
    if user["role"] == "student" and not lib.get("is_public"):
        raise HTTPException(status_code=403, detail="Bu kütüphane öğrenciye kapalı")
    if user["role"] == "teacher" and lib.get("owner_id") != user["id"]:
        raise HTTPException(status_code=403, detail="Yetkiniz yok")
    docs = await db.documents.find({"library_id": library_id}, {"_id": 0}).to_list(500)
    return docs


@api.delete("/documents/{document_id}")
async def delete_document(document_id: str, user: dict = Depends(require_role("teacher"))):
    doc = await db.documents.find_one({"id": document_id, "owner_id": user["id"]})
    if not doc:
        raise HTTPException(status_code=404, detail="Doküman bulunamadı")
    await db.documents.delete_one({"id": document_id})
    await db.chunks.delete_many({"document_id": document_id})
    await db.libraries.update_one(
        {"id": doc["library_id"]},
        {"$inc": {"doc_count": -1, "chunk_count": -doc["chunk_count"]}},
    )
    return {"ok": True}


# ---------------------------------------------------------------------------
# Retrieval helper
# ---------------------------------------------------------------------------


async def _retrieve(library_id: str, query: str, top_k: int = 5) -> list[dict]:
    embs = await embed_texts([query])
    if not embs:
        return []
    q_emb = embs[0]
    all_chunks = await db.chunks.find(
        {"library_id": library_id}, {"_id": 0}
    ).to_list(5000)
    if not all_chunks:
        return []
    return rank_chunks(q_emb, all_chunks, top_k=top_k)


async def _check_library_access(library_id: str, user: dict) -> dict:
    lib = await db.libraries.find_one({"id": library_id}, {"_id": 0})
    if not lib:
        raise HTTPException(status_code=404, detail="Kütüphane bulunamadı")
    if user["role"] == "student" and not lib.get("is_public"):
        raise HTTPException(status_code=403, detail="Bu kütüphane öğrenciye kapalı")
    if user["role"] == "teacher" and lib.get("owner_id") != user["id"]:
        # teachers can still preview their own; for non-owner teachers, deny
        raise HTTPException(status_code=403, detail="Yetkiniz yok")
    return lib


# ---------------------------------------------------------------------------
# Chat threads
# ---------------------------------------------------------------------------


@api.post("/threads")
async def create_thread(payload: ChatThreadCreate, user: dict = Depends(get_current_user)):
    await _check_library_access(payload.library_id, user)
    doc = {
        "id": new_id(),
        "user_id": user["id"],
        "library_id": payload.library_id,
        "title": payload.title,
        "created_at": now_iso(),
        "updated_at": now_iso(),
    }
    await db.threads.insert_one(doc)
    doc.pop("_id", None)
    return doc


@api.get("/threads")
async def list_threads(user: dict = Depends(get_current_user)):
    threads = (
        await db.threads.find({"user_id": user["id"]}, {"_id": 0})
        .sort("updated_at", -1)
        .to_list(500)
    )
    return threads


@api.get("/threads/{thread_id}")
async def get_thread(thread_id: str, user: dict = Depends(get_current_user)):
    thread = await db.threads.find_one(
        {"id": thread_id, "user_id": user["id"]}, {"_id": 0}
    )
    if not thread:
        raise HTTPException(status_code=404, detail="Sohbet bulunamadı")
    messages = (
        await db.messages.find({"thread_id": thread_id}, {"_id": 0})
        .sort("created_at", 1)
        .to_list(1000)
    )
    return {"thread": thread, "messages": messages}


@api.delete("/threads/{thread_id}")
async def delete_thread(thread_id: str, user: dict = Depends(get_current_user)):
    res = await db.threads.delete_one({"id": thread_id, "user_id": user["id"]})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Sohbet bulunamadı")
    await db.messages.delete_many({"thread_id": thread_id})
    return {"ok": True}


@api.post("/threads/{thread_id}/messages")
async def post_message(
    thread_id: str, payload: ChatMessageIn, user: dict = Depends(get_current_user)
):
    thread = await db.threads.find_one({"id": thread_id, "user_id": user["id"]})
    if not thread:
        raise HTTPException(status_code=404, detail="Sohbet bulunamadı")

    library_id = thread["library_id"]
    chunks = await _retrieve(library_id, payload.question, top_k=5)
    result = await answer_question(payload.question, chunks)

    ts = now_iso()
    user_msg = {
        "id": new_id(),
        "thread_id": thread_id,
        "role": "user",
        "content": payload.question,
        "sources": [],
        "created_at": ts,
    }
    asst_msg = {
        "id": new_id(),
        "thread_id": thread_id,
        "role": "assistant",
        "content": result["answer"],
        "sources": result["sources"],
        "created_at": now_iso(),
    }
    await db.messages.insert_many([user_msg, asst_msg])
    await db.threads.update_one(
        {"id": thread_id}, {"$set": {"updated_at": now_iso()}}
    )
    user_msg.pop("_id", None)
    asst_msg.pop("_id", None)
    return {"user_message": user_msg, "assistant_message": asst_msg}


# ---------------------------------------------------------------------------
# Generation endpoints (flashcards, quiz, summary)
# ---------------------------------------------------------------------------


@api.post("/flashcards")
async def flashcards(payload: TopicIn, user: dict = Depends(get_current_user)):
    await _check_library_access(payload.library_id, user)
    chunks = await _retrieve(payload.library_id, payload.topic, top_k=6)
    return await generate_flashcards(payload.topic, chunks, n=8)


@api.post("/quiz")
async def quiz(payload: TopicIn, user: dict = Depends(get_current_user)):
    await _check_library_access(payload.library_id, user)
    chunks = await _retrieve(payload.library_id, payload.topic, top_k=6)
    return await generate_quiz(payload.topic, chunks, n_mcq=4, n_open=2)


@api.post("/quiz/grade")
async def quiz_grade(payload: QuizGradeIn, user: dict = Depends(get_current_user)):
    try:
        return await grade_answer(payload.question, payload.student_answer)
    except Exception as e:
        logger.exception("grade error")
        raise HTTPException(status_code=502, detail=f"Değerlendirme hatası: {e}")


@api.post("/summary")
async def summary(payload: TopicIn, user: dict = Depends(get_current_user)):
    await _check_library_access(payload.library_id, user)
    chunks = await _retrieve(payload.library_id, payload.topic, top_k=8)
    return await generate_summary(payload.topic, chunks)


# ---------------------------------------------------------------------------
# Misc
# ---------------------------------------------------------------------------


@api.get("/")
async def root():
    return {"name": "Eğitim Koçu API", "version": "1.0.0"}


app.include_router(api)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get("CORS_ORIGINS", "*").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("shutdown")
async def shutdown_db_client():
    mongo_client.close()
