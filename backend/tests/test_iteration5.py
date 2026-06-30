"""Iteration 5 backend tests:
- Object Storage (avatar, library cover, attachments)
- File download endpoint (header OR ?auth=)
- TTL index on db.quizzes
- Class leaderboard
- Social feed (posts, comments, likes)
"""
import io
import os
import time
import uuid

import pytest
import requests

def _load_base_url():
    url = os.environ.get("REACT_APP_BACKEND_URL", "").strip()
    if not url:
        # Read from frontend/.env directly
        try:
            with open("/app/frontend/.env") as f:
                for line in f:
                    if line.startswith("REACT_APP_BACKEND_URL="):
                        url = line.split("=", 1)[1].strip()
                        break
        except FileNotFoundError:
            pass
    return url.rstrip("/")


BASE_URL = _load_base_url()
assert BASE_URL, "REACT_APP_BACKEND_URL must be set"

# 1x1 transparent PNG
PNG_BYTES = bytes.fromhex(
    "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489"
    "0000000d49444154789c63600100000500010d0a2db40000000049454e44ae426082"
)

PDF_BYTES = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"

LIB_ID_PUBLIC = "35b7878b-e5f9-4983-9e17-89b8f26d3ab4"  # KPSS Coğrafya (current public lib)


def _login(email, password):
    r = requests.post(
        f"{BASE_URL}/api/auth/login",
        json={"email": email, "password": password},
        timeout=30,
    )
    assert r.status_code == 200, r.text
    return r.json()


@pytest.fixture(scope="module")
def teacher():
    return _login("teacher@test.com", "test123")


@pytest.fixture(scope="module")
def student():
    return _login("student@test.com", "test123")


@pytest.fixture(scope="module")
def fresh_student():
    """A fresh student account so leaderboard tests are deterministic."""
    email = f"TEST_iter5_{uuid.uuid4().hex[:6]}@test.com"
    r = requests.post(
        f"{BASE_URL}/api/auth/register",
        json={
            "email": email,
            "password": "test123",
            "full_name": "Iter5 Test Student",
            "role": "student",
        },
        timeout=30,
    )
    assert r.status_code == 200, r.text
    return r.json()


def _h(tok):
    return {"Authorization": f"Bearer {tok}"}


# ---------------------------------------------------------------------------
# Avatar upload + file download
# ---------------------------------------------------------------------------
class TestAvatar:
    def test_upload_avatar_returns_url(self, student):
        r = requests.post(
            f"{BASE_URL}/api/me/avatar",
            headers=_h(student["token"]),
            files={"file": ("a.png", PNG_BYTES, "image/png")},
            timeout=30,
        )
        assert r.status_code == 200, r.text
        body = r.json()
        assert "file_id" in body and "url" in body
        assert body["url"].startswith("/api/files/")
        pytest.shared_file_id_1 = body["file_id"]

    def test_download_with_query_token(self, student):
        fid = pytest.shared_file_id_1
        r = requests.get(
            f"{BASE_URL}/api/files/{fid}?auth={student['token']}", timeout=30
        )
        assert r.status_code == 200, r.text
        assert r.headers["content-type"].startswith("image/")
        assert r.content[:8] == PNG_BYTES[:8]

    def test_download_with_header_token(self, student):
        fid = pytest.shared_file_id_1
        r = requests.get(
            f"{BASE_URL}/api/files/{fid}", headers=_h(student["token"]), timeout=30
        )
        assert r.status_code == 200
        assert len(r.content) == len(PNG_BYTES)

    def test_download_without_token(self):
        fid = pytest.shared_file_id_1
        r = requests.get(f"{BASE_URL}/api/files/{fid}", timeout=30)
        assert r.status_code == 401

    def test_download_bad_token(self):
        fid = pytest.shared_file_id_1
        r = requests.get(
            f"{BASE_URL}/api/files/{fid}", headers=_h("not-a-real-token"), timeout=30
        )
        assert r.status_code == 401

    def test_replace_avatar_soft_deletes_old(self, student):
        old_fid = pytest.shared_file_id_1
        r = requests.post(
            f"{BASE_URL}/api/me/avatar",
            headers=_h(student["token"]),
            files={"file": ("b.png", PNG_BYTES, "image/png")},
            timeout=30,
        )
        assert r.status_code == 200
        new_fid = r.json()["file_id"]
        assert new_fid != old_fid
        # Old file should now 404
        r2 = requests.get(
            f"{BASE_URL}/api/files/{old_fid}?auth={student['token']}", timeout=30
        )
        assert r2.status_code == 404, r2.text
        # New file works
        r3 = requests.get(
            f"{BASE_URL}/api/files/{new_fid}?auth={student['token']}", timeout=30
        )
        assert r3.status_code == 200
        pytest.shared_file_id_1 = new_fid

    def test_avatar_rejects_non_image(self, student):
        r = requests.post(
            f"{BASE_URL}/api/me/avatar",
            headers=_h(student["token"]),
            files={"file": ("a.pdf", PDF_BYTES, "application/pdf")},
            timeout=30,
        )
        assert r.status_code == 400


# ---------------------------------------------------------------------------
# Library cover + attachments
# ---------------------------------------------------------------------------
class TestLibraryFiles:
    @pytest.fixture(scope="class")
    def teacher_lib_id(self, teacher):
        """Create a fresh teacher-owned library."""
        r = requests.post(
            f"{BASE_URL}/api/libraries",
            headers=_h(teacher["token"]),
            json={"name": f"TEST_iter5_lib_{uuid.uuid4().hex[:6]}", "description": "x"},
            timeout=30,
        )
        assert r.status_code == 200, r.text
        lib_id = r.json()["id"]
        yield lib_id
        requests.delete(
            f"{BASE_URL}/api/libraries/{lib_id}", headers=_h(teacher["token"]), timeout=10
        )

    def test_cover_upload_teacher_only(self, teacher, student, teacher_lib_id):
        # student forbidden (require_role decorator -> 403)
        r = requests.post(
            f"{BASE_URL}/api/libraries/{teacher_lib_id}/cover",
            headers=_h(student["token"]),
            files={"file": ("c.png", PNG_BYTES, "image/png")},
            timeout=30,
        )
        assert r.status_code == 403, r.text

        r2 = requests.post(
            f"{BASE_URL}/api/libraries/{teacher_lib_id}/cover",
            headers=_h(teacher["token"]),
            files={"file": ("c.png", PNG_BYTES, "image/png")},
            timeout=30,
        )
        assert r2.status_code == 200
        assert r2.json()["file_id"]

        # listed in GET /libraries
        libs = requests.get(
            f"{BASE_URL}/api/libraries", headers=_h(teacher["token"]), timeout=30
        ).json()
        found = next((l for l in libs if l["id"] == teacher_lib_id), None)
        assert found and found.get("cover_file_id")

    def test_attachment_upload_list_delete(self, teacher, student, teacher_lib_id):
        # student cannot upload
        r_fail = requests.post(
            f"{BASE_URL}/api/libraries/{teacher_lib_id}/attachments",
            headers=_h(student["token"]),
            files={"file": ("doc.pdf", PDF_BYTES, "application/pdf")},
            timeout=30,
        )
        assert r_fail.status_code == 403

        # teacher uploads
        r = requests.post(
            f"{BASE_URL}/api/libraries/{teacher_lib_id}/attachments",
            headers=_h(teacher["token"]),
            files={"file": ("doc.pdf", PDF_BYTES, "application/pdf")},
            timeout=30,
        )
        assert r.status_code == 200, r.text
        att = r.json()
        assert att["file_id"] and att["id"] and att["name"] == "doc.pdf"
        assert att["content_type"].startswith("application/pdf") or att["content_type"] == "application/pdf"
        assert att["size"] > 0
        att_id = att["id"]
        file_id = att["file_id"]

        # teacher can list
        lst = requests.get(
            f"{BASE_URL}/api/libraries/{teacher_lib_id}/attachments",
            headers=_h(teacher["token"]),
            timeout=30,
        ).json()
        assert any(a["id"] == att_id for a in lst)

        # student cannot access teacher's private library attachments
        r_s = requests.get(
            f"{BASE_URL}/api/libraries/{teacher_lib_id}/attachments",
            headers=_h(student["token"]),
            timeout=30,
        )
        assert r_s.status_code in (403, 404)

        # public library: student can list
        r_pub = requests.get(
            f"{BASE_URL}/api/libraries/{LIB_ID_PUBLIC}/attachments",
            headers=_h(student["token"]),
            timeout=30,
        )
        assert r_pub.status_code == 200

        # student cannot delete
        rd_s = requests.delete(
            f"{BASE_URL}/api/attachments/{att_id}",
            headers=_h(student["token"]),
            timeout=30,
        )
        assert rd_s.status_code == 403

        # teacher deletes -> file soft-deleted
        rd = requests.delete(
            f"{BASE_URL}/api/attachments/{att_id}",
            headers=_h(teacher["token"]),
            timeout=30,
        )
        assert rd.status_code == 200

        # file 404 on download
        rg = requests.get(
            f"{BASE_URL}/api/files/{file_id}?auth={teacher['token']}", timeout=30
        )
        assert rg.status_code == 404


# ---------------------------------------------------------------------------
# Quiz TTL index
# ---------------------------------------------------------------------------
class TestQuizTTL:
    def test_quizzes_ttl_index_exists(self):
        from motor.motor_asyncio import AsyncIOMotorClient
        import asyncio

        # Read MONGO_URL from backend/.env if not in env
        mongo_url = os.environ.get("MONGO_URL")
        db_name = os.environ.get("DB_NAME")
        if not mongo_url or not db_name:
            with open("/app/backend/.env") as f:
                for line in f:
                    line = line.strip()
                    if line.startswith("MONGO_URL=") and not mongo_url:
                        mongo_url = line.split("=", 1)[1].strip().strip('"').strip("'")
                    elif line.startswith("DB_NAME=") and not db_name:
                        db_name = line.split("=", 1)[1].strip().strip('"').strip("'")
        assert mongo_url and db_name

        async def _check():
            cli = AsyncIOMotorClient(mongo_url)
            db = cli[db_name]
            idx = await db.quizzes.index_information()
            cli.close()
            return idx

        idx = asyncio.run(_check())
        # Look for any index whose key is created_at_dt with expireAfterSeconds
        found = False
        for name, spec in idx.items():
            keys = spec.get("key", [])
            if any(k[0] == "created_at_dt" for k in keys):
                assert spec.get("expireAfterSeconds") == 7 * 24 * 60 * 60
                found = True
                break
        assert found, f"TTL index on created_at_dt not found. Indexes: {idx}"


# ---------------------------------------------------------------------------
# Leaderboard
# ---------------------------------------------------------------------------
class TestLeaderboard:
    @pytest.fixture(scope="class")
    def class_with_students(self, teacher, student, fresh_student):
        # Create class
        r = requests.post(
            f"{BASE_URL}/api/classes",
            headers=_h(teacher["token"]),
            json={"name": f"TEST_iter5_class_{uuid.uuid4().hex[:6]}"},
            timeout=30,
        )
        assert r.status_code == 200, r.text
        kls = r.json()
        invite = kls["invite_code"]
        # Both students join
        for s in (student, fresh_student):
            rj = requests.post(
                f"{BASE_URL}/api/classes/join",
                headers=_h(s["token"]),
                json={"invite_code": invite},
                timeout=30,
            )
            assert rj.status_code == 200, rj.text
        yield kls
        requests.delete(
            f"{BASE_URL}/api/classes/{kls['id']}",
            headers=_h(teacher["token"]),
            timeout=10,
        )

    def test_leaderboard_404(self, teacher):
        r = requests.get(
            f"{BASE_URL}/api/classes/does-not-exist/leaderboard",
            headers=_h(teacher["token"]),
            timeout=30,
        )
        assert r.status_code == 404

    def test_leaderboard_403_for_outsider(self, fresh_student, teacher):
        # create class without fresh_student
        r = requests.post(
            f"{BASE_URL}/api/classes",
            headers=_h(teacher["token"]),
            json={"name": f"TEST_iter5_priv_{uuid.uuid4().hex[:6]}"},
            timeout=30,
        )
        kls = r.json()
        r2 = requests.get(
            f"{BASE_URL}/api/classes/{kls['id']}/leaderboard",
            headers=_h(fresh_student["token"]),
            timeout=30,
        )
        assert r2.status_code == 403
        requests.delete(
            f"{BASE_URL}/api/classes/{kls['id']}",
            headers=_h(teacher["token"]),
            timeout=10,
        )

    def test_leaderboard_all_period(self, teacher, class_with_students):
        r = requests.get(
            f"{BASE_URL}/api/classes/{class_with_students['id']}/leaderboard?period=all",
            headers=_h(teacher["token"]),
            timeout=30,
        )
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["period"] == "all"
        assert isinstance(body["entries"], list)
        assert len(body["entries"]) >= 2
        # Sorted by score desc + ranks assigned
        scores = [e["score"] for e in body["entries"]]
        assert scores == sorted(scores, reverse=True)
        for i, e in enumerate(body["entries"]):
            assert e["rank"] == i + 1
            for k in ("user_id", "full_name", "xp", "streak_days", "score"):
                assert k in e
            assert "avatar_file_id" in e

    def test_leaderboard_weekly_period(self, student, class_with_students):
        r = requests.get(
            f"{BASE_URL}/api/classes/{class_with_students['id']}/leaderboard?period=weekly",
            headers=_h(student["token"]),
            timeout=30,
        )
        assert r.status_code == 200
        assert r.json()["period"] == "weekly"


# ---------------------------------------------------------------------------
# Social feed
# ---------------------------------------------------------------------------
class TestFeed:
    @pytest.fixture(scope="class")
    def created_post(self, student):
        payload = {
            "content_json": {"root": {"children": []}},
            "content_text": "TEST_iter5 hello world",
            "is_question": False,
        }
        r = requests.post(
            f"{BASE_URL}/api/feed/posts",
            headers=_h(student["token"]),
            json=payload,
            timeout=30,
        )
        assert r.status_code == 200, r.text
        return r.json()

    @pytest.fixture(scope="class")
    def question_post(self, student):
        r = requests.post(
            f"{BASE_URL}/api/feed/posts",
            headers=_h(student["token"]),
            json={
                "content_json": {"root": {}},
                "content_text": "TEST_iter5 question?",
                "is_question": True,
            },
            timeout=30,
        )
        assert r.status_code == 200
        return r.json()

    def test_create_post_shape(self, created_post):
        assert created_post["id"]
        assert created_post["content_text"].startswith("TEST_iter5")
        assert created_post["is_question"] is False
        assert "_id" not in created_post

    def test_list_posts_orders_and_enriches(self, student, created_post):
        r = requests.get(
            f"{BASE_URL}/api/feed/posts", headers=_h(student["token"]), timeout=30
        )
        assert r.status_code == 200
        posts = r.json()
        assert isinstance(posts, list) and len(posts) >= 1
        for p in posts:
            for k in ("like_count", "liked_by_me", "comment_count", "author_avatar_file_id"):
                assert k in p
            assert "like_user_ids" not in p
        ids = [p["id"] for p in posts]
        assert created_post["id"] in ids

    def test_only_questions_filter(self, student, question_post):
        r = requests.get(
            f"{BASE_URL}/api/feed/posts?only_questions=true",
            headers=_h(student["token"]),
            timeout=30,
        )
        assert r.status_code == 200
        posts = r.json()
        assert all(p["is_question"] for p in posts)
        assert any(p["id"] == question_post["id"] for p in posts)

    def test_toggle_like(self, student, created_post):
        pid = created_post["id"]
        r1 = requests.post(
            f"{BASE_URL}/api/feed/posts/{pid}/like",
            headers=_h(student["token"]),
            timeout=30,
        )
        assert r1.status_code == 200
        assert r1.json()["action"] == "liked"
        assert r1.json()["like_count"] == 1

        r2 = requests.post(
            f"{BASE_URL}/api/feed/posts/{pid}/like",
            headers=_h(student["token"]),
            timeout=30,
        )
        assert r2.json()["action"] == "unliked"
        assert r2.json()["like_count"] == 0

    def test_add_comment_increments_count(self, student, created_post):
        pid = created_post["id"]
        r = requests.post(
            f"{BASE_URL}/api/feed/posts/{pid}/comments",
            headers=_h(student["token"]),
            json={"content_text": "TEST_iter5 nice"},
            timeout=30,
        )
        assert r.status_code == 200, r.text
        # GET post detail
        rg = requests.get(
            f"{BASE_URL}/api/feed/posts/{pid}",
            headers=_h(student["token"]),
            timeout=30,
        )
        assert rg.status_code == 200
        data = rg.json()
        assert data["post"]["comment_count"] >= 1
        assert any(c["content_text"] == "TEST_iter5 nice" for c in data["comments"])

    def test_delete_post_only_by_author(self, teacher, student, created_post):
        pid = created_post["id"]
        # teacher cannot delete student's post
        r_t = requests.delete(
            f"{BASE_URL}/api/feed/posts/{pid}",
            headers=_h(teacher["token"]),
            timeout=30,
        )
        assert r_t.status_code == 404  # endpoint uses author_id filter so 404

        # author can
        r_s = requests.delete(
            f"{BASE_URL}/api/feed/posts/{pid}",
            headers=_h(student["token"]),
            timeout=30,
        )
        assert r_s.status_code == 200

        # comments cascade -> get post 404
        rg = requests.get(
            f"{BASE_URL}/api/feed/posts/{pid}",
            headers=_h(student["token"]),
            timeout=30,
        )
        assert rg.status_code == 404


# ---------------------------------------------------------------------------
# Regression: basic existing endpoints still work
# ---------------------------------------------------------------------------
class TestRegression:
    def test_me_stats(self, student):
        r = requests.get(
            f"{BASE_URL}/api/me/stats", headers=_h(student["token"]), timeout=30
        )
        assert r.status_code == 200
        body = r.json()
        assert "stats" in body and "xp" in body["stats"]

    def test_libraries_list(self, teacher):
        r = requests.get(
            f"{BASE_URL}/api/libraries", headers=_h(teacher["token"]), timeout=30
        )
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_classes_list(self, teacher):
        r = requests.get(
            f"{BASE_URL}/api/classes", headers=_h(teacher["token"]), timeout=30
        )
        assert r.status_code == 200
