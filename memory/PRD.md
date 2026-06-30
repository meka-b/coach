# Eğitim Koçu — Ürün Gereksinim Dokümanı (PRD)

## Original Problem Statement (Turkish)
Eğitim Koçu — RAG Tabanlı Öğrenme Asistanı. Öğrencilerin, öğretmenlerin yüklediği .md ve .json bilgi kütüphaneleri üzerinden sohbet edebileceği, bilgi kartı/quiz/özet üretebileceği bir uygulama.

## User Personas
- **Öğretmen (Teacher / admin)**: Kütüphane oluşturur, .md/.json dosyaları yükler (chunking + Mistral embedding), kütüphaneyi öğrencilere açar/kapatır.
- **Öğrenci (Student)**: Açık kütüphanelerden yararlanır. Sohbet açar, dört modda (Sohbet, Bilgi Kartı, Quiz, Özet) çalışır.

## Core Requirements (Static)
- RAG: cevaplar SADECE kütüphaneden gelir, kaynak alıntılı; halüsinasyon yok.
- 4 mod (chat/flashcard/quiz/summary), her biri kütüphane bağlamlı.
- JWT auth (öğretmen/öğrenci rolleri).
- Mistral chat + mistral-embed embeddings.

## Architecture
- Backend: FastAPI + Motor (Mongo). Modüller: `server.py`, `auth.py`, `mistral_service.py`, `rag_service.py`.
- Frontend: React 19 + Tailwind + framer-motion + sonner + shadcn ui.
- DB collections: `users`, `libraries`, `documents`, `chunks` (with embedding[]), `threads`, `messages`.

## What's Implemented (2026-02)
- [x] Auth (register/login/me) + role gating
- [x] Library CRUD + öğrencilere açma/kapama toggle
- [x] Document upload (.md/.json), chunking, mistral-embed embedding storage
- [x] Cosine similarity retrieval, top-k
- [x] Chat threads + messages with source citations
- [x] Flashcard üretimi (JSON mode, çevrilebilir 3D kart UI)
- [x] Quiz üretimi (MCQ + open) + grade endpoint (LLM-based open eval)
- [x] Özet üretimi (madde madde + ana kavramlar)
- [x] Neo-brutalist design system

## Prioritized Backlog
- P1: Streaming chat responses (SSE)
- P1: Sohbet listesi sidebar (mevcut: ayrı /student sayfasında listeleniyor; thread içinden de erişim)
- P2: Quiz history & öğrenci ilerleme paneli
- P2: Sınıf yönetimi (multi-class, öğrenci atama)
- P2: Re-embedding/ re-index button
- P2: Markdown rendering (mesajlarda)
- P3: Firecrawl integration (URL'den içerik çekme)

## Known Limitations
- Naive cosine similarity (in-memory rank) — moderate corpus sizes only.
- No streaming response yet.
- MCQ answer-option matching uses substring fallback to tolerate "C) ..." prefixes.
