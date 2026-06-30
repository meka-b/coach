"""Tests for the new iteration endpoints: gamification, classes, voice TTS, analytics."""
import os
import uuid

import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://edu-coach-rag.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"

TEACHER_EMAIL = "teacher@test.com"
TEACHER_PW = "test123"
STUDENT_EMAIL = "student@test.com"
STUDENT_PW = "test123"


def h(token):
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(scope="module")
def teacher_token():
    r = requests.post(f"{API}/auth/login", json={"email": TEACHER_EMAIL, "password": TEACHER_PW})
    assert r.status_code == 200
    return r.json()["token"]


@pytest.fixture(scope="module")
def student_token():
    r = requests.post(f"{API}/auth/login", json={"email": STUDENT_EMAIL, "password": STUDENT_PW})
    assert r.status_code == 200
    return r.json()["token"]


# ----------------- Gamification -----------------
class TestGamification:
    def test_get_stats_initial(self, student_token):
        r = requests.get(f"{API}/me/stats", headers=h(student_token))
        assert r.status_code == 200, r.text
        d = r.json()
        assert "stats" in d
        assert "level" in d
        assert "badges" in d
        # 6 badges in catalog
        assert len(d["badges"]) == 6
        keys = {b["key"] for b in d["badges"]}
        for k in ("first_question", "ten_quizzes", "perfect_quiz", "streak_7", "xp_100", "xp_500"):
            assert k in keys
        # level structure
        level = d["level"]
        assert "level" in level and "xp_in_level" in level and "xp_to_next" in level

    def test_award_chat_question_xp(self, student_token):
        before = requests.get(f"{API}/me/stats", headers=h(student_token)).json()
        xp_before = before["stats"].get("xp", 0)
        tq_before = before["stats"].get("total_questions", 0)

        r = requests.post(f"{API}/me/xp", json={"kind": "chat_question"}, headers=h(student_token))
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["xp_delta"] == 1
        assert d["stats"]["xp"] == xp_before + 1
        assert d["stats"]["total_questions"] == tq_before + 1

        # verify persistence via GET
        after = requests.get(f"{API}/me/stats", headers=h(student_token)).json()
        assert after["stats"]["xp"] == xp_before + 1

    def test_award_quiz_correct(self, student_token):
        before = requests.get(f"{API}/me/stats", headers=h(student_token)).json()["stats"]
        r = requests.post(f"{API}/me/xp", json={"kind": "quiz_correct"}, headers=h(student_token))
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["xp_delta"] == 10
        assert d["stats"]["total_quiz_correct"] == before.get("total_quiz_correct", 0) + 1
        assert d["stats"]["total_quiz_attempts"] == before.get("total_quiz_attempts", 0) + 1

    def test_invalid_xp_kind(self, student_token):
        r = requests.post(f"{API}/me/xp", json={"kind": "not_a_real_kind"}, headers=h(student_token))
        assert r.status_code == 400

    def test_first_question_badge_earned(self, student_token):
        # After at least one chat_question event, first_question must be earned
        d = requests.get(f"{API}/me/stats", headers=h(student_token)).json()
        first_q = next(b for b in d["badges"] if b["key"] == "first_question")
        assert first_q["earned"] is True


# ----------------- Classes -----------------
class TestClasses:
    @pytest.fixture(scope="class")
    def klass(self, teacher_token):
        name = f"TEST_CLASS_{uuid.uuid4().hex[:6]}"
        r = requests.post(f"{API}/classes", json={"name": name, "description": "x"}, headers=h(teacher_token))
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["name"] == name
        assert len(d["invite_code"]) == 6
        assert d["library_ids"] == []
        assert d["student_ids"] == []
        yield d
        # teardown
        requests.delete(f"{API}/classes/{d['id']}", headers=h(teacher_token))

    @pytest.fixture(scope="class")
    def private_lib(self, teacher_token):
        name = f"TEST_PRIVLIB_{uuid.uuid4().hex[:6]}"
        r = requests.post(f"{API}/libraries", json={"name": name, "description": "private"}, headers=h(teacher_token))
        assert r.status_code == 200
        lib = r.json()
        assert lib["is_public"] is False
        yield lib
        requests.delete(f"{API}/libraries/{lib['id']}", headers=h(teacher_token))

    def test_teacher_lists_class(self, teacher_token, klass):
        r = requests.get(f"{API}/classes", headers=h(teacher_token))
        assert r.status_code == 200
        ids = [c["id"] for c in r.json()]
        assert klass["id"] in ids

    def test_assign_library_to_class(self, teacher_token, klass, private_lib):
        r = requests.post(
            f"{API}/classes/{klass['id']}/assign-library",
            json={"library_id": private_lib["id"]},
            headers=h(teacher_token),
        )
        assert r.status_code == 200
        # verify via GET
        classes = requests.get(f"{API}/classes", headers=h(teacher_token)).json()
        target = next(c for c in classes if c["id"] == klass["id"])
        assert private_lib["id"] in target["library_ids"]

    def test_student_joins_class_and_sees_private_lib(self, teacher_token, student_token, klass, private_lib):
        # ensure library is assigned first
        requests.post(
            f"{API}/classes/{klass['id']}/assign-library",
            json={"library_id": private_lib["id"]},
            headers=h(teacher_token),
        )
        # Student joins via invite code
        r = requests.post(f"{API}/classes/join", json={"invite_code": klass["invite_code"]}, headers=h(student_token))
        assert r.status_code == 200, r.text
        d = r.json()
        assert "class" in d
        assert d["class"]["id"] == klass["id"]

        # Now student lists libraries — should include the private one
        libs = requests.get(f"{API}/libraries", headers=h(student_token)).json()
        ids = [l["id"] for l in libs]
        assert private_lib["id"] in ids, f"Private lib not visible to student after join: {ids}"

        # Student can also access the lib (create thread) — _check_library_access
        tr = requests.post(
            f"{API}/threads",
            json={"title": "TEST_class_thread", "library_id": private_lib["id"]},
            headers=h(student_token),
        )
        assert tr.status_code == 200, tr.text
        requests.delete(f"{API}/threads/{tr.json()['id']}", headers=h(student_token))

    def test_join_invalid_code(self, student_token):
        r = requests.post(f"{API}/classes/join", json={"invite_code": "ZZZZZZ"}, headers=h(student_token))
        assert r.status_code == 404

    def test_unassign_library(self, teacher_token, klass, private_lib):
        # ensure assigned
        requests.post(
            f"{API}/classes/{klass['id']}/assign-library",
            json={"library_id": private_lib["id"]},
            headers=h(teacher_token),
        )
        r = requests.delete(
            f"{API}/classes/{klass['id']}/assign-library/{private_lib['id']}",
            headers=h(teacher_token),
        )
        assert r.status_code == 200
        classes = requests.get(f"{API}/classes", headers=h(teacher_token)).json()
        target = next(c for c in classes if c["id"] == klass["id"])
        assert private_lib["id"] not in target["library_ids"]

    def test_student_cannot_create_class(self, student_token):
        r = requests.post(f"{API}/classes", json={"name": "no"}, headers=h(student_token))
        assert r.status_code == 403


# ----------------- Analytics -----------------
class TestAnalytics:
    def test_analytics_overview_for_teacher(self, teacher_token):
        r = requests.get(f"{API}/analytics/overview", headers=h(teacher_token))
        assert r.status_code == 200, r.text
        d = r.json()
        assert "libraries" in d
        assert "total_threads" in d
        assert "total_questions" in d
        assert "popular_threads" in d
        assert isinstance(d["libraries"], list)
        # at least one library breakdown with question_count field
        if d["libraries"]:
            row = d["libraries"][0]
            for k in ("id", "name", "doc_count", "chunk_count", "thread_count", "question_count"):
                assert k in row

    def test_analytics_forbidden_for_student(self, student_token):
        r = requests.get(f"{API}/analytics/overview", headers=h(student_token))
        assert r.status_code == 403


# ----------------- Voice TTS -----------------
class TestVoice:
    def test_tts_returns_mp3(self, student_token):
        r = requests.post(
            f"{API}/voice/tts",
            json={"text": "Merhaba dünya", "voice": "nova"},
            headers=h(student_token),
            timeout=60,
        )
        assert r.status_code == 200, r.text[:300]
        assert r.headers.get("content-type", "").startswith("audio/mpeg")
        assert len(r.content) > 500  # non-trivial bytes returned

    def test_tts_empty_text_rejected(self, student_token):
        r = requests.post(
            f"{API}/voice/tts",
            json={"text": "", "voice": "nova"},
            headers=h(student_token),
        )
        # pydantic min_length=1 → 422
        assert r.status_code in (400, 422)

    def test_transcribe_empty_audio_rejected(self, student_token):
        files = {"audio": ("empty.webm", b"", "audio/webm")}
        r = requests.post(f"{API}/voice/transcribe", files=files, headers=h(student_token))
        assert r.status_code == 400
