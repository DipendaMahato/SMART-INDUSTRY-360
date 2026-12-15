"""
firebase_manager.py
Non-blocking Firebase Realtime Database reporter for Smart Industry 360
Integrated YOLO11 Industrial Safety Monitoring System.

Writes into the dashboard database structure:
  - vision_status/plant_{plant_id}   (live 4-model status, FPS, alarm, evidence counts)
  - ai_models/{n}                    (weights_present / weights_file only; metrics untouched)
  - events/{event_id}                (event lifecycle: ACTIVE -> RESOLVED)
  - event_images/{event_id}          (base64 JPEG snapshot)

Also provides load_firebase_settings(): reads .env (FIREBASE_DATABASE_URL,
GOOGLE_APPLICATION_CREDENTIALS) so the region-specific database URL and the
key path come from your project configuration.
"""

from __future__ import annotations

import base64
import os
import queue
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

# Your database lives in the Asia region (taken from the project .env).
DEFAULT_DATABASE_URL = (
    "https://smart-industry-90b78-default-rtdb.asia-southeast1.firebasedatabase.app"
)

VALID_URL_SUFFIXES = (".firebaseio.com", ".firebasedatabase.app")


# =====================================================================
# Time helpers (ISO-8601 UTC with trailing Z, same style as the seed data)
# =====================================================================

def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _utc_iso(dt: datetime | None = None) -> str:
    return (dt or _utc_now()).strftime("%Y-%m-%dT%H:%M:%SZ")


def _utc_ms(dt: datetime | None = None) -> int:
    return int((dt or _utc_now()).timestamp() * 1000)


def _stamp() -> dict:
    """Both spellings, so any dashboard version can read the heartbeat."""
    now = _utc_iso()
    return {"last_updated": now, "last_update": now}


# =====================================================================
# .env loading + settings resolution
# =====================================================================

def _load_env_file(path: Path) -> None:
    """Minimal .env reader. Keeps Windows backslashes untouched and never
    overrides variables that are already set in the real environment."""
    try:
        text = path.read_text(encoding="utf-8-sig")
    except OSError:
        return

    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[7:].strip()
        if "=" not in line:
            continue
        key, _, value = line.partition("=")
        key, value = key.strip(), value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
            value = value[1:-1]
        elif " #" in value:
            value = value.split(" #", 1)[0].strip()
        if key and key not in os.environ:
            os.environ[key] = value


def load_firebase_settings(base_dir: Path | str) -> tuple[Path, str]:
    """Return (service_account_key_path, database_url).

    Key search order:
      FIREBASE_KEY_PATH, GOOGLE_APPLICATION_CREDENTIALS (from env/.env),
      serviceAccountKey.json, backend/serviceAccountKey.json,
      any *firebase-adminsdk*.json in the project folder or its parent.
    """
    base_dir = Path(base_dir)

    for folder in (base_dir, base_dir.parent):
        _load_env_file(folder / ".env")

    candidates: list[Path] = []

    for var in ("FIREBASE_KEY_PATH", "GOOGLE_APPLICATION_CREDENTIALS"):
        value = os.environ.get(var, "").strip()
        if value:
            path = Path(value).expanduser()
            if not path.is_absolute():
                path = base_dir / path
            candidates.append(path)

    candidates += [
        base_dir / "serviceAccountKey.json",
        base_dir / "backend" / "serviceAccountKey.json",
    ]

    for folder in (base_dir, base_dir.parent):
        candidates += sorted(folder.glob("*firebase-adminsdk*.json"))

    key_path = next((c for c in candidates if c.is_file()), candidates[0])

    url = os.environ.get("FIREBASE_DATABASE_URL", "").strip().rstrip("/")
    return key_path, (url or DEFAULT_DATABASE_URL)


# =====================================================================
# Reporter
# =====================================================================

class FirebaseReporter:
    """Thread-safe, queue-backed Firebase Realtime Database publisher.

    * Events / evidence / models go through a queue that is never silently
      dropped.
    * Live status is a "latest value wins" slot, so a slow connection can
      never build up a backlog of stale frames.
    """

    def __init__(
        self,
        key_path: Path | str,
        database_url: str,
        plant_id: int = 1,
        device_id: str = "camera_1",
        enabled: bool = True,
        live_interval: float = 0.8,
    ):
        self.key_path = Path(key_path)
        self.database_url = database_url.strip().rstrip("/")
        self.plant_id = int(plant_id)
        self.device_id = device_id
        self.live_interval = live_interval
        self.status_path = f"vision_status/plant_{self.plant_id}"
        self.enabled = False
        self._root_ref = None

        self._queue: queue.Queue = queue.Queue(maxsize=500)
        self._running = threading.Event()
        self._thread: threading.Thread | None = None

        self._live_lock = threading.Lock()
        self._live_pending: dict | None = None
        self._last_live_push = 0.0
        self._last_live_signature: Any = None

        self._error_log_times: dict[str, float] = {}
        self.handshake_ok = False
        self.handshake_latency_ms: float | None = None

        # Active event state keyed by event_type ("FIRE", "PPE", "FALL", "PROXIMITY")
        self._active_events: dict[str, dict] = {}
        self._evidence_counts: dict[str, int] = {
            "FIRE": 0,
            "PPE": 0,
            "FALL": 0,
            "PROXIMITY": 0,
            "MANUAL": 0,
        }

        if not enabled:
            print("FirebaseReporter: disabled by configuration.")
            return

        if not self.key_path.is_file():
            print(f"FirebaseReporter: service account JSON not found at {self.key_path}. "
                  "Cloud sync disabled.")
            return

        if not (self.database_url.startswith("https://")
                and self.database_url.endswith(VALID_URL_SUFFIXES)):
            print(f"FirebaseReporter WARNING: database URL looks wrong: {self.database_url}\n"
                  "   Copy the exact URL from Firebase Console > Realtime Database > Data.")

        try:
            import firebase_admin
            from firebase_admin import credentials, db as rtdb

            if not firebase_admin._apps:
                cred = credentials.Certificate(str(self.key_path))
                firebase_admin.initialize_app(cred, {"databaseURL": self.database_url})
            self._root_ref = rtdb.reference("/")
            self.enabled = True
            self._load_existing_counts()
            print(f"FirebaseReporter initialised for {self.database_url}")
        except Exception as exc:
            print(f"FirebaseReporter initialization failed ({exc}). Cloud sync disabled.")
            self.enabled = False

    # -----------------------------------------------------------------
    # Internals
    # -----------------------------------------------------------------

    def _load_existing_counts(self):
        if not self.enabled or self._root_ref is None:
            return
        try:
            existing = self._root_ref.child(f"{self.status_path}/evidence_counts").get()
            if isinstance(existing, dict):
                for key in self._evidence_counts:
                    value = existing.get(key)
                    if isinstance(value, (int, float)):
                        self._evidence_counts[key] = int(value)
        except Exception:
            pass

    def _log_error(self, path: str, exc: Exception):
        """Print a given write error at most once every 30 seconds."""
        now = time.time()
        key = path.split("/")[0]
        if now - self._error_log_times.get(key, 0.0) >= 30.0:
            self._error_log_times[key] = now
            print(f"FirebaseReporter write error ({path}): {exc}")

    def _enqueue(self, op: str, path: str, payload: Any):
        if not self.enabled:
            return
        try:
            self._queue.put_nowait((op, path.strip("/"), payload))
        except queue.Full:
            print(f"FirebaseReporter: upload queue full, dropped a write for {path}")

    def _write(self, op: str, path: str, payload: Any) -> bool:
        if self._root_ref is None:
            return False
        ref = self._root_ref.child(path) if path else self._root_ref
        for attempt in range(2):
            try:
                if op == "set":
                    ref.set(payload)
                else:
                    ref.update(payload)
                return True
            except Exception as exc:
                if attempt == 0:
                    time.sleep(0.3)
                    continue
                self._log_error(path, exc)
        return False

    def _worker(self):
        while True:
            try:
                op, path, payload = self._queue.get(timeout=0.2)
                try:
                    self._write(op, path, payload)
                finally:
                    self._queue.task_done()
            except queue.Empty:
                pass

            with self._live_lock:
                pending = self._live_pending
                self._live_pending = None

            if pending is not None:
                self._write("update", self.status_path, pending)
            elif not self._running.is_set() and self._queue.empty():
                break

    # -----------------------------------------------------------------
    # Public API
    # -----------------------------------------------------------------

    def verify_handshake(self) -> bool:
        """Write/read/delete roundtrip against Firebase RTDB."""
        if not self.enabled or self._root_ref is None:
            self.handshake_ok = False
            return False

        probe_ref = self._root_ref.child(f"_health_probe/vision_plant_{self.plant_id}")
        started = time.perf_counter()

        try:
            probe_ref.set({
                "status": "OK",
                "device_id": self.device_id,
                "plant_id": self.plant_id,
                "checked_at": _utc_iso(),
            })
            read_back = probe_ref.get()
            probe_ref.delete()

            ok = isinstance(read_back, dict) and read_back.get("status") == "OK"
            self.handshake_ok = ok
            self.handshake_latency_ms = (
                round((time.perf_counter() - started) * 1000, 1) if ok else None
            )

            if ok:
                print(f"[FirebaseReporter] Handshake VERIFIED -> {self.database_url} "
                      f"(plant_{self.plant_id}, {self.handshake_latency_ms} ms)")
            else:
                print("[FirebaseReporter] Handshake failed: read-back mismatch.")
            return ok

        except Exception as exc:
            self.handshake_ok = False
            self.handshake_latency_ms = None
            print(f"[FirebaseReporter] Handshake FAILED: {exc}")
            print("   Likely causes: wrong database URL/region (check FIREBASE_DATABASE_URL in "
                  ".env), key from another project, no internet, or PC clock wrong.")
            return False

    def start(self):
        if not self.enabled:
            return
        self.verify_handshake()
        self._running.set()
        self._thread = threading.Thread(target=self._worker, daemon=True)
        self._thread.start()
        self._enqueue("update", self.status_path, {
            "plant_id": self.plant_id,
            "device_id": self.device_id,
            "monitor_connected": True,
            "camera_connected": False,
            "handshake_ok": self.handshake_ok,
            **_stamp(),
        })

    def publish_models(self, models_info: list[dict]):
        """Publish the model list to vision_status and update ONLY the
        weights fields of ai_models (precision/recall/F1 stay untouched)."""
        if not self.enabled:
            return
        for m in models_info:
            number = m.get("model_number")
            if number is None:
                continue
            self._enqueue("update", f"ai_models/{number}", {
                "weights_file": m.get("weights_file"),
                "weights_present": bool(m.get("weights_present")),
            })
        self._enqueue("set", f"{self.status_path}/models", models_info)

    def push_live(self, **kwargs):
        if not self.enabled:
            return

        now = time.time()
        plant_id = int(kwargs.get("plant_id", self.plant_id))
        alarm_state = bool(kwargs.get("alarm_active", False))
        cam_state = bool(kwargs.get("camera_connected", False))
        fire_state = bool((kwargs.get("fire") or {}).get("active", False))
        ppe_state = bool((kwargs.get("ppe") or {}).get("violation_active", False))
        fall_state = bool((kwargs.get("fall") or {}).get("active", False))
        prox_state = bool((kwargs.get("proximity") or {}).get("active", False))

        signature = (cam_state, alarm_state, fire_state, ppe_state, fall_state, prox_state)
        state_changed = signature != self._last_live_signature

        if not state_changed and (now - self._last_live_push < self.live_interval):
            return

        self._last_live_push = now
        self._last_live_signature = signature

        payload = {
            "plant_id": plant_id,
            "device_id": self.device_id,
            "monitor_connected": bool(kwargs.get("monitor_connected", True)),
            "camera_connected": cam_state,
            "alarm_active": alarm_state,
            "fps": float(kwargs.get("fps", 0.0)),
            "detection_count": int(kwargs.get("detection_count", 0)),
            "fire": kwargs.get("fire") or {
                "active": False,
                "confidence": 0.0,
                "status_text": "FIRE: NORMAL",
            },
            "ppe": kwargs.get("ppe") or {
                "violation_active": False,
                "status_text": "PPE: NO VIOLATION CLASS DETECTED",
            },
            "fall": kwargs.get("fall") or {
                "active": False,
                "confidence": 0.0,
                "status_text": "FALL: NORMAL",
            },
            "proximity": kwargs.get("proximity") or {
                "active": False,
                "gap_threshold": 0.08,
                "status_text": "PROXIMITY: NO VISUAL RISK",
            },
            "evidence_counts": dict(self._evidence_counts),
            "total_evidence_images": sum(self._evidence_counts.values()),
            **_stamp(),
        }

        with self._live_lock:
            self._live_pending = payload      # latest value wins

    def _encode_snapshot(self, frame) -> str | None:
        if frame is None:
            return None
        try:
            import cv2
            height, width = frame.shape[:2]
            if width > 640:
                scale = 640.0 / width
                frame = cv2.resize(frame, (640, max(1, int(height * scale))))
            ok, buf = cv2.imencode(".jpg", frame, [int(cv2.IMWRITE_JPEG_QUALITY), 75])
            if not ok:
                return None
            b64 = base64.b64encode(buf.tobytes()).decode("ascii")
            return f"data:image/jpeg;base64,{b64}"
        except Exception:
            return None

    def update_event(
        self,
        event_type: str,
        active: bool,
        confidence: float = 0.0,
        frame=None,
        extra: dict | None = None,
    ):
        """Call every frame with the CONFIRMED alert state."""
        if not self.enabled:
            return

        current = self._active_events.get(event_type)
        now = _utc_now()
        confidence = round(float(confidence or 0.0), 3)

        if active and current is None:
            event_id = f"{event_type.lower()}_{_utc_ms(now)}"
            severity = "CRITICAL" if event_type in {"FIRE", "FALL"} else "HIGH"
            title_map = {
                "FIRE": "FIRE: DETECTED",
                "PPE": "PPE: VIOLATION",
                "FALL": "FALL: POSSIBLE FALL DETECTED",
                "PROXIMITY": "PROXIMITY: WORKER-FORKLIFT RISK",
            }
            event_record = {
                "id": event_id,
                "source": "VISION_CAMERA",
                "plant_id": self.plant_id,
                "device_id": self.device_id,
                "type": event_type,
                "status": "ACTIVE",
                "severity": severity,
                "title": title_map.get(event_type, event_type),
                "confidence": confidence,
                "peak_confidence": confidence,
                "started_at": _utc_iso(now),
                "started_at_ms": _utc_ms(now),
            }
            if extra:
                event_record.update(extra)

            self._active_events[event_type] = event_record
            self._enqueue("set", f"events/{event_id}", event_record)

            encoded = self._encode_snapshot(frame)
            if encoded:
                self._enqueue("set", f"event_images/{event_id}", {
                    "event_id": event_id,
                    "plant_id": self.plant_id,
                    "device_id": self.device_id,
                    "type": event_type,
                    "image_data_url": encoded,
                    "captured_at": _utc_iso(now),
                })

        elif active and current is not None:
            if confidence > current.get("peak_confidence", 0.0) + 0.05:
                current["peak_confidence"] = confidence
                self._enqueue("update", f"events/{current['id']}",
                              {"peak_confidence": confidence})

        elif not active and current is not None:
            started_ms = current.get("started_at_ms", _utc_ms(now))
            self._enqueue("update", f"events/{current['id']}", {
                "status": "RESOLVED",
                "ended_at": _utc_iso(now),
                "ended_at_ms": _utc_ms(now),
                "duration_seconds": round((_utc_ms(now) - started_ms) / 1000.0, 1),
            })
            self._active_events.pop(event_type, None)

    def record_evidence(self, event_type: str):
        et = event_type.upper()
        self._evidence_counts[et] = self._evidence_counts.get(et, 0) + 1
        if not self.enabled:
            return
        self._enqueue("update", self.status_path, {
            "evidence_counts": dict(self._evidence_counts),
            "total_evidence_images": sum(self._evidence_counts.values()),
            **_stamp(),
        })

    def stop(self):
        if not self.enabled:
            return

        # Resolve any ongoing events cleanly on shutdown
        for et in list(self._active_events.keys()):
            self.update_event(et, False)

        standby_payload = {
            "monitor_connected": False,
            "camera_connected": False,
            "alarm_active": False,
            "fps": 0.0,
            "detection_count": 0,
            "fire": {"active": False, "confidence": 0.0, "status_text": "FIRE: NORMAL"},
            "ppe": {"violation_active": False,
                    "status_text": "PPE: NO VIOLATION CLASS DETECTED"},
            "fall": {"active": False, "confidence": 0.0, "status_text": "FALL: NORMAL"},
            "proximity": {"active": False, "gap_threshold": 0.08,
                          "status_text": "PROXIMITY: NO VISUAL RISK"},
            **_stamp(),
        }

        with self._live_lock:
            self._live_pending = standby_payload   # final state always wins

        self._running.clear()

        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=8)
        else:
            # worker never started: write the standby state directly
            self._write("update", self.status_path, standby_payload)
