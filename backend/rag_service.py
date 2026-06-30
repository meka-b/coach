"""Chunking, embedding, retrieval, and generation flows for the
Egitim Kocu RAG system."""
import json
import math
import re
from typing import Iterable

from mistral_service import chat_complete, chat_complete_json, embed_texts


# ---------------------------------------------------------------------------
# Chunking
# ---------------------------------------------------------------------------


def chunk_markdown(text: str, max_chars: int = 900) -> list[str]:
    """Split markdown into chunks, preferring paragraph boundaries."""
    text = text.strip()
    if not text:
        return []
    paragraphs = [p.strip() for p in re.split(r"\n\s*\n", text) if p.strip()]
    chunks: list[str] = []
    buf = ""
    for p in paragraphs:
        if len(buf) + len(p) + 2 <= max_chars:
            buf = f"{buf}\n\n{p}".strip()
        else:
            if buf:
                chunks.append(buf)
            if len(p) <= max_chars:
                buf = p
            else:
                # split long paragraph
                for i in range(0, len(p), max_chars):
                    chunks.append(p[i : i + max_chars])
                buf = ""
    if buf:
        chunks.append(buf)
    return chunks


def chunk_json(data) -> list[str]:
    """Flatten a JSON document into a list of text chunks."""
    chunks: list[str] = []

    def walk(node, path: str = ""):
        if isinstance(node, dict):
            # If it has descriptive keys, emit the dict as a chunk
            text_parts = []
            for k, v in node.items():
                if isinstance(v, (str, int, float, bool)):
                    text_parts.append(f"{k}: {v}")
                else:
                    walk(v, f"{path}.{k}" if path else k)
            if text_parts:
                header = f"[{path}] " if path else ""
                chunks.append(header + " | ".join(text_parts))
        elif isinstance(node, list):
            for i, item in enumerate(node):
                walk(item, f"{path}[{i}]" if path else f"[{i}]")
        else:
            chunks.append(f"[{path}] {node}" if path else str(node))

    walk(data)
    # Merge very short chunks
    merged: list[str] = []
    buf = ""
    for c in chunks:
        if len(buf) + len(c) < 800:
            buf = f"{buf}\n{c}".strip()
        else:
            if buf:
                merged.append(buf)
            buf = c
    if buf:
        merged.append(buf)
    return merged


def parse_and_chunk(filename: str, content_bytes: bytes) -> list[str]:
    text = content_bytes.decode("utf-8", errors="ignore")
    lower = filename.lower()
    if lower.endswith(".json"):
        try:
            data = json.loads(text)
            return chunk_json(data)
        except json.JSONDecodeError:
            return chunk_markdown(text)
    return chunk_markdown(text)


# ---------------------------------------------------------------------------
# Vector similarity
# ---------------------------------------------------------------------------


def cosine_similarity(a: list[float], b: list[float]) -> float:
    dot = 0.0
    na = 0.0
    nb = 0.0
    for x, y in zip(a, b):
        dot += x * y
        na += x * x
        nb += y * y
    if na == 0 or nb == 0:
        return 0.0
    return dot / (math.sqrt(na) * math.sqrt(nb))


def rank_chunks(query_emb: list[float], chunks: Iterable[dict], top_k: int = 5) -> list[dict]:
    scored = []
    for c in chunks:
        s = cosine_similarity(query_emb, c["embedding"])
        scored.append((s, c))
    scored.sort(key=lambda x: x[0], reverse=True)
    return [{**c, "score": s} for s, c in scored[:top_k]]


# ---------------------------------------------------------------------------
# Prompt builders & generation
# ---------------------------------------------------------------------------


def _format_context(chunks: list[dict]) -> str:
    parts = []
    for c in chunks:
        label = f"{c['document_name']} (parça {c['chunk_index'] + 1})"
        parts.append(f"[{label}]\n{c['text']}")
    return "\n\n---\n\n".join(parts)


async def answer_question(question: str, chunks: list[dict]) -> dict:
    """Return {"answer": str, "sources": [{document_name, chunk_index, ...}]}."""
    if not chunks:
        return {
            "answer": "Bu konuda kütüphanede bilgi bulamadım.",
            "sources": [],
        }
    context = _format_context(chunks)
    system = (
        "Sen Türkçe konuşan bir eğitim koçusun. SADECE sana verilen 'KAYNAK' içeriğini "
        "kullanarak öğrencinin sorusunu cevapla. Kaynak dışı bilgi ekleme. Eğer cevap "
        "kaynakta yoksa kesinlikle 'Bu konuda kütüphanede bilgi bulamadım.' yaz. "
        "Cevabını verirken kullandığın bilgileri köşeli parantezle belirt, ör: "
        "[Doküman Adı (parça 2)]. Türkçe ve anlaşılır cevap ver."
    )
    user = f"KAYNAK:\n{context}\n\nSORU:\n{question}"
    answer = await chat_complete(
        [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ]
    )
    return {
        "answer": answer,
        "sources": [
            {
                "document_id": c["document_id"],
                "document_name": c["document_name"],
                "chunk_index": c["chunk_index"],
                "score": round(c.get("score", 0.0), 4),
                "snippet": c["text"][:240],
            }
            for c in chunks
        ],
    }


async def generate_flashcards(topic: str, chunks: list[dict], n: int = 8) -> dict:
    if not chunks:
        return {"flashcards": [], "sources": [], "empty": True}
    context = _format_context(chunks)
    system = (
        "Sen Türkçe eğitim materyali hazırlayan bir asistansın. Verilen kaynaktan "
        "yararlanarak öğrenme kartı (flashcard) üreteceksin. JSON formatında "
        "üret: {\"flashcards\": [{\"front\": \"...\", \"back\": \"...\"}]}. "
        "Sadece kaynaktaki bilgiyi kullan, halüsinasyon yok."
    )
    user = (
        f"KAYNAK:\n{context}\n\nKonu: {topic}\n\n"
        f"Lütfen {n} adet yüksek kaliteli bilgi kartı üret. Her kartın 'front' "
        "kısmında kısa soru/kavram, 'back' kısmında öz cevap olsun. "
        "Sadece JSON döndür."
    )
    parsed = await chat_complete_json(
        [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ]
    )
    cards = parsed.get("flashcards") or []
    return {
        "flashcards": cards,
        "sources": [
            {
                "document_id": c["document_id"],
                "document_name": c["document_name"],
                "chunk_index": c["chunk_index"],
            }
            for c in chunks
        ],
        "empty": False,
    }


async def generate_quiz(topic: str, chunks: list[dict], n_mcq: int = 4, n_open: int = 2) -> dict:
    if not chunks:
        return {"questions": [], "sources": [], "empty": True}
    context = _format_context(chunks)
    system = (
        "Sen Türkçe quiz üreten bir asistansın. Verilen kaynaktan yararlanarak "
        "JSON formatında çoktan seçmeli ve açık uçlu sorular üret: "
        "{\"questions\": [{\"type\": \"mcq\"|\"open\", \"question\": \"...\", "
        "\"options\": [\"A\",\"B\",\"C\",\"D\"], \"answer\": \"...\", "
        "\"explanation\": \"...\"}]}. MCQ için 4 seçenek ve doğru seçeneğin metni "
        "'answer' alanında olmalı. Açık uçlular için 'options' boş bırakılabilir. "
        "Halüsinasyon yapma."
    )
    user = (
        f"KAYNAK:\n{context}\n\nKonu: {topic}\n\n"
        f"{n_mcq} çoktan seçmeli + {n_open} açık uçlu soru üret. Sadece JSON döndür."
    )
    parsed = await chat_complete_json(
        [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ]
    )
    qs = parsed.get("questions") or []
    return {
        "questions": qs,
        "sources": [
            {
                "document_id": c["document_id"],
                "document_name": c["document_name"],
                "chunk_index": c["chunk_index"],
            }
            for c in chunks
        ],
        "empty": False,
    }


async def grade_answer(question: dict, student_answer: str) -> dict:
    """Use the model to grade an open-ended or MCQ answer."""
    system = (
        "Sen Türkçe değerlendirme yapan bir öğretmensin. Öğrencinin cevabını "
        "doğru cevapla karşılaştır ve JSON döndür: "
        "{\"correct\": true|false, \"score\": 0-100, \"feedback\": \"...\"}."
    )
    user = (
        f"Soru: {question.get('question')}\n"
        f"Doğru cevap: {question.get('answer')}\n"
        f"Öğrencinin cevabı: {student_answer}\n\nDeğerlendir ve JSON döndür."
    )
    return await chat_complete_json(
        [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ]
    )


async def generate_summary(topic: str, chunks: list[dict]) -> dict:
    if not chunks:
        return {"summary": "", "key_concepts": [], "sources": [], "empty": True}
    context = _format_context(chunks)
    system = (
        "Sen Türkçe özet hazırlayan bir asistansın. SADECE verilen kaynaktan "
        "yararlanarak madde madde özet ve ana kavramlar listesi üret. "
        "JSON formatında döndür: {\"summary_points\": [\"madde1\", ...], "
        "\"key_concepts\": [{\"term\": \"...\", \"definition\": \"...\"}]}. "
        "Halüsinasyon yok."
    )
    user = (
        f"KAYNAK:\n{context}\n\nKonu: {topic}\n\nLütfen kapsamlı, madde madde "
        "özet ve ana kavramlar listesi üret. Sadece JSON döndür."
    )
    parsed = await chat_complete_json(
        [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ]
    )
    return {
        "summary_points": parsed.get("summary_points") or [],
        "key_concepts": parsed.get("key_concepts") or [],
        "sources": [
            {
                "document_id": c["document_id"],
                "document_name": c["document_name"],
                "chunk_index": c["chunk_index"],
            }
            for c in chunks
        ],
        "empty": False,
    }
