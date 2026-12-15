"""
firebase_admin.py
Firebase Admin SDK initialization + helpers for the Smart Industry 360 FastAPI backend.

Configuration comes from .env (loaded by backend.config):
  GOOGLE_APPLICATION_CREDENTIALS   path to the service-account JSON
  FIREBASE_DATABASE_URL            region-specific Realtime Database URL
  FIREBASE_ENABLED                 true/false

NOTE: all helpers here are BLOCKING network calls. From async code call them with
`await asyncio.to_thread(...)` so the API / WebSocket event loop is never frozen.
"""

from __future__ import annotations

import datetime
import logging
import math
import re
import time
from pathlib import Path
from typing import Any

from backend.config import settings, BASE_DIR  # importing config loads .env first

logger = logging.getLogger("smart_industry.firebase")

VALID_URL_SUFFIXES = (".firebaseio.com", ".firebasedatabase.app")
_FORBIDDEN_KEY_CHARS = re.compile(r"[.$#\[\]/]")


# ─── Time + key helpers (shared by every module that writes to Firebase) ────

def to_iso_z(dt: datetime.datetime | None) -> str | None:
    """ISO-8601 UTC with trailing Z. Naive datetimes (what SQLite returns) are UTC.
    Without the Z, browsers read the string as LOCAL time and show wrong times."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=datetime.timezone.utc)
    dt = dt.astimezone(datetime.timezone.utc)
    return dt.strftime("%Y-%m-%dT%H:%M:%S.") + f"{dt.microsecond // 1000:03d}Z"


def to_epoch_ms(dt: datetime.datetime | None) -> int:
    """Epoch milliseconds; naive datetimes are treated as UTC (never server-local time)."""
    if dt is None:
        return 0
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=datetime.timezone.utc)
    return int(dt.timestamp() * 1000)


def safe_key(key: Any) -> str:
    """Realtime Database keys cannot contain . $ # [ ] /"""
    cleaned = _FORBIDDEN_KEY_CHARS.sub("_", str(key)).strip()
    return cleaned or "_"


def _resolve_service_account_path() -> str | None:
    configured = (settings.GOOGLE_APPLICATION_CREDENTIALS or "").strip()
    if configured:
        raw = Path(configured).expanduser()
        candidates = [raw] if raw.is_absolute() else [Path.cwd() / raw, BASE_DIR / raw]
        for candidate in candidates:
            if candidate.is_file():
                return str(candidate.resolve())
        logger.warning(f"GOOGLE_APPLICATION_CREDENTIALS points to a missing file: {configured}")

    for fallback in (BASE_DIR / "backend" / "serviceAccountKey.json", BASE_DIR / "serviceAccountKey.json"):
        if fallback.is_file():
            return str(fallback)

    for json_file in sorted(BASE_DIR.glob("*firebase-adminsdk*.json")):
        if json_file.is_file():
            return str(json_file)

    return None


_firebase_enabled = False
_firebase_db = None
_firebase_project_id: str | None = None
_firebase_database_url = (settings.FIREBASE_DATABASE_URL or "").strip().rstrip("/")
_firebase_error: str | None = None
_last_handshake_ok: bool | None = None
_last_handshake_at: str | None = None
_last_handshake_latency_ms: float | None = None
_last_handshake_error: str | None = None

service_account_path = _resolve_service_account_path()

if not settings.FIREBASE_ENABLED:
    _firebase_error = "Disabled by FIREBASE_ENABLED=false"
    logger.info("Firebase integration disabled by configuration.")

elif not service_account_path:
    _firebase_error = "Service account JSON not found"
    logger.warning(
        "Firebase service account JSON not found. Set GOOGLE_APPLICATION_CREDENTIALS in .env. "
        "Firebase integration is DISABLED (NO-OP mode)."
    )

else:
    if not (_firebase_database_url.startswith("https://")
            and _firebase_database_url.endswith(VALID_URL_SUFFIXES)):
        logger.warning(
            f"FIREBASE_DATABASE_URL looks wrong: '{_firebase_database_url}'. Copy the exact URL "
            "from Firebase Console > Realtime Database > Data."
        )
    try:
        import json as _json
        import firebase_admin  # the installed Google package (this file lives in backend/)
        from firebase_admin import credentials, db as rtdb

        try:
            _firebase_project_id = _json.loads(
                Path(service_account_path).read_text(encoding="utf-8")
            ).get("project_id")
        except Exception:
            _firebase_project_id = None

        if _firebase_project_id and _firebase_project_id not in _firebase_database_url:
            logger.warning(
                f"Key project '{_firebase_project_id}' does not match database URL "
                f"{_firebase_database_url}"
            )

        if not firebase_admin._apps:
            cred = credentials.Certificate(service_account_path)
            firebase_admin.initialize_app(cred, {"databaseURL": _firebase_database_url})
            logger.info(
                f"Firebase Admin SDK initialized (project={_firebase_project_id}, "
                f"db={_firebase_database_url})."
            )
        else:
            logger.info("Firebase Admin SDK already initialized - reusing existing app.")

        _firebase_db = rtdb.reference("/")
        _firebase_enabled = True

    except Exception as exc:
        _firebase_error = str(exc)
        logger.warning(
            f"Firebase Admin SDK failed to initialize ({exc}). "
            "Running in NO-OP mode - Firebase writes will be skipped."
        )


# ─── Serialization & status helpers ─────────────────────────────────────────

def _safe_serialize(value: Any) -> Any:
    """Convert datetimes / Paths / NaN into values Realtime Database accepts."""
    if isinstance(value, datetime.datetime):
        return to_iso_z(value)
    if isinstance(value, datetime.date):
        return value.isoformat()
    if isinstance(value, Path):
        return str(value)
    if isinstance(value, float):
        return None if (math.isnan(value) or math.isinf(value)) else value
    if isinstance(value, dict):
        return {safe_key(k): _safe_serialize(v) for k, v in value.items()}
    if isinstance(value, (list, tuple, set)):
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
    """Active write/read/delete roundtrip against Firebase RTDB (blocking)."""
    global _last_handshake_ok, _last_handshake_at, _last_handshake_latency_ms, _last_handshake_error

    now_iso = lambda: to_iso_z(datetime.datetime.now(datetime.timezone.utc))

    if not is_firebase_enabled() or _firebase_db is None:
        _last_handshake_ok = False
        _last_handshake_at = now_iso()
        _last_handshake_error = _firebase_error or "Firebase Admin SDK is not enabled"
        return get_firebase_status()

    last_exc: Exception | None = None
    for attempt in range(retries + 1):
        started = time.perf_counter()
        try:
            checked_at = now_iso()
            probe_ref = _firebase_db.child("_health_probe").child("backend")
            probe_ref.set({"status": "OK", "project_id": _firebase_project_id, "checked_at": checked_at})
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
    _last_handshake_at = now_iso()
    _last_handshake_latency_ms = None
    _last_handshake_error = str(last_exc) if last_exc else "Handshake failed"
    logger.warning(
        f"Firebase RTDB handshake failed: {_last_handshake_error} "
        "(check FIREBASE_DATABASE_URL region, key file, internet)."
    )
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


# ─── Public Realtime Database helpers ───────────────────────────────────────

def writeData(path: str, value: Any) -> bool:
    """Set (overwrite) a value at path."""
    clean_path = path.strip("/")
    payload = _safe_serialize(value)

    def _op():
        target = _firebase_db if not clean_path else _firebase_db.child(clean_path)
        target.set(payload)
        return True

    return bool(_with_retry(_op, f"writeData({path})", default=False))


def updateData(path: str, value: dict) -> bool:
    """Merge child fields at path without touching siblings."""
    clean_path = path.strip("/")
    payload = _safe_serialize(value)

    def _op():
        target = _firebase_db if not clean_path else _firebase_db.child(clean_path)
        target.update(payload)
        return True

    return bool(_with_retry(_op, f"updateData({path})", default=False))


def multiUpdate(updates: dict[str, Any], chunk_size: int = 300) -> bool:
    """Write many paths in ONE round trip:  {"devices/D1/status": "ONLINE", "events/x": {...}}.
    A value of None deletes that path. Much faster than many writeData() calls and it
    never touches paths you did not list."""
    items = [(p.strip("/"), _safe_serialize(v)) for p, v in updates.items() if p.strip("/")]
    if not items:
        return True

    all_ok = True
    for start in range(0, len(items), chunk_size):
        chunk = dict(items[start:start + chunk_size])

        def _op(chunk=chunk):
            _firebase_db.update(chunk)
            return True

        if not _with_retry(_op, f"multiUpdate({len(chunk)} paths)", default=False):
            all_ok = False
    return all_ok


def pushData(path: str, value: Any) -> str | None:
    """Push a new child under a list path; returns the generated key."""
    clean_path = path.strip("/")
    payload = _safe_serialize(value)

    def _op():
        return _firebase_db.child(clean_path).push(payload).key

    return _with_retry(_op, f"pushData({path})", default=None)


def readData(path: str = "/") -> Any:
    clean_path = path.strip("/")

    def _op():
        target = _firebase_db if not clean_path else _firebase_db.child(clean_path)
        return target.get()

    return _with_retry(_op, f"readData({path})", default=None)


def readShallowKeys(path: str) -> list[str] | None:
    """List only the child KEYS of a node (no values - cheap even for big nodes).
    Returns None when the read fails."""
    clean_path = path.strip("/")

    def _op():
        target = _firebase_db if not clean_path else _firebase_db.child(clean_path)
        data = target.get(shallow=True)
        return list(data.keys()) if isinstance(data, dict) else []

    return _with_retry(_op, f"readShallowKeys({path})", default=None)


def deleteData(path: str) -> bool:
    clean_path = path.strip("/")
    if not clean_path:
        return False

    def _op():
        _firebase_db.child(clean_path).delete()
        return True

    return bool(_with_retry(_op, f"deleteData({path})", default=False))
