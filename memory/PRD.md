# Eğitim Koçu — Ürün Gereksinim Dokümanı (PRD)

## Original Problem Statement (Turkish)
Eğitim Koçu — RAG Tabanlı Öğrenme Asistanı. Öğrencilerin, öğretmenlerin yüklediği .md ve .json bilgi kütüphaneleri üzerinden sohbet edebileceği, bilgi kartı/quiz/özet üretebileceği bir uygulama.

## User Personas
- **Öğretmen**: Kütüphane + sınıf yönetir, dosya yükler, sınıflara kütüphane atar, davet kodu paylaşır, analytics görüntüler.
- **Öğrenci**: Sınıfa katılır veya açık kütüphaneler üzerinde sohbet/flashcard/quiz/özet. XP, seviye, streak, rozet kazanır. Sesli soru sorabilir, cevabı dinleyebilir.

## Core Requirements
- RAG kaynaklı cevaplar + halüsinasyon yok ("Bu konuda kütüphanede bilgi bulamadım.")
- 4 mod (chat/flashcard/quiz/summary)
- JWT auth + öğretmen/öğrenci rolleri
- Mistral chat + mistral-embed embeddings

## Architecture
- Backend: FastAPI + Motor (Mongo), modüller: `server.py`, `auth.py`, `mistral_service.py`, `rag_service.py`, `voice_service.py`, `gamification.py`
- Frontend: React 19 + Tailwind + framer-motion + sonner + shadcn + react-markdown
- DB: users, libraries, documents, chunks (embedding[]), threads, messages, user_stats, classes

## What's Implemented

### Iteration 1 — MVP (2026-02)
- [x] Auth (register/login/me) + role gating
- [x] Library CRUD + is_public toggle
- [x] Document upload (.md/.json) + chunk + Mistral embed
- [x] Cosine RAG retrieval + chat threads with citations
- [x] Flashcards / Quiz (MCQ+open+LLM grade) / Summary
- [x] Neo-brutalist tema

### Iteration 2 — Bug fix
- [x] Doküman silme: window.confirm → in-app ConfirmButton (shadcn AlertDialog)

### Iteration 3 — Gamification + Voice + Sınıf + Analytics + UX
- [x] **Gamification**: XP rules (chat +1, flashcard +2, quiz_correct +10, wrong +2, perfect +25 bonus, summary +3), 100 XP=1 seviye, streak (UTC günlük), 6 rozet (first_question, ten_quizzes, perfect_quiz, streak_7, xp_100, xp_500), `/profile` sayfası, header XP chip, badge unlock toast
- [x] **Sınıf yönetimi**: 6 haneli davet kodu (uppercase alfanümerik), öğrenci kodla katılır, öğretmen kütüphane atar; library access kontrolü `is_public OR class-assigned`
- [x] **Analytics paneli** (öğretmen): KPI'lar (kütüphane/sohbet/soru sayısı), kütüphane kullanım grafiği, son sohbetler
- [x] **Karanlık mod**: localStorage tabanlı toggle, tüm sayfalarda
- [x] **Markdown rendering** (react-markdown + remark-gfm) chat cevaplarında
- [x] **Sesli soru** (OpenAI Whisper, Türkçe, Emergent key)
- [x] **Sesli cevap** (OpenAI TTS, "nova" voice)

### Iteration 4 — Server-side XP doğrulama (Güvenlik)
- [x] **`POST /me/xp` kaldırıldı** (404) — istemci XP atayamaz.
- [x] **Sunucu tarafı XP**: chat/flashcard/summary/quiz endpoint'leri öğrencilere otomatik XP verir (`role=student` filtresi).
- [x] **Quiz güvenliği**: `/quiz` cevap+açıklama döndürmez (sadece sunucu db.quizzes'da saklar). `/quizzes/{id}/answer` ile cevaplama; aynı soruya ikinci deneme → 409. Açık uçlu sorular sunucu tarafında LLM ile değerlendirilir.
- [x] **Perfect quiz bonus**: Tüm sorular doğru tamamlanınca +25 XP otomatik verilir.
- [x] **Günlük cap** (`DAILY_CAPS`): chat 30, flashcard 10, summary 10; cap aşıldığında `awarded=false` döner ama işlem devam eder.
- [x] **Mistral 429 → 503** Türkçe friendly mesaj.

### Iteration 5 — Storage + Leaderboard + TTL + Sticky Sidebar + Social Feed (Lexical)
- [x] **TTL Index** on `db.quizzes.created_at_dt` → 7 günden eski quiz'ler otomatik silinir.
- [x] **Sticky Sidebar** (Sohbetlerim/Topluluk/Liderlik/Profil) tüm panellerde.
- [x] **Object Storage entegrasyonu** (Emergent Object Storage):
  - Avatar: `/me/avatar` upload + soft-delete previous
  - Library cover: `/libraries/{id}/cover`
  - Library attachments (PDF/resim): `/libraries/{id}/attachments` GET/POST + DELETE
  - `/files/{file_id}` - JWT header VEYA `?auth=` query string (img src için)
- [x] **Haftalık Sınıf Liderlik Tablosu**: `/classes/{id}/leaderboard?period=weekly|all`, ilk 3 için podyum görselleştirmesi
- [x] **Genişletilmiş Profil Kartları**: 6 stat (XP, Streak, Quiz Doğru, Doğruluk %, Toplam Soru, Rozet) + AvatarUploader
- [x] **Social Media (Topluluk)**:
  - Lexical rich text editor + özelleştirilmiş toolbar (B/I/U/strike/code/H2/quote/UL/OL/link/undo/redo)
  - Post + Question flag + like + comments + delete (sadece sahibi)
  - `/feed` ve `/feed/:postId`

## Test Coverage
- Iteration 1 (MVP): 17 PASS
- Iteration 2 (delete bug): 5 PASS
- Iteration 3 (gamification): 33+7 PASS
- Iteration 4 (XP security): 29/29 PASS
- Iteration 5 (storage/feed/leaderboard): **23/23 backend + frontend kritik akış PASS**

## Prioritized Backlog
- P1: XP rate-limiting (server-side action verification) - güvenlik
- P1: Streaming chat (SSE)
- P1: Markdown answer streaming + KaTeX (matematik kütüphaneleri için)
- P2: Leaderboard (sınıf içi haftalık skorboard)
- P2: Spaced Repetition (SM-2) flashcard tekrar
- P2: Zayıf konu radar grafiği (öğrenci profili)
- P2: Ödev sistemi (öğretmen task atar, deadline)
- P2: PDF/DOCX yükleme desteği
- P3: PWA + offline flashcard
- P3: Firecrawl entegrasyonu (URL'den kütüphane)
- P3: Veli paneli
- P3: Stripe ile okul aboneliği

## Known Limitations
- Streak UTC tabanlı (timezone awareness yok)
- Naive in-memory cosine ranking (large corpora için Atlas Vector Search önerilir)
- /api/me/xp client-trusted (rate limit yok); kötü niyetli kullanıcı XP'yi şişirebilir
- Voice recorder mic permission iframe ortamında bazen reddedilir (graceful toast)
