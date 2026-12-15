"""
firebase_manager.py
Non-blocking Firebase Realtime Database reporter for Smart Industry 360
Integrated YOLO11 Industrial Safety Monitoring System.

Writes directly to Firebase RTDB matching database/firebase_rules.json:
  - vision_status/plant_{plant_id}   (live 4-model status, FPS, alarm, evidence counts)
  - ai_models                        (4 YOLO11 model specs & weights status)
  - events/{event_id}                (public-read event lifecycle: ACTIVE -> RESOLVED)
  - event_images/{event_id}          (protected base64 JPEG snapshot metadata)
"""

import base64
import queue
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _utc_iso(dt: datetime | None = None) -> str:
    return (dt or _utc_now()).isoformat()


def _utc_ms(dt: datetime | None = None) -> int:
    return int((dt or _utc_now()).timestamp() * 1000)


class FirebaseReporter:
    """Thread-safe, queue-backed Firebase Realtime Database publisher."""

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
        self.database_url = database_url.rstrip("/")
        self.plant_id = int(plant_id)
        self.device_id = device_id
        self.live_interval = live_interval
        self.enabled = False
        self._root_ref = None

        self._queue: queue.Queue = queue.Queue(maxsize=64)
        self._running = threading.Event()
        self._thread: threading.Thread | None = None
        self._last_live_push = 0.0
        self._last_live_signature: Any = None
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
            print(f"FirebaseReporter: service account JSON not found at {self.key_path}. Cloud sync disabled.")
            return

        try:
            import firebase_admin
            from firebase_admin import credentials, db as rtdb

            if not firebase_admin._apps:
                cred = credentials.Certificate(str(self.key_path))
                firebase_admin.initialize_app(cred, {"databaseURL": self.database_url})
            self._root_ref = rtdb.reference("/")
            self.enabled = True
            self._load_existing_counts()
            print(f"FirebaseReporter connected to {self.database_url}")
        except Exception as exc:
            print(f"FirebaseReporter initialization failed ({exc}). Cloud sync disabled.")
            self.enabled = False

    def _load_existing_counts(self):
        if not self.enabled or self._root_ref is None:
            return
        try:
            existing = self._root_ref.child(f"vision_status/plant_{self.plant_id}/evidence_counts").get()
            if isinstance(existing, dict):
                for key in self._evidence_counts:
                    if isinstance(existing.get(key), int):
                        self._evidence_counts[key] = existing[key]
        except Exception:
            pass

    def _enqueue(self, op: str, path: str, payload: Any):
        if not self.enabled:
            return
        try:
            self._queue.put_nowait((op, path.strip("/"), payload))
        except queue.Full:
            # Drop stale live status update if queue is busy
            if op == "set" and path.startswith("vision_status"):
                return
            try:
                self._queue.get_nowait()
                self._queue.put_nowait((op, path.strip("/"), payload))
            except Exception:
                pass

    def verify_handshake(self) -> bool:
        """Verify live write/read roundtrip handshake against Firebase RTDB."""
        if not self.enabled or self._root_ref is None:
            self.handshake_ok = False
            return False
        probe_path = f"_health_probe/vision_plant_{self.plant_id}"
        started = time.perf_counter()
        try:
            probe_ref = self._root_ref.child(probe_path)
            probe_ref.set({
                "status": "OK",
                "device_id": self.device_id,
                "plant_id": self.plant_id,
                "checked_at": _utc_iso(),
            })
            read_back = probe_ref.get()
            probe_ref.delete()
            latency = round((time.perf_counter() - started) * 1000, 1)
            ok = isinstance(read_back, dict) and read_back.get("status") == "OK"
            self.handshake_ok = ok
            self.handshake_latency_ms = latency if ok else None
            if ok:
                print(
                    f"[FirebaseReporter] Handshake VERIFIED -> {self.database_url} "
                    f"(plant_{self.plant_id}, {latency} ms)"
                )
            else:
                print("[FirebaseReporter] Handshake failed: read-back verification mismatch.")
            return ok
        except Exception as exc:
            self.handshake_ok = False
            self.handshake_latency_ms = None
            print(f"[FirebaseReporter] Handshake FAILED ({exc}). Check internet/DNS connectivity.")
            return False

    def _worker(self):
        while self._running.is_set() or not self._queue.empty():
            try:
                op, path, payload = self._queue.get(timeout=0.3)
            except queue.Empty:
                continue
            try:
                if self._root_ref is not None:
                    ref = self._root_ref.child(path) if path else self._root_ref
                    for attempt in range(2):
                        try:
                            if op == "set":
                                ref.set(payload)
                            elif op == "update":
                                ref.update(payload)
                            break
                        except Exception as exc:
                            if attempt == 0:
                                time.sleep(0.3)
                                continue
                            print(f"FirebaseReporter write error ({path}): {exc}")
            finally:
                self._queue.task_done()

    def start(self):
        if not self.enabled:
            return
        self.verify_handshake()
        self._running.set()
        self._thread = threading.Thread(target=self._worker, daemon=True)
        self._thread.start()
        self._enqueue(
            "update",
            f"vision_status/plant_{self.plant_id}",
            {
                "plant_id": self.plant_id,
                "device_id": self.device_id,
                "monitor_connected": True,
                "camera_connected": False,
                "handshake_ok": self.handshake_ok,
                "last_updated": _utc_iso(),
            },
        )

    def publish_models(self, models_info: list[dict]):
        if not self.enabled:
            return
        for m in models_info:
            self._enqueue("update", f"ai_models/{m['model_number']}", m)
        self._enqueue("set", f"vision_status/plant_{self.plant_id}/models", models_info)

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
            "last_updated": _utc_iso(),
        }
        self._enqueue("update", f"vision_status/plant_{plant_id}", payload)

    def _encode_snapshot(self, frame) -> str | None:
        if frame is None:
            return None
        try:
            import cv2
            resized = cv2.resize(frame, (640, 360))
            ok, buf = cv2.imencode(".jpg", resized, [int(cv2.IMWRITE_JPEG_QUALITY), 75])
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
        if not self.enabled:
            return

        current = self._active_events.get(event_type)
        now = _utc_now()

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
                "confidence": round(float(confidence), 3),
                "started_at": _utc_iso(now),
                "started_at_ms": _utc_ms(now),
                "ended_at": None,
                "ended_at_ms": None,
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

        elif not active and current is not None:
            event_id = current["id"]
            updates = {
                "status": "RESOLVED",
                "ended_at": _utc_iso(now),
                "ended_at_ms": _utc_ms(now),
            }
            self._enqueue("update", f"events/{event_id}", updates)
            self._active_events.pop(event_type, None)

    def record_evidence(self, event_type: str):
        et = event_type.upper()
        self._evidence_counts[et] = self._evidence_counts.get(et, 0) + 1
        if not self.enabled:
            return
        self._enqueue(
            "update",
            f"vision_status/plant_{self.plant_id}",
            {
                "evidence_counts": dict(self._evidence_counts),
                "total_evidence_images": sum(self._evidence_counts.values()),
                "last_updated": _utc_iso(),
            },
        )

    def stop(self):
        if not self.enabled:
            return
        # Mark any ongoing events resolved cleanly on shutdown
        for et in list(self._active_events.keys()):
            self.update_event(et, False)

        standby_payload = {
            "monitor_connected": False,
            "camera_connected": False,
            "alarm_active": False,
            "fps": 0.0,
            "detection_count": 0,
            "fire": {
                "active": False,
                "confidence": 0.0,
                "status_text": "FIRE: NORMAL",
            },
            "ppe": {
                "violation_active": False,
                "violations": [],
                "status_text": "PPE: NO VIOLATION CLASS DETECTED",
            },
            "fall": {
                "active": False,
                "confidence": 0.0,
                "status_text": "FALL: NORMAL",
            },
            "proximity": {
                "active": False,
                "gap_threshold": 0.08,
                "status_text": "PROXIMITY: NO VISUAL RISK",
            },
            "last_updated": _utc_iso(),
        }
        self._enqueue("update", f"vision_status/plant_{self.plant_id}", standby_payload)

        self._running.clear()
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=5)

        # Guarantee final standby state reaches RTDB if queue didn't flush in time
        if self._root_ref is not None and not self._queue.empty():
            try:
                self._root_ref.child(f"vision_status/plant_{self.plant_id}").update(standby_payload)
            except Exception:
                pass
