import logging
import os
import uuid
from datetime import datetime, timedelta, timezone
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
from mistralai.client.errors.mistralerror import MistralError
from rag_service import (
    answer_question,
    generate_flashcards,
    generate_quiz,
    generate_summary,
    grade_answer,
    parse_and_chunk,
    rank_chunks,
)
from voice_service import synthesize_speech, transcribe_audio
from storage_service import (
    APP_NAME as STORAGE_APP_NAME,
    build_path,
    get_object,
    guess_content_type,
    init_storage,
    put_object,
)
from gamification import (
    XP_RULES,
    badge_catalog,
    check_new_badges,
    default_stats,
    level_for_xp,
    update_streak,
)
import random
import string
from fastapi.responses import Response

logging.basicConfig(
    level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s"
)
logger = logging.getLogger(__name__)

mongo_url = os.environ["MONGO_URL"]
mongo_client = AsyncIOMotorClient(mongo_url)
db = mongo_client[os.environ["DB_NAME"]]

app = FastAPI(title="Eğitim Koçu API")
api = APIRouter(prefix="/api")


@app.exception_handler(MistralError)
async def mistral_error_handler(request, exc: MistralError):
    """Map upstream Mistral errors (especially 429 rate limits) to user-friendly
    503 responses instead of bubbling them as 500."""
    from fastapi.responses import JSONResponse

    status = getattr(exc, "status_code", 502) or 502
    if status == 429:
        return JSONResponse(
            status_code=503,
            content={
                "detail": "Yapay zekâ servisi şu anda yoğun, lütfen birkaç saniye sonra tekrar dene."
            },
        )
    return JSONResponse(
        status_code=502,
        content={"detail": "Yapay zekâ servisi geçici bir hata verdi, lütfen tekrar dene."},
    )


@app.on_event("startup")
async def on_startup():
    # TTL index on quizzes (auto-purge after 7 days)
    try:
        await db.quizzes.create_index(
            "created_at_dt", expireAfterSeconds=7 * 24 * 60 * 60
        )
    except Exception as e:
        logger.warning("quiz TTL index init: %s", e)
    # Init object storage session key
    try:
        init_storage()
        logger.info("Object storage initialised")
    except Exception as e:
        logger.warning("Storage init deferred: %s", e)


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
        return await cursor.to_list(500)
    # Student: public OR assigned via any class they belong to
    classes = await db.classes.find({"student_ids": user["id"]}, {"_id": 0}).to_list(500)
    class_lib_ids = []
    for c in classes:
        class_lib_ids.extend(c.get("library_ids", []))
    query = {"$or": [{"is_public": True}, {"id": {"$in": class_lib_ids}}]}
    return await db.libraries.find(query, {"_id": 0}).to_list(500)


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
    if user["role"] == "teacher":
        if lib.get("owner_id") != user["id"]:
            raise HTTPException(status_code=403, detail="Yetkiniz yok")
        return lib
    # student: allow if public OR assigned to a class they belong to
    if lib.get("is_public"):
        return lib
    classes = await db.classes.find(
        {"student_ids": user["id"], "library_ids": library_id}, {"_id": 0}
    ).to_list(1)
    if classes:
        return lib
    raise HTTPException(status_code=403, detail="Bu kütüphane sana açık değil")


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

    # Server-side XP award (only for students, only when message persisted).
    xp = None
    if user["role"] == "student":
        xp = await _award_xp(user["id"], "chat_question")
    return {
        "user_message": user_msg,
        "assistant_message": asst_msg,
        "xp": xp,
    }


# ---------------------------------------------------------------------------
# Generation endpoints (flashcards, quiz, summary)
# ---------------------------------------------------------------------------


@api.post("/flashcards")
async def flashcards(payload: TopicIn, user: dict = Depends(get_current_user)):
    await _check_library_access(payload.library_id, user)
    chunks = await _retrieve(payload.library_id, payload.topic, top_k=6)
    result = await generate_flashcards(payload.topic, chunks, n=8)
    xp = None
    if user["role"] == "student" and not result.get("empty"):
        xp = await _award_xp(user["id"], "flashcard_viewed")
    return {**result, "xp": xp}


@api.post("/quiz")
async def quiz(payload: TopicIn, user: dict = Depends(get_current_user)):
    await _check_library_access(payload.library_id, user)
    chunks = await _retrieve(payload.library_id, payload.topic, top_k=6)
    result = await generate_quiz(payload.topic, chunks, n_mcq=4, n_open=2)
    if result.get("empty") or not result.get("questions"):
        return result
    # Persist quiz so answers can be validated server-side
    quiz_doc = {
        "id": new_id(),
        "user_id": user["id"],
        "library_id": payload.library_id,
        "topic": payload.topic,
        "questions": result["questions"],
        "attempts": {},  # {question_idx (str): {answer, correct, created_at}}
        "created_at": now_iso(),
        "created_at_dt": datetime.now(timezone.utc),
    }
    await db.quizzes.insert_one(quiz_doc)
    quiz_doc.pop("_id", None)
    return {
        "quiz_id": quiz_doc["id"],
        "questions": [
            # Strip server-only fields (answer, explanation) for security.
            {
                "type": q.get("type"),
                "question": q.get("question"),
                "options": q.get("options") or [],
            }
            for q in result["questions"]
        ],
        "sources": result.get("sources", []),
    }


class QuizAnswerIn(BaseModel):
    question_idx: int
    answer: str


@api.post("/quizzes/{quiz_id}/answer")
async def quiz_answer(
    quiz_id: str, payload: QuizAnswerIn, user: dict = Depends(get_current_user)
):
    qz = await db.quizzes.find_one({"id": quiz_id, "user_id": user["id"]})
    if not qz:
        raise HTTPException(status_code=404, detail="Quiz bulunamadı")
    if payload.question_idx < 0 or payload.question_idx >= len(qz["questions"]):
        raise HTTPException(status_code=400, detail="Geçersiz soru indeksi")
    key = str(payload.question_idx)
    if key in qz.get("attempts", {}):
        raise HTTPException(status_code=409, detail="Bu soru zaten cevaplandı")

    q = qz["questions"][payload.question_idx]
    qtype = q.get("type", "open")
    student_answer = payload.answer
    if qtype == "mcq":
        a = str(q.get("answer") or "").strip().lower()
        p = str(student_answer).strip().lower()
        correct = p == a or (a and (p in a or a in p))
        score = 100 if correct else 0
        feedback = "Doğru!" if correct else f"Doğru cevap: {q.get('answer')}"
    else:
        # Open question: use LLM grader (server-side authoritative)
        try:
            graded = await grade_answer(q, student_answer)
        except Exception as e:
            logger.exception("grade error")
            raise HTTPException(status_code=502, detail=f"Değerlendirme hatası: {e}")
        correct = bool(graded.get("correct"))
        score = int(graded.get("score") or (100 if correct else 0))
        feedback = str(graded.get("feedback") or "")

    attempt = {
        "answer": student_answer,
        "correct": correct,
        "score": score,
        "feedback": feedback,
        "created_at": now_iso(),
    }
    await db.quizzes.update_one(
        {"id": quiz_id}, {"$set": {f"attempts.{key}": attempt}}
    )

    xp = None
    if user["role"] == "student":
        xp = await _award_xp(
            user["id"], "quiz_correct" if correct else "quiz_wrong"
        )
        # Check if this was the last unanswered question and all correct → bonus
        new_attempts = {**qz.get("attempts", {}), key: attempt}
        if len(new_attempts) == len(qz["questions"]) and all(
            a.get("correct") for a in new_attempts.values()
        ):
            bonus = await _award_xp(user["id"], "quiz_perfect_bonus")
            xp["xp_delta"] = xp.get("xp_delta", 0) + bonus.get("xp_delta", 0)
            xp["new_badges"] = (xp.get("new_badges") or []) + (
                bonus.get("new_badges") or []
            )

    return {
        "correct": correct,
        "score": score,
        "feedback": feedback,
        "answer": q.get("answer"),
        "xp": xp,
    }


@api.post("/summary")
async def summary(payload: TopicIn, user: dict = Depends(get_current_user)):
    await _check_library_access(payload.library_id, user)
    chunks = await _retrieve(payload.library_id, payload.topic, top_k=8)
    result = await generate_summary(payload.topic, chunks)
    xp = None
    if user["role"] == "student" and not result.get("empty"):
        xp = await _award_xp(user["id"], "summary_generated")
    return {**result, "xp": xp}


# ---------------------------------------------------------------------------
# Gamification (XP / Level / Streak / Badges)
# ---------------------------------------------------------------------------


from gamification import DAILY_CAPS  # noqa: E402


async def _award_xp(
    user_id: str, kind: str, extra: int = 0, cap_aware: bool = True
) -> dict:
    """Add XP for an event and persist. Enforces per-kind daily caps when
    `cap_aware=True`. Returns updated stats and any newly earned badges.

    Returns {"awarded": bool, "stats": ..., "new_badges": [...], "xp_delta": int}
    awarded=False means daily cap reached and no XP was added.
    """
    if kind not in XP_RULES:
        raise ValueError(f"Unknown XP kind: {kind}")

    stats_doc = await db.user_stats.find_one({"user_id": user_id}, {"_id": 0})
    if not stats_doc:
        stats_doc = {"user_id": user_id, **default_stats()}

    today = datetime.now(timezone.utc).date().isoformat()
    counters = stats_doc.get("daily_counters", {})
    if counters.get("date") != today:
        counters = {"date": today}
    used = counters.get(kind, 0)
    cap = DAILY_CAPS.get(kind)
    awarded = True
    if cap_aware and cap is not None and used >= cap:
        awarded = False

    delta = 0
    if awarded:
        delta = XP_RULES.get(kind, 0) + extra
        stats_doc["xp"] = stats_doc.get("xp", 0) + delta
        counters[kind] = used + 1
        stats_doc["daily_counters"] = counters

    # Tracking counters (these are independent of XP daily caps — they reflect
    # the user's lifetime activity for badge logic).
    if kind == "chat_question":
        stats_doc["total_questions"] = stats_doc.get("total_questions", 0) + 1
    if kind in ("quiz_correct", "quiz_wrong"):
        stats_doc["total_quiz_attempts"] = stats_doc.get("total_quiz_attempts", 0) + 1
        if kind == "quiz_correct":
            stats_doc["total_quiz_correct"] = (
                stats_doc.get("total_quiz_correct", 0) + 1
            )
    if kind == "quiz_perfect_bonus":
        stats_doc["perfect_quizzes"] = stats_doc.get("perfect_quizzes", 0) + 1

    update_streak(stats_doc)
    newly = check_new_badges(stats_doc)
    await db.user_stats.update_one(
        {"user_id": user_id}, {"$set": stats_doc}, upsert=True
    )
    return {
        "awarded": awarded,
        "stats": stats_doc,
        "new_badges": newly,
        "xp_delta": delta,
    }


@api.get("/me/stats")
async def get_my_stats(user: dict = Depends(get_current_user)):
    stats_doc = await db.user_stats.find_one({"user_id": user["id"]}, {"_id": 0})
    if not stats_doc:
        stats_doc = {"user_id": user["id"], **default_stats()}
    level = level_for_xp(stats_doc.get("xp", 0))
    earned_keys = set(stats_doc.get("badges", []))
    catalog = [
        {**b, "earned": b["key"] in earned_keys} for b in badge_catalog()
    ]
    return {
        "stats": stats_doc,
        "level": level,
        "badges": catalog,
    }


# ---------------------------------------------------------------------------
# Classes (Sınıflar) — teacher creates, student joins via 6-digit code
# ---------------------------------------------------------------------------


def _gen_invite_code() -> str:
    return "".join(random.choices(string.ascii_uppercase + string.digits, k=6))


class ClassCreate(BaseModel):
    name: str = Field(min_length=1)
    description: str = ""


class JoinClassIn(BaseModel):
    invite_code: str = Field(min_length=4)


class AssignLibraryIn(BaseModel):
    library_id: str


@api.post("/classes")
async def create_class(payload: ClassCreate, user: dict = Depends(require_role("teacher"))):
    code = _gen_invite_code()
    # avoid (extremely unlikely) collision
    while await db.classes.find_one({"invite_code": code}):
        code = _gen_invite_code()
    doc = {
        "id": new_id(),
        "name": payload.name,
        "description": payload.description,
        "owner_id": user["id"],
        "invite_code": code,
        "library_ids": [],
        "student_ids": [],
        "created_at": now_iso(),
    }
    await db.classes.insert_one(doc)
    doc.pop("_id", None)
    return doc


@api.get("/classes")
async def list_classes(user: dict = Depends(get_current_user)):
    if user["role"] == "teacher":
        cursor = db.classes.find({"owner_id": user["id"]}, {"_id": 0})
    else:
        cursor = db.classes.find({"student_ids": user["id"]}, {"_id": 0})
    return await cursor.to_list(500)


@api.post("/classes/join")
async def join_class(payload: JoinClassIn, user: dict = Depends(require_role("student"))):
    klass = await db.classes.find_one({"invite_code": payload.invite_code.upper()})
    if not klass:
        raise HTTPException(status_code=404, detail="Davet kodu bulunamadı")
    if user["id"] in klass.get("student_ids", []):
        klass.pop("_id", None)
        return {"already_member": True, "class": klass}
    await db.classes.update_one(
        {"id": klass["id"]}, {"$addToSet": {"student_ids": user["id"]}}
    )
    klass["student_ids"] = list(set(klass.get("student_ids", []) + [user["id"]]))
    klass.pop("_id", None)
    return {"already_member": False, "class": klass}


@api.post("/classes/{class_id}/assign-library")
async def assign_library(
    class_id: str,
    payload: AssignLibraryIn,
    user: dict = Depends(require_role("teacher")),
):
    klass = await db.classes.find_one({"id": class_id, "owner_id": user["id"]})
    if not klass:
        raise HTTPException(status_code=404, detail="Sınıf bulunamadı")
    lib = await db.libraries.find_one({"id": payload.library_id, "owner_id": user["id"]})
    if not lib:
        raise HTTPException(status_code=404, detail="Kütüphane bulunamadı")
    await db.classes.update_one(
        {"id": class_id}, {"$addToSet": {"library_ids": payload.library_id}}
    )
    return {"ok": True}


@api.delete("/classes/{class_id}/assign-library/{library_id}")
async def unassign_library(
    class_id: str, library_id: str, user: dict = Depends(require_role("teacher"))
):
    res = await db.classes.update_one(
        {"id": class_id, "owner_id": user["id"]},
        {"$pull": {"library_ids": library_id}},
    )
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Sınıf bulunamadı")
    return {"ok": True}


@api.delete("/classes/{class_id}")
async def delete_class(class_id: str, user: dict = Depends(require_role("teacher"))):
    res = await db.classes.delete_one({"id": class_id, "owner_id": user["id"]})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Sınıf bulunamadı")
    return {"ok": True}


# ---------------------------------------------------------------------------
# Voice: STT (whisper) + TTS
# ---------------------------------------------------------------------------


@api.post("/voice/transcribe")
async def voice_transcribe(
    audio: UploadFile = File(...), user: dict = Depends(get_current_user)
):
    content = await audio.read()
    if not content:
        raise HTTPException(status_code=400, detail="Boş ses dosyası")
    try:
        text = await transcribe_audio(content, audio.filename or "audio.webm")
    except Exception as e:
        logger.exception("STT failed")
        raise HTTPException(status_code=502, detail=f"Ses tanıma hatası: {e}")
    return {"text": text}


class TTSIn(BaseModel):
    text: str = Field(min_length=1, max_length=4000)
    voice: str = "nova"


@api.post("/voice/tts")
async def voice_tts(payload: TTSIn, user: dict = Depends(get_current_user)):
    try:
        audio_bytes = await synthesize_speech(payload.text, voice=payload.voice)
    except Exception as e:
        logger.exception("TTS failed")
        raise HTTPException(status_code=502, detail=f"Ses sentezleme hatası: {e}")
    return Response(content=audio_bytes, media_type="audio/mpeg")


# ---------------------------------------------------------------------------
# Analytics (Teacher)
# ---------------------------------------------------------------------------


@api.get("/analytics/overview")
async def analytics_overview(user: dict = Depends(require_role("teacher"))):
    # Find all libraries owned by the teacher
    libs = await db.libraries.find({"owner_id": user["id"]}, {"_id": 0}).to_list(500)
    lib_ids = [l["id"] for l in libs]
    if not lib_ids:
        return {
            "libraries": [],
            "total_threads": 0,
            "total_questions": 0,
            "popular_threads": [],
        }
    # Threads + messages stats
    threads = await db.threads.find({"library_id": {"$in": lib_ids}}, {"_id": 0}).to_list(2000)
    thread_ids = [t["id"] for t in threads]
    msg_count = await db.messages.count_documents(
        {"thread_id": {"$in": thread_ids}, "role": "user"}
    ) if thread_ids else 0

    # Per-library breakdown
    lib_stats = []
    for l in libs:
        t_count = sum(1 for t in threads if t["library_id"] == l["id"])
        # User-questions for that library
        thread_ids_lib = [t["id"] for t in threads if t["library_id"] == l["id"]]
        q_count = (
            await db.messages.count_documents(
                {"thread_id": {"$in": thread_ids_lib}, "role": "user"}
            )
            if thread_ids_lib
            else 0
        )
        lib_stats.append(
            {
                "id": l["id"],
                "name": l["name"],
                "doc_count": l.get("doc_count", 0),
                "chunk_count": l.get("chunk_count", 0),
                "thread_count": t_count,
                "question_count": q_count,
                "is_public": l.get("is_public", False),
            }
        )

    # Popular threads (top 5 by message count not yet computed cheaply; use latest threads)
    popular = sorted(
        threads, key=lambda t: t.get("updated_at", ""), reverse=True
    )[:5]
    return {
        "libraries": lib_stats,
        "total_threads": len(threads),
        "total_questions": msg_count,
        "popular_threads": [
            {
                "id": t["id"],
                "title": t["title"],
                "updated_at": t["updated_at"],
                "library_id": t["library_id"],
            }
            for t in popular
        ],
    }


# ---------------------------------------------------------------------------
# Object Storage: Avatar / Library cover / Attachments
# ---------------------------------------------------------------------------


from fastapi import Header, Query  # noqa: E402


async def _upload_file_to_storage(file: UploadFile, user_id: str, kind: str) -> dict:
    """Upload + record in db.files. Returns the file doc."""
    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="Boş dosya")
    if len(raw) > 15 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Dosya 15MB sınırını aşıyor")
    ext = (file.filename or "").rsplit(".", 1)[-1] if file.filename and "." in file.filename else "bin"
    storage_path = build_path(user_id, ext, kind=kind)
    content_type = file.content_type or guess_content_type(file.filename or "")
    try:
        result = put_object(storage_path, raw, content_type)
    except Exception as e:
        logger.exception("Storage upload failed")
        raise HTTPException(status_code=502, detail=f"Dosya yüklenemedi: {e}")
    file_id = new_id()
    file_doc = {
        "id": file_id,
        "storage_path": result["path"],
        "original_filename": file.filename or "file",
        "content_type": content_type,
        "size": result.get("size", len(raw)),
        "owner_id": user_id,
        "kind": kind,
        "is_deleted": False,
        "created_at": now_iso(),
    }
    await db.files.insert_one(file_doc)
    file_doc.pop("_id", None)
    return file_doc


@api.post("/me/avatar")
async def upload_avatar(
    file: UploadFile = File(...), user: dict = Depends(get_current_user)
):
    if not (file.content_type or "").startswith("image/"):
        raise HTTPException(status_code=400, detail="Yalnızca resim yüklenebilir")
    file_doc = await _upload_file_to_storage(file, user["id"], "avatars")
    # Soft-delete previous avatar
    prev = await db.users.find_one({"id": user["id"]})
    if prev and prev.get("avatar_file_id"):
        await db.files.update_one(
            {"id": prev["avatar_file_id"]}, {"$set": {"is_deleted": True}}
        )
    await db.users.update_one(
        {"id": user["id"]}, {"$set": {"avatar_file_id": file_doc["id"]}}
    )
    return {
        "file_id": file_doc["id"],
        "url": f"/api/files/{file_doc['id']}",
    }


@api.post("/libraries/{library_id}/cover")
async def upload_library_cover(
    library_id: str,
    file: UploadFile = File(...),
    user: dict = Depends(require_role("teacher")),
):
    lib = await db.libraries.find_one({"id": library_id, "owner_id": user["id"]})
    if not lib:
        raise HTTPException(status_code=404, detail="Kütüphane bulunamadı")
    if not (file.content_type or "").startswith("image/"):
        raise HTTPException(status_code=400, detail="Yalnızca resim yüklenebilir")
    file_doc = await _upload_file_to_storage(file, user["id"], "library-covers")
    # Soft-delete previous cover
    if lib.get("cover_file_id"):
        await db.files.update_one(
            {"id": lib["cover_file_id"]}, {"$set": {"is_deleted": True}}
        )
    await db.libraries.update_one(
        {"id": library_id}, {"$set": {"cover_file_id": file_doc["id"]}}
    )
    return {"file_id": file_doc["id"], "url": f"/api/files/{file_doc['id']}"}


@api.post("/libraries/{library_id}/attachments")
async def add_attachment(
    library_id: str,
    file: UploadFile = File(...),
    user: dict = Depends(require_role("teacher")),
):
    lib = await db.libraries.find_one({"id": library_id, "owner_id": user["id"]})
    if not lib:
        raise HTTPException(status_code=404, detail="Kütüphane bulunamadı")
    file_doc = await _upload_file_to_storage(file, user["id"], "attachments")
    att = {
        "id": new_id(),
        "library_id": library_id,
        "file_id": file_doc["id"],
        "name": file.filename or "ek",
        "content_type": file_doc["content_type"],
        "size": file_doc["size"],
        "created_at": now_iso(),
    }
    await db.attachments.insert_one(att)
    att.pop("_id", None)
    return att


@api.get("/libraries/{library_id}/attachments")
async def list_attachments(library_id: str, user: dict = Depends(get_current_user)):
    await _check_library_access(library_id, user)
    items = await db.attachments.find(
        {"library_id": library_id}, {"_id": 0}
    ).to_list(500)
    return items


@api.delete("/attachments/{attachment_id}")
async def delete_attachment(
    attachment_id: str, user: dict = Depends(require_role("teacher"))
):
    att = await db.attachments.find_one({"id": attachment_id})
    if not att:
        raise HTTPException(status_code=404, detail="Ek bulunamadı")
    lib = await db.libraries.find_one(
        {"id": att["library_id"], "owner_id": user["id"]}
    )
    if not lib:
        raise HTTPException(status_code=403, detail="Yetkiniz yok")
    await db.files.update_one(
        {"id": att["file_id"]}, {"$set": {"is_deleted": True}}
    )
    await db.attachments.delete_one({"id": attachment_id})
    return {"ok": True}


@api.get("/files/{file_id}")
async def download_file(
    file_id: str,
    authorization: Optional[str] = Header(None),
    auth: Optional[str] = Query(None),
):
    # Support both header and query-string auth (so <img src> can include ?auth=)
    token = None
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization[7:]
    elif auth:
        token = auth
    if not token:
        raise HTTPException(status_code=401, detail="Yetkilendirme gerekli")
    try:
        from auth import decode_token

        decode_token(token)
    except Exception:
        raise HTTPException(status_code=401, detail="Geçersiz token")

    file_doc = await db.files.find_one(
        {"id": file_id, "is_deleted": False}, {"_id": 0}
    )
    if not file_doc:
        raise HTTPException(status_code=404, detail="Dosya bulunamadı")
    try:
        data, ctype = get_object(file_doc["storage_path"])
    except Exception as e:
        logger.exception("Storage download failed")
        raise HTTPException(status_code=502, detail=f"Dosya indirilemedi: {e}")
    return Response(
        content=data,
        media_type=file_doc.get("content_type", ctype),
        headers={
            "Cache-Control": "private, max-age=300",
            "Content-Disposition": f'inline; filename="{file_doc["original_filename"]}"',
        },
    )


# ---------------------------------------------------------------------------
# Leaderboard (per class, weekly)
# ---------------------------------------------------------------------------


@api.get("/classes/{class_id}/leaderboard")
async def class_leaderboard(
    class_id: str,
    period: str = Query("weekly", pattern="^(weekly|all)$"),
    user: dict = Depends(get_current_user),
):
    klass = await db.classes.find_one({"id": class_id}, {"_id": 0})
    if not klass:
        raise HTTPException(status_code=404, detail="Sınıf bulunamadı")
    if user["role"] == "teacher" and klass.get("owner_id") != user["id"]:
        raise HTTPException(status_code=403, detail="Yetkiniz yok")
    if user["role"] == "student" and user["id"] not in klass.get("student_ids", []):
        raise HTTPException(status_code=403, detail="Bu sınıfın üyesi değilsin")

    student_ids = klass.get("student_ids", [])
    if not student_ids:
        return {"period": period, "entries": []}

    # Fetch users + their stats
    users = await db.users.find(
        {"id": {"$in": student_ids}}, {"_id": 0, "password_hash": 0}
    ).to_list(500)
    stats = await db.user_stats.find(
        {"user_id": {"$in": student_ids}}, {"_id": 0}
    ).to_list(500)
    stats_by_id = {s["user_id"]: s for s in stats}

    week_ago = datetime.now(timezone.utc) - timedelta(days=7)

    entries = []
    for u in users:
        s = stats_by_id.get(u["id"], {})
        if period == "weekly":
            # Approximate weekly XP from quiz attempts in last 7 days
            week_xp = 0
            week_quizzes = await db.quizzes.find(
                {"user_id": u["id"], "created_at_dt": {"$gte": week_ago}}, {"_id": 0}
            ).to_list(500)
            for qz in week_quizzes:
                for att in (qz.get("attempts") or {}).values():
                    week_xp += XP_RULES["quiz_correct"] if att.get("correct") else XP_RULES["quiz_wrong"]
            # Add chat questions from last 7 days
            user_threads = await db.threads.find(
                {"user_id": u["id"]}, {"_id": 0}
            ).to_list(500)
            thread_ids_u = [t["id"] for t in user_threads]
            if thread_ids_u:
                from bson.codec_options import CodecOptions  # noqa: F401

                week_iso = week_ago.isoformat()
                msg_cnt = await db.messages.count_documents(
                    {
                        "thread_id": {"$in": thread_ids_u},
                        "role": "user",
                        "created_at": {"$gte": week_iso},
                    }
                )
                week_xp += msg_cnt * XP_RULES["chat_question"]
            score = week_xp
        else:
            score = s.get("xp", 0)
        entries.append(
            {
                "user_id": u["id"],
                "full_name": u["full_name"],
                "email": u["email"],
                "avatar_file_id": u.get("avatar_file_id"),
                "xp": s.get("xp", 0),
                "streak_days": s.get("streak_days", 0),
                "score": score,
            }
        )
    entries.sort(key=lambda e: e["score"], reverse=True)
    for i, e in enumerate(entries):
        e["rank"] = i + 1
    return {"period": period, "entries": entries}


# ---------------------------------------------------------------------------
# Social Feed (posts + comments + likes)
# ---------------------------------------------------------------------------


class PostCreate(BaseModel):
    content_json: dict  # Lexical editor state JSON
    content_text: str = Field(min_length=1, max_length=10000)
    is_question: bool = False
    library_id: Optional[str] = None
    class_id: Optional[str] = None


class CommentCreate(BaseModel):
    content_text: str = Field(min_length=1, max_length=5000)
    content_json: Optional[dict] = None


@api.post("/feed/posts")
async def create_post(payload: PostCreate, user: dict = Depends(get_current_user)):
    doc = {
        "id": new_id(),
        "author_id": user["id"],
        "author_name": user.get("email", "").split("@")[0],
        "author_role": user["role"],
        "content_json": payload.content_json,
        "content_text": payload.content_text,
        "is_question": payload.is_question,
        "library_id": payload.library_id,
        "class_id": payload.class_id,
        "like_user_ids": [],
        "comment_count": 0,
        "created_at": now_iso(),
        "created_at_dt": datetime.now(timezone.utc),
    }
    db_user = await db.users.find_one({"id": user["id"]}, {"full_name": 1})
    if db_user:
        doc["author_name"] = db_user.get("full_name") or doc["author_name"]
    await db.posts.insert_one(doc)
    doc.pop("_id", None)
    return doc


@api.get("/feed/posts")
async def list_posts(
    class_id: Optional[str] = Query(None),
    only_questions: bool = Query(False),
    limit: int = Query(50, le=200),
    user: dict = Depends(get_current_user),
):
    q: dict = {}
    if class_id:
        q["class_id"] = class_id
    if only_questions:
        q["is_question"] = True
    cursor = db.posts.find(q, {"_id": 0}).sort("created_at_dt", -1).limit(limit)
    posts = await cursor.to_list(limit)
    # mark liked_by_me
    for p in posts:
        p["liked_by_me"] = user["id"] in (p.get("like_user_ids") or [])
        p["like_count"] = len(p.get("like_user_ids") or [])
        p.pop("like_user_ids", None)
        # Avatar id
        author = await db.users.find_one(
            {"id": p["author_id"]}, {"avatar_file_id": 1}
        )
        p["author_avatar_file_id"] = author.get("avatar_file_id") if author else None
    return posts


@api.get("/feed/posts/{post_id}")
async def get_post(post_id: str, user: dict = Depends(get_current_user)):
    post = await db.posts.find_one({"id": post_id}, {"_id": 0})
    if not post:
        raise HTTPException(status_code=404, detail="Gönderi bulunamadı")
    post["liked_by_me"] = user["id"] in (post.get("like_user_ids") or [])
    post["like_count"] = len(post.get("like_user_ids") or [])
    post.pop("like_user_ids", None)
    comments = (
        await db.comments.find({"post_id": post_id}, {"_id": 0})
        .sort("created_at", 1)
        .to_list(500)
    )
    for c in comments:
        au = await db.users.find_one(
            {"id": c["author_id"]}, {"avatar_file_id": 1, "full_name": 1}
        )
        c["author_avatar_file_id"] = au.get("avatar_file_id") if au else None
    return {"post": post, "comments": comments}


@api.post("/feed/posts/{post_id}/like")
async def toggle_like(post_id: str, user: dict = Depends(get_current_user)):
    post = await db.posts.find_one({"id": post_id})
    if not post:
        raise HTTPException(status_code=404, detail="Gönderi bulunamadı")
    likes = set(post.get("like_user_ids") or [])
    if user["id"] in likes:
        likes.discard(user["id"])
        action = "unliked"
    else:
        likes.add(user["id"])
        action = "liked"
    await db.posts.update_one(
        {"id": post_id}, {"$set": {"like_user_ids": list(likes)}}
    )
    return {"action": action, "like_count": len(likes)}


@api.post("/feed/posts/{post_id}/comments")
async def add_comment(
    post_id: str, payload: CommentCreate, user: dict = Depends(get_current_user)
):
    post = await db.posts.find_one({"id": post_id})
    if not post:
        raise HTTPException(status_code=404, detail="Gönderi bulunamadı")
    db_user = await db.users.find_one({"id": user["id"]}, {"full_name": 1})
    doc = {
        "id": new_id(),
        "post_id": post_id,
        "author_id": user["id"],
        "author_name": (db_user or {}).get("full_name", user["email"]),
        "author_role": user["role"],
        "content_text": payload.content_text,
        "content_json": payload.content_json,
        "created_at": now_iso(),
    }
    await db.comments.insert_one(doc)
    await db.posts.update_one({"id": post_id}, {"$inc": {"comment_count": 1}})
    doc.pop("_id", None)
    return doc


@api.delete("/feed/posts/{post_id}")
async def delete_post(post_id: str, user: dict = Depends(get_current_user)):
    post = await db.posts.find_one({"id": post_id})
    if not post:
        raise HTTPException(status_code=404, detail="Gönderi bulunamadı")
    if post.get("author_id") != user["id"]:
        raise HTTPException(status_code=403, detail="Sadece kendi gönderini silebilirsin")
    await db.posts.delete_one({"id": post_id})
    await db.comments.delete_many({"post_id": post_id})
    return {"ok": True}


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
