"""
firebase_admin.py
Firebase Admin SDK initialization for the Smart Industry 360 FastAPI backend.

Automatically loads `.env` (if present) and locates the Firebase service account JSON via:
  1. GOOGLE_APPLICATION_CREDENTIALS environment variable
  2. backend/serviceAccountKey.json
  3. Any *firebase-adminsdk*.json file in the project root directory
"""

import os
import time
import datetime
import logging
from pathlib import Path
from typing import Any

logger = logging.getLogger("smart_industry.firebase")

BASE_DIR = Path(__file__).resolve().parent.parent
DEFAULT_DATABASE_URL = "https://smart-industry-90b78-default-rtdb.asia-southeast1.firebasedatabase.app"


def _load_dotenv_if_present() -> None:
    """Lightweight .env loader so credentials work without external dotenv dependency."""
    env_path = BASE_DIR / ".env"
    if not env_path.is_file():
        return
    try:
        for raw_line in env_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = val
    except Exception as exc:
        logger.warning(f"Failed to read .env file: {exc}")


def _resolve_service_account_path() -> str | None:
    """Resolve the Firebase Admin SDK service account JSON path."""
    env_path = os.getenv("GOOGLE_APPLICATION_CREDENTIALS")
    if env_path:
        candidate = Path(env_path)
        if not candidate.is_absolute():
            candidate = (BASE_DIR / candidate).resolve()
        if candidate.is_file():
            return str(candidate)

    backend_key = BASE_DIR / "backend" / "serviceAccountKey.json"
    if backend_key.is_file():
        return str(backend_key)

    for json_file in sorted(BASE_DIR.glob("*firebase-adminsdk*.json")):
        if json_file.is_file():
            return str(json_file)

    return None


_load_dotenv_if_present()

_firebase_enabled = False
_firebase_db = None
_firebase_project_id: str | None = None
_firebase_database_url = os.getenv("FIREBASE_DATABASE_URL", DEFAULT_DATABASE_URL)
_firebase_error: str | None = None
_last_handshake_ok: bool | None = None
_last_handshake_at: str | None = None
_last_handshake_latency_ms: float | None = None
_last_handshake_error: str | None = None

service_account_path = _resolve_service_account_path()

if service_account_path:
    try:
        import json as _json
        import firebase_admin
        from firebase_admin import credentials, db as rtdb

        try:
            _firebase_project_id = _json.loads(
                Path(service_account_path).read_text(encoding="utf-8")
            ).get("project_id")
        except Exception:
            _firebase_project_id = "smart-industry-90b78"

        if not firebase_admin._apps:
            cred = credentials.Certificate(service_account_path)
            firebase_admin.initialize_app(
                cred,
                {
                    "databaseURL": _firebase_database_url,
                },
            )
            logger.info(
                f"Firebase Admin SDK initialized successfully (project={_firebase_project_id}, db={_firebase_database_url})."
            )
        else:
            logger.info("Firebase Admin SDK already initialized — reusing existing app.")

        _firebase_db = rtdb.reference("/")
        _firebase_enabled = True

    except Exception as exc:
        _firebase_error = str(exc)
        logger.warning(
            f"Firebase Admin SDK failed to initialize ({exc}). "
            "Running in NO-OP mode — Firebase writes will be skipped."
        )
else:
    _firebase_error = "Service account JSON not found"
    logger.warning(
        "Firebase service account JSON not found. "
        "Firebase integration is DISABLED (NO-OP mode)."
    )


# ─── Serialization & Status Helpers ──────────────────────────────────────────

def _safe_serialize(value: Any) -> Any:
    """Recursively convert datetime/Path objects into JSON-serializable primitives for Firebase."""
    if isinstance(value, datetime.datetime):
        return value.isoformat()
    if isinstance(value, datetime.date):
        return value.isoformat()
    if isinstance(value, Path):
        return str(value)
    if isinstance(value, dict):
        return {str(k): _safe_serialize(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_safe_serialize(v) for v in value]
    return value


def is_firebase_enabled() -> bool:
    return _firebase_enabled and _firebase_db is not None


def get_firebase_status() -> dict:
    return {
        "enabled": is_firebase_enabled(),
        "project_id": _firebase_project_id,
        "database_url": _firebase_database_url,
        "credentials_configured": bool(service_account_path),
        "error": _firebase_error,
        "roundtrip_ok": _last_handshake_ok,
        "last_handshake_at": _last_handshake_at,
        "latency_ms": _last_handshake_latency_ms,
        "handshake_error": _last_handshake_error,
    }


def perform_firebase_handshake(retries: int = 2, retry_delay: float = 1.0) -> dict:
    """Perform an active write/read/delete roundtrip handshake against Firebase RTDB."""
    global _last_handshake_ok, _last_handshake_at, _last_handshake_latency_ms, _last_handshake_error

    if not is_firebase_enabled() or _firebase_db is None:
        _last_handshake_ok = False
        _last_handshake_at = datetime.datetime.now(datetime.timezone.utc).isoformat()
        _last_handshake_error = _firebase_error or "Firebase Admin SDK is not enabled"
        return get_firebase_status()

    last_exc: Exception | None = None
    for attempt in range(retries + 1):
        started = time.perf_counter()
        try:
            checked_at = datetime.datetime.now(datetime.timezone.utc).isoformat()
            probe_ref = _firebase_db.child("_health_probe")
            probe_ref.set({
                "status": "OK",
                "project_id": _firebase_project_id,
                "checked_at": checked_at,
            })
            read_back = probe_ref.get()
            probe_ref.delete()

            latency_ms = round((time.perf_counter() - started) * 1000, 1)
            ok = isinstance(read_back, dict) and read_back.get("status") == "OK"
            _last_handshake_ok = ok
            _last_handshake_at = checked_at
            _last_handshake_latency_ms = latency_ms
            _last_handshake_error = None if ok else "Roundtrip read-back mismatch"
            if ok:
                logger.info(f"Firebase RTDB handshake verified ({latency_ms} ms).")
                return get_firebase_status()
        except Exception as exc:
            last_exc = exc
            if attempt < retries:
                time.sleep(retry_delay * (attempt + 1))

    _last_handshake_ok = False
    _last_handshake_at = datetime.datetime.now(datetime.timezone.utc).isoformat()
    _last_handshake_latency_ms = None
    _last_handshake_error = str(last_exc) if last_exc else "Handshake failed"
    logger.warning(f"Firebase RTDB handshake failed: {_last_handshake_error}")
    return get_firebase_status()


def _with_retry(fn, op_name: str, default=False):
    if not _firebase_enabled or _firebase_db is None:
        return default
    for attempt in range(2):
        try:
            return fn()
        except Exception as exc:
            if attempt == 0:
                time.sleep(0.25)
                continue
            logger.error(f"Firebase {op_name} failed: {exc}")
            return default


# ─── Public Realtime Database CRUD Helpers ───────────────────────────────────

def writeData(path: str, value: Any) -> bool:
    """Write (set/overwrite) any JSON-serializable value to the given Realtime DB path."""
    clean_path = path.strip("/")
    payload = _safe_serialize(value)

    def _op():
        target = _firebase_db if not clean_path else _firebase_db.child(clean_path)
        target.set(payload)
        return True

    return bool(_with_retry(_op, f"writeData({path})", default=False))


def updateData(path: str, value: dict) -> bool:
    """Update specific child fields at the given Realtime DB path without overwriting siblings."""
    clean_path = path.strip("/")
    payload = _safe_serialize(value)

    def _op():
        target = _firebase_db if not clean_path else _firebase_db.child(clean_path)
        target.update(payload)
        return True

    return bool(_with_retry(_op, f"updateData({path})", default=False))


def pushData(path: str, value: Any) -> str | None:
    """Push a new child under a list path; returns the generated key."""
    clean_path = path.strip("/")
    payload = _safe_serialize(value)

    def _op():
        new_ref = _firebase_db.child(clean_path).push(payload)
        return new_ref.key

    return _with_retry(_op, f"pushData({path})", default=None)


def readData(path: str = "/") -> Any:
    """Read data from the given Realtime DB path."""
    clean_path = path.strip("/")

    def _op():
        target = _firebase_db if not clean_path else _firebase_db.child(clean_path)
        return target.get()

    return _with_retry(_op, f"readData({path})", default=None)


def deleteData(path: str) -> bool:
    """Delete the node at the given path."""
    clean_path = path.strip("/")
    if not clean_path:
        return False

    def _op():
        _firebase_db.child(clean_path).delete()
        return True

    return bool(_with_retry(_op, f"deleteData({path})", default=False))
