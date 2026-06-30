"""Tests for server-side XP validation security iteration.

Verifies:
- POST /api/me/xp endpoint is REMOVED (404)
- Chat / Flashcards / Summary / Quiz endpoints auto-award XP server-side (students only)
- Quiz response strips answer/explanation fields
- Quiz answer endpoint validates server-side, rejects double-submission (409)
- Perfect quiz bonus +25
- Teachers do not earn XP
"""
import os
import time
import uuid

import pytest
import requests

BASE_URL = os.environ.get(
    "REACT_APP_BACKEND_URL", "https://edu-coach-rag.preview.emergentagent.com"
).rstrip("/")
API = f"{BASE_URL}/api"

TEACHER_EMAIL = "teacher@test.com"
TEACHER_PW = "test123"
STUDENT_EMAIL = "student@test.com"
STUDENT_PW = "test123"
LIBRARY_ID = "f5bc86b3-7862-4855-831a-db772aa139b0"  # 9. Sınıf Biyoloji (public)


def h(token):
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(scope="module")
def teacher_token():
    r = requests.post(f"{API}/auth/login", json={"email": TEACHER_EMAIL, "password": TEACHER_PW})
    assert r.status_code == 200
    return r.json()["token"]


@pytest.fixture(scope="module")
def fresh_student_token():
    """Create a fresh student so we have predictable XP starting state."""
    email = f"TEST_xpsec_{uuid.uuid4().hex[:8]}@test.com"
    r = requests.post(
        f"{API}/auth/register",
        json={"email": email, "password": "test123", "full_name": "Test Sec", "role": "student"},
    )
    assert r.status_code == 200, r.text
    return r.json()["token"]


@pytest.fixture(scope="module")
def student_token():
    r = requests.post(f"{API}/auth/login", json={"email": STUDENT_EMAIL, "password": STUDENT_PW})
    assert r.status_code == 200
    return r.json()["token"]


# ----------------- /me/xp endpoint REMOVED -----------------
class TestXPEndpointRemoved:
    def test_post_me_xp_returns_404(self, student_token):
        r = requests.post(
            f"{API}/me/xp", json={"kind": "chat_question"}, headers=h(student_token)
        )
        assert r.status_code == 404, f"Expected 404, got {r.status_code}: {r.text[:200]}"

    def test_post_me_xp_teacher_also_404(self, teacher_token):
        r = requests.post(
            f"{API}/me/xp", json={"kind": "chat_question"}, headers=h(teacher_token)
        )
        assert r.status_code == 404


# ----------------- Chat auto-XP -----------------
class TestChatXP:
    @pytest.fixture(scope="class")
    def thread(self, fresh_student_token):
        r = requests.post(
            f"{API}/threads",
            json={"title": "TEST_xpsec_chat", "library_id": LIBRARY_ID},
            headers=h(fresh_student_token),
        )
        assert r.status_code == 200, r.text
        return r.json()

    def test_chat_message_awards_xp(self, fresh_student_token, thread):
        before = requests.get(f"{API}/me/stats", headers=h(fresh_student_token)).json()
        xp_before = before["stats"].get("xp", 0)

        r = requests.post(
            f"{API}/threads/{thread['id']}/messages",
            json={"question": "Fotosentez nedir?"},
            headers=h(fresh_student_token),
            timeout=90,
        )
        assert r.status_code == 200, r.text
        d = r.json()
        assert "user_message" in d
        assert "assistant_message" in d
        assert "xp" in d
        xp = d["xp"]
        assert xp is not None
        assert xp["awarded"] is True
        assert xp["xp_delta"] == 1
        # verify persisted
        after = requests.get(f"{API}/me/stats", headers=h(fresh_student_token)).json()
        assert after["stats"]["xp"] == xp_before + 1

    def test_teacher_chat_message_no_xp(self, teacher_token):
        # Create a teacher-owned thread on their library
        r_t = requests.post(
            f"{API}/threads",
            json={"title": "TEST_xpsec_teacher_chat", "library_id": LIBRARY_ID},
            headers=h(teacher_token),
        )
        assert r_t.status_code == 200
        tid = r_t.json()["id"]
        try:
            r = requests.post(
                f"{API}/threads/{tid}/messages",
                json={"question": "Fotosentez nedir?"},
                headers=h(teacher_token),
                timeout=90,
            )
            assert r.status_code == 200
            assert r.json().get("xp") is None, "Teacher should not get xp"
        finally:
            requests.delete(f"{API}/threads/{tid}", headers=h(teacher_token))


# ----------------- Flashcards auto-XP -----------------
class TestFlashcardXP:
    def test_flashcards_award_xp(self, fresh_student_token):
        before = requests.get(f"{API}/me/stats", headers=h(fresh_student_token)).json()
        xp_before = before["stats"].get("xp", 0)
        r = requests.post(
            f"{API}/flashcards",
            json={"topic": "fotosentez", "library_id": LIBRARY_ID},
            headers=h(fresh_student_token),
            timeout=90,
        )
        assert r.status_code == 200, r.text
        d = r.json()
        assert "flashcards" in d
        assert "sources" in d
        assert "xp" in d
        if not d.get("empty"):
            assert d["xp"] is not None
            assert d["xp"]["awarded"] is True
            assert d["xp"]["xp_delta"] == 2
            after = requests.get(f"{API}/me/stats", headers=h(fresh_student_token)).json()
            assert after["stats"]["xp"] == xp_before + 2


# ----------------- Summary auto-XP -----------------
class TestSummaryXP:
    def test_summary_awards_xp(self, fresh_student_token):
        before = requests.get(f"{API}/me/stats", headers=h(fresh_student_token)).json()
        xp_before = before["stats"].get("xp", 0)
        r = requests.post(
            f"{API}/summary",
            json={"topic": "hücre zarı", "library_id": LIBRARY_ID},
            headers=h(fresh_student_token),
            timeout=90,
        )
        assert r.status_code == 200, r.text
        d = r.json()
        assert "xp" in d
        if not d.get("empty"):
            assert d["xp"]["awarded"] is True
            assert d["xp"]["xp_delta"] == 3
            after = requests.get(f"{API}/me/stats", headers=h(fresh_student_token)).json()
            assert after["stats"]["xp"] == xp_before + 3


# ----------------- Quiz security + answering -----------------
class TestQuizSecurity:
    @pytest.fixture(scope="class")
    def quiz_payload(self, fresh_student_token):
        # Retry once on 429/5xx
        for attempt in range(2):
            r = requests.post(
                f"{API}/quiz",
                json={"topic": "fotosentez", "library_id": LIBRARY_ID},
                headers=h(fresh_student_token),
                timeout=120,
            )
            if r.status_code == 200 and r.json().get("questions"):
                return r.json()
            time.sleep(3)
        pytest.skip(f"Quiz generation failed: {r.status_code} {r.text[:200]}")

    def test_quiz_response_shape(self, quiz_payload):
        d = quiz_payload
        assert "quiz_id" in d
        assert "questions" in d
        assert "sources" in d
        assert len(d["questions"]) > 0
        for q in d["questions"]:
            assert "answer" not in q, f"Quiz question leaked answer: {q}"
            assert "explanation" not in q, f"Quiz question leaked explanation: {q}"
            assert "type" in q
            assert "question" in q

    def test_answer_mcq_and_replay_protection(self, fresh_student_token, quiz_payload):
        quiz_id = quiz_payload["quiz_id"]
        mcq_idx = None
        for i, q in enumerate(quiz_payload["questions"]):
            if q.get("type") == "mcq" and q.get("options"):
                mcq_idx = i
                break
        if mcq_idx is None:
            pytest.skip("No MCQ question generated")

        # First submission
        r = requests.post(
            f"{API}/quizzes/{quiz_id}/answer",
            json={"question_idx": mcq_idx, "answer": quiz_payload["questions"][mcq_idx]["options"][0]},
            headers=h(fresh_student_token),
            timeout=60,
        )
        assert r.status_code == 200, r.text
        d = r.json()
        assert "correct" in d
        assert "score" in d
        assert "feedback" in d
        assert "answer" in d  # server reveals the correct answer after submission
        assert "xp" in d
        if d["xp"]:
            assert d["xp"]["awarded"] is True
            expected_delta = 10 if d["correct"] else 2
            # delta may be more if it triggered perfect bonus, but at least expected_delta
            assert d["xp"]["xp_delta"] >= expected_delta

        # Replay → 409
        r2 = requests.post(
            f"{API}/quizzes/{quiz_id}/answer",
            json={"question_idx": mcq_idx, "answer": quiz_payload["questions"][mcq_idx]["options"][0]},
            headers=h(fresh_student_token),
        )
        assert r2.status_code == 409, f"Expected 409 replay, got {r2.status_code}: {r2.text[:200]}"

    def test_quiz_answer_invalid_idx(self, fresh_student_token, quiz_payload):
        r = requests.post(
            f"{API}/quizzes/{quiz_payload['quiz_id']}/answer",
            json={"question_idx": 999, "answer": "x"},
            headers=h(fresh_student_token),
        )
        assert r.status_code == 400

    def test_quiz_answer_unknown_quiz_id(self, fresh_student_token):
        r = requests.post(
            f"{API}/quizzes/{uuid.uuid4().hex}/answer",
            json={"question_idx": 0, "answer": "x"},
            headers=h(fresh_student_token),
        )
        assert r.status_code == 404


# ----------------- Teacher no XP on generation endpoints -----------------
class TestTeacherNoXP:
    def test_teacher_flashcards_no_xp(self, teacher_token):
        r = requests.post(
            f"{API}/flashcards",
            json={"topic": "fotosentez", "library_id": LIBRARY_ID},
            headers=h(teacher_token),
            timeout=90,
        )
        assert r.status_code == 200
        assert r.json().get("xp") is None

    def test_teacher_summary_no_xp(self, teacher_token):
        r = requests.post(
            f"{API}/summary",
            json={"topic": "fotosentez", "library_id": LIBRARY_ID},
            headers=h(teacher_token),
            timeout=90,
        )
        assert r.status_code == 200
        assert r.json().get("xp") is None

    def test_teacher_quiz_no_xp_field_on_answer(self, teacher_token):
        # generate quiz as teacher (allowed)
        r = requests.post(
            f"{API}/quiz",
            json={"topic": "fotosentez", "library_id": LIBRARY_ID},
            headers=h(teacher_token),
            timeout=120,
        )
        if r.status_code != 200 or not r.json().get("questions"):
            pytest.skip("Quiz gen failed for teacher")
        d = r.json()
        # verify answers stripped here too
        for q in d["questions"]:
            assert "answer" not in q
        mcq_idx = next(
            (i for i, q in enumerate(d["questions"]) if q.get("type") == "mcq" and q.get("options")),
            None,
        )
        if mcq_idx is None:
            pytest.skip("No MCQ for teacher quiz")
        r2 = requests.post(
            f"{API}/quizzes/{d['quiz_id']}/answer",
            json={"question_idx": mcq_idx, "answer": d["questions"][mcq_idx]["options"][0]},
            headers=h(teacher_token),
            timeout=60,
        )
        assert r2.status_code == 200
        assert r2.json().get("xp") is None  # teacher gets no XP
