"""Emergent Object Storage wrapper. Files are uploaded to a session-scoped
storage. DB is the source of truth (soft-delete only)."""
import logging
import os
import uuid
from typing import Optional

import requests

STORAGE_URL = "https://integrations.emergentagent.com/objstore/api/v1/storage"
EMERGENT_KEY = os.environ.get("EMERGENT_LLM_KEY")
APP_NAME = "egitim-kocu"

logger = logging.getLogger(__name__)

_storage_key: Optional[str] = None


def init_storage() -> str:
    """Initialize once and reuse the storage_key for the lifetime of the
    process. Subsequent calls return the cached key."""
    global _storage_key
    if _storage_key:
        return _storage_key
    resp = requests.post(
        f"{STORAGE_URL}/init",
        json={"emergent_key": EMERGENT_KEY},
        timeout=30,
    )
    resp.raise_for_status()
    _storage_key = resp.json()["storage_key"]
    return _storage_key


def _refresh_on_403(func):
    """Decorator: retry once on 403 (key may have expired)."""

    def wrapper(*args, **kwargs):
        global _storage_key
        try:
            return func(*args, **kwargs)
        except requests.HTTPError as e:
            if e.response is not None and e.response.status_code == 403:
                _storage_key = None
                init_storage()
                return func(*args, **kwargs)
            raise

    return wrapper


@_refresh_on_403
def put_object(path: str, data: bytes, content_type: str) -> dict:
    """Upload bytes. Returns {path, size, etag}."""
    key = init_storage()
    resp = requests.put(
        f"{STORAGE_URL}/objects/{path}",
        headers={"X-Storage-Key": key, "Content-Type": content_type},
        data=data,
        timeout=120,
    )
    resp.raise_for_status()
    return resp.json()


@_refresh_on_403
def get_object(path: str) -> tuple[bytes, str]:
    """Download bytes. Returns (content, content_type)."""
    key = init_storage()
    resp = requests.get(
        f"{STORAGE_URL}/objects/{path}",
        headers={"X-Storage-Key": key},
        timeout=60,
    )
    resp.raise_for_status()
    return resp.content, resp.headers.get(
        "Content-Type", "application/octet-stream"
    )


def build_path(user_id: str, ext: str, kind: str = "uploads") -> str:
    safe_ext = ext.lower().lstrip(".") or "bin"
    return f"{APP_NAME}/{kind}/{user_id}/{uuid.uuid4()}.{safe_ext}"


MIME = {
    "jpg": "image/jpeg",
    "jpeg": "image/jpeg",
    "png": "image/png",
    "gif": "image/gif",
    "webp": "image/webp",
    "pdf": "application/pdf",
    "json": "application/json",
    "csv": "text/csv",
    "txt": "text/plain",
    "md": "text/markdown",
}


def guess_content_type(filename: str, fallback: str = "application/octet-stream") -> str:
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    return MIME.get(ext, fallback)
