"""End-to-end backend tests for Eğitim Koçu API."""
import io
import os
import time
import uuid

import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://edu-coach-rag.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"

TEACHER_EMAIL = "teacher@test.com"
TEACHER_PW = "test123"
STUDENT_EMAIL = "student@test.com"
STUDENT_PW = "test123"
EXISTING_LIB_ID = "f5bc86b3-7862-4855-831a-db772aa139b0"


# --------------------------- fixtures ---------------------------
@pytest.fixture(scope="session")
def teacher_token():
    r = requests.post(f"{API}/auth/login", json={"email": TEACHER_EMAIL, "password": TEACHER_PW})
    assert r.status_code == 200, r.text
    return r.json()["token"]


@pytest.fixture(scope="session")
def student_token():
    r = requests.post(f"{API}/auth/login", json={"email": STUDENT_EMAIL, "password": STUDENT_PW})
    assert r.status_code == 200, r.text
    return r.json()["token"]


def h(token):
    return {"Authorization": f"Bearer {token}"}


# --------------------------- Auth ---------------------------
class TestAuth:
    def test_health_root(self):
        r = requests.get(f"{API}/")
        assert r.status_code == 200
        assert r.json().get("name")

    def test_login_existing_teacher(self):
        r = requests.post(f"{API}/auth/login", json={"email": TEACHER_EMAIL, "password": TEACHER_PW})
        assert r.status_code == 200
        d = r.json()
        assert d["user"]["role"] == "teacher"
        assert d["token"]

    def test_login_bad_password(self):
        r = requests.post(f"{API}/auth/login", json={"email": TEACHER_EMAIL, "password": "wrong"})
        assert r.status_code == 401

    def test_register_and_me(self):
        email = f"test_{uuid.uuid4().hex[:8]}@test.com"
        r = requests.post(f"{API}/auth/register", json={
            "email": email, "password": "test123", "full_name": "Test User", "role": "student"
        })
        assert r.status_code == 200, r.text
        tok = r.json()["token"]
        me = requests.get(f"{API}/auth/me", headers=h(tok))
        assert me.status_code == 200
        assert me.json()["email"] == email

    def test_register_duplicate(self):
        r = requests.post(f"{API}/auth/register", json={
            "email": TEACHER_EMAIL, "password": "test123", "full_name": "x", "role": "teacher"
        })
        assert r.status_code == 400


# --------------------------- Libraries & Documents ---------------------------
class TestLibraries:
    def test_teacher_lists_own_libraries(self, teacher_token):
        r = requests.get(f"{API}/libraries", headers=h(teacher_token))
        assert r.status_code == 200
        libs = r.json()
        ids = [l["id"] for l in libs]
        assert EXISTING_LIB_ID in ids

    def test_student_only_sees_public(self, student_token):
        r = requests.get(f"{API}/libraries", headers=h(student_token))
        assert r.status_code == 200
        libs = r.json()
        for l in libs:
            assert l["is_public"] is True

    def test_create_toggle_delete_library(self, teacher_token):
        name = f"TEST_LIB_{uuid.uuid4().hex[:6]}"
        r = requests.post(f"{API}/libraries", json={"name": name, "description": "tmp"}, headers=h(teacher_token))
        assert r.status_code == 200, r.text
        lib = r.json()
        assert lib["is_public"] is False
        lid = lib["id"]

        # toggle public
        r2 = requests.patch(f"{API}/libraries/{lid}", json={"is_public": True}, headers=h(teacher_token))
        assert r2.status_code == 200
        assert r2.json()["is_public"] is True

        # student should now see it
        st = requests.post(f"{API}/auth/login", json={"email": STUDENT_EMAIL, "password": STUDENT_PW}).json()["token"]
        sr = requests.get(f"{API}/libraries", headers=h(st))
        assert lid in [l["id"] for l in sr.json()]

        # delete
        d = requests.delete(f"{API}/libraries/{lid}", headers=h(teacher_token))
        assert d.status_code == 200

    def test_student_cannot_create_library(self, student_token):
        r = requests.post(f"{API}/libraries", json={"name": "x"}, headers=h(student_token))
        assert r.status_code == 403


class TestDocuments:
    def test_upload_and_delete_doc(self, teacher_token):
        # create temp library
        name = f"TEST_DOC_LIB_{uuid.uuid4().hex[:6]}"
        lib = requests.post(f"{API}/libraries", json={"name": name}, headers=h(teacher_token)).json()
        lid = lib["id"]

        md_content = "# Test\n\nFotosentez bitkilerin gunes isigini kullanarak besin uretmesidir.\n\nHucre zarı yari gecirgendir.".encode("utf-8")
        files = {"file": ("test.md", md_content, "text/markdown")}
        r = requests.post(f"{API}/libraries/{lid}/documents", files=files, headers=h(teacher_token))
        assert r.status_code == 200, r.text
        doc = r.json()
        assert doc["chunk_count"] >= 1
        doc_id = doc["id"]

        # list docs
        dl = requests.get(f"{API}/libraries/{lid}/documents", headers=h(teacher_token))
        assert dl.status_code == 200
        assert any(d["id"] == doc_id for d in dl.json())

        # delete doc
        dd = requests.delete(f"{API}/documents/{doc_id}", headers=h(teacher_token))
        assert dd.status_code == 200

        # cleanup library
        requests.delete(f"{API}/libraries/{lid}", headers=h(teacher_token))

    def test_upload_rejects_bad_extension(self, teacher_token):
        name = f"TEST_BAD_{uuid.uuid4().hex[:6]}"
        lib = requests.post(f"{API}/libraries", json={"name": name}, headers=h(teacher_token)).json()
        lid = lib["id"]
        files = {"file": ("test.txt", b"hello", "text/plain")}
        r = requests.post(f"{API}/libraries/{lid}/documents", files=files, headers=h(teacher_token))
        assert r.status_code == 400
        requests.delete(f"{API}/libraries/{lid}", headers=h(teacher_token))


# --------------------------- Threads & Messages (RAG) ---------------------------
class TestChat:
    def test_create_thread_and_in_library_question(self, student_token):
        r = requests.post(f"{API}/threads", json={
            "title": "TEST_thread", "library_id": EXISTING_LIB_ID
        }, headers=h(student_token))
        assert r.status_code == 200, r.text
        tid = r.json()["id"]

        # ask a question that should be answerable
        msg = requests.post(f"{API}/threads/{tid}/messages",
                            json={"question": "Fotosentez nedir?"},
                            headers=h(student_token), timeout=60)
        assert msg.status_code == 200, msg.text
        data = msg.json()
        ans = data["assistant_message"]
        assert ans["content"]
        assert len(ans["sources"]) > 0
        assert ans["sources"][0].get("document_name")
        # cleanup
        requests.delete(f"{API}/threads/{tid}", headers=h(student_token))

    def test_off_library_returns_no_info(self, student_token):
        r = requests.post(f"{API}/threads", json={
            "title": "TEST_off", "library_id": EXISTING_LIB_ID
        }, headers=h(student_token))
        tid = r.json()["id"]
        msg = requests.post(f"{API}/threads/{tid}/messages",
                            json={"question": "Türkiye'nin başkenti neresidir?"},
                            headers=h(student_token), timeout=60)
        assert msg.status_code == 200
        ans = msg.json()["assistant_message"]["content"]
        # Either no chunks at all (empty sources path) OR LLM produced the no-info text.
        assert ("kütüphanede bilgi bulamadım" in ans.lower()) or ("bilgi bulamadım" in ans.lower())
        requests.delete(f"{API}/threads/{tid}", headers=h(student_token))


# --------------------------- Generation ---------------------------
class TestGeneration:
    def test_flashcards(self, student_token):
        r = requests.post(f"{API}/flashcards",
                          json={"topic": "fotosentez", "library_id": EXISTING_LIB_ID},
                          headers=h(student_token), timeout=90)
        assert r.status_code == 200, r.text
        d = r.json()
        assert "flashcards" in d
        assert len(d["flashcards"]) >= 1
        assert "front" in d["flashcards"][0]
        assert "back" in d["flashcards"][0]

    def test_quiz(self, student_token):
        r = requests.post(f"{API}/quiz",
                          json={"topic": "fotosentez", "library_id": EXISTING_LIB_ID},
                          headers=h(student_token), timeout=90)
        assert r.status_code == 200, r.text
        d = r.json()
        qs = d.get("questions", [])
        assert len(qs) >= 1
        assert any(q.get("type") == "mcq" for q in qs)

    def test_quiz_grade(self, student_token):
        q = {"question": "Fotosentez nedir?", "answer": "Bitkilerin güneş ışığı ile besin üretmesi"}
        r = requests.post(f"{API}/quiz/grade",
                          json={"question": q, "student_answer": "bitkilerin gunes isigi kullanarak besin uretmesidir"},
                          headers=h(student_token), timeout=60)
        assert r.status_code == 200, r.text
        d = r.json()
        assert "correct" in d
        assert "score" in d

    def test_summary(self, student_token):
        r = requests.post(f"{API}/summary",
                          json={"topic": "fotosentez", "library_id": EXISTING_LIB_ID},
                          headers=h(student_token), timeout=90)
        assert r.status_code == 200, r.text
        d = r.json()
        assert "summary_points" in d
        assert "key_concepts" in d
        assert isinstance(d["summary_points"], list)
