import json
import datetime
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from backend.database import get_db
from backend.models import VisionAlertEvent, Incident, AuditLog, Zone, utcnow
from backend.schemas import (
    VisionStatusIngest,
    VisionEventIngest,
    VisionEventOut,
    VisionEventVerify,
)
from backend.websocket_manager import ws_manager
from backend.notifications_engine import notification_engine
from backend.firebase_admin import writeData, deleteData, readData, is_firebase_enabled

router = APIRouter(prefix="/vision", tags=["YOLO11 Vision Safety Monitoring"])

BASE_DIR = Path(__file__).resolve().parent.parent.parent
OUTPUT_DIR = BASE_DIR / "Industrial_Safety_Results"

EVENT_FOLDER_MAP = {
    "FIRE": "Fire_Alerts",
    "PPE": "PPE_Violations",
    "FALL": "Fall_Alerts",
    "PROXIMITY": "Proximity_Alerts",
    "MANUAL": "Manual_Screenshots",
}

MODEL_DEFINITIONS = [
    {
        "key": "FIRE",
        "model_number": 1,
        "name": "YOLO11 Fire Detection",
        "weights_file": "best.pt",
        "confidence_threshold": 0.30,
        "confirm_frames": 2,
        "clear_frames": 10,
        "output_folder": "Fire_Alerts",
        "normal_label": "FIRE: NORMAL",
        "alert_label": "FIRE: DETECTED",
    },
    {
        "key": "PPE",
        "model_number": 2,
        "name": "YOLO11 PPE Detection",
        "weights_file": "SmartIndustry360_PPE_Best.pt",
        "confidence_threshold": 0.35,
        "confirm_frames": 2,
        "clear_frames": 10,
        "output_folder": "PPE_Violations",
        "normal_label": "PPE: NO VIOLATION CLASS DETECTED",
        "alert_label": "PPE: VIOLATION",
    },
    {
        "key": "FALL",
        "model_number": 3,
        "name": "YOLO11 Fallen-Person Detection",
        "weights_file": "SmartIndustry360_Fall_Best.pt",
        "confidence_threshold": 0.35,
        "confirm_frames": 2,
        "clear_frames": 10,
        "output_folder": "Fall_Alerts",
        "normal_label": "FALL: NORMAL",
        "alert_label": "FALL: POSSIBLE FALL DETECTED",
    },
    {
        "key": "PROXIMITY",
        "model_number": 4,
        "name": "YOLO11 Worker-Forklift Proximity Detection",
        "weights_file": "SmartIndustry360_Proximity_Best.pt",
        "confidence_threshold": 0.35,
        "gap_ratio_threshold": 0.08,
        "confirm_frames": 2,
        "clear_frames": 10,
        "output_folder": "Proximity_Alerts",
        "normal_label": "PROXIMITY: NO VISUAL RISK",
        "alert_label": "PROXIMITY: WORKER-FORKLIFT RISK",
    },
]

# In-memory live vision monitor state updated by vision_safety_monitor.py
_live_vision_state: dict = {
    "plant_id": 1,
    "device_id": "camera_1",
    "camera_connected": False,
    "alarm_active": False,
    "fps": 0.0,
    "detection_count": 0,
    "fire_active": False,
    "fire_confidence": 0.0,
    "ppe_violation_active": False,
    "ppe_violations": [],
    "ppe_detections": [],
    "fall_active": False,
    "fall_confidence": 0.0,
    "fall_detections": [],
    "proximity_active": False,
    "closest_gap_ratio": None,
    "proximity_detections": [],
    "last_updated": None,
}

# Cooldown tracker to avoid creating duplicate Incident rows every 5 seconds
_last_incident_created_at: dict[str, datetime.datetime] = {}


def _get_folder_counts() -> dict[str, int]:
    counts: dict[str, int] = {}
    for event_type, folder_name in EVENT_FOLDER_MAP.items():
        folder_path = OUTPUT_DIR / folder_name
        if folder_path.exists():
            counts[event_type] = len(
                [p for p in folder_path.iterdir() if p.is_file() and p.suffix.lower() in {".jpg", ".jpeg", ".png"}]
            )
        else:
            counts[event_type] = 0
    return counts


def _get_model_configs_with_weights() -> list[dict]:
    configs = []
    for m in MODEL_DEFINITIONS:
        weights_path = BASE_DIR / m["weights_file"]
        configs.append({
            **m,
            "weights_present": weights_path.exists(),
        })
    return configs


def _parse_iso_dt(value: str | None) -> datetime.datetime | None:
    if not value:
        return None
    try:
        dt = datetime.datetime.fromisoformat(value)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=datetime.timezone.utc)
        return dt
    except Exception:
        return None


def build_vision_status_payload(db: Session, plant_id: int = 1) -> dict:
    last_updated = _live_vision_state.get("last_updated")
    rtdb_live = readData(f"vision_status/plant_{plant_id}") if is_firebase_enabled() else None
    rtdb_ts = rtdb_live.get("last_updated") or rtdb_live.get("last_update") if isinstance(rtdb_live, dict) else None
    rtdb_dt = _parse_iso_dt(rtdb_ts) if rtdb_ts else None

    # Prefer direct FirebaseReporter RTDB state when newer than local memory
    use_rtdb = (
        isinstance(rtdb_live, dict)
        and rtdb_dt is not None
        and (last_updated is None or rtdb_dt > last_updated)
    )

    if use_rtdb:
        age_sec = (utcnow() - rtdb_dt).total_seconds()
        monitor_connected = bool(rtdb_live.get("monitor_connected", False)) and age_sec <= 12.0
        camera_connected = bool(rtdb_live.get("camera_connected", False)) if monitor_connected else False
        alarm_active = bool(rtdb_live.get("alarm_active", False)) if monitor_connected else False
        fps = float(rtdb_live.get("fps", 0.0)) if monitor_connected else 0.0
        detection_count = int(rtdb_live.get("detection_count", 0)) if monitor_connected else 0

        fire_raw = rtdb_live.get("fire") or {}
        ppe_raw = rtdb_live.get("ppe") or {}
        fall_raw = rtdb_live.get("fall") or {}
        prox_raw = rtdb_live.get("proximity") or {}

        fire_active = bool(fire_raw.get("active", False)) if monitor_connected else False
        fire_conf = float(fire_raw.get("confidence", 0.0)) if monitor_connected else 0.0
        ppe_active = bool(ppe_raw.get("violation_active", False)) if monitor_connected else False
        ppe_violations = ppe_raw.get("violations", []) if monitor_connected else []
        fall_active = bool(fall_raw.get("active", False)) if monitor_connected else False
        fall_conf = float(fall_raw.get("confidence", 0.0)) if monitor_connected else 0.0
        proximity_active = bool(prox_raw.get("active", False)) if monitor_connected else False
        closest_gap = prox_raw.get("closest_gap_ratio") if monitor_connected else None
        effective_last_updated = rtdb_dt.isoformat()
        device_id = rtdb_live.get("device_id", "camera_1")
        rtdb_ev_counts = rtdb_live.get("evidence_counts") or {}
    else:
        monitor_connected = False
        if last_updated is not None:
            age_sec = (utcnow() - last_updated).total_seconds()
            monitor_connected = age_sec <= 12.0

        camera_connected = bool(_live_vision_state["camera_connected"]) if monitor_connected else False
        alarm_active = bool(_live_vision_state["alarm_active"]) if monitor_connected else False
        fps = float(_live_vision_state["fps"]) if monitor_connected else 0.0
        detection_count = int(_live_vision_state["detection_count"]) if monitor_connected else 0

        fire_active = bool(_live_vision_state["fire_active"]) if monitor_connected else False
        fire_conf = float(_live_vision_state["fire_confidence"]) if monitor_connected else 0.0
        ppe_active = bool(_live_vision_state["ppe_violation_active"]) if monitor_connected else False
        ppe_violations = _live_vision_state.get("ppe_violations", []) if monitor_connected else []
        fall_active = bool(_live_vision_state["fall_active"]) if monitor_connected else False
        fall_conf = float(_live_vision_state["fall_confidence"]) if monitor_connected else 0.0
        proximity_active = bool(_live_vision_state["proximity_active"]) if monitor_connected else False
        closest_gap = _live_vision_state["closest_gap_ratio"] if monitor_connected else None
        effective_last_updated = last_updated.isoformat() if last_updated else None
        device_id = _live_vision_state.get("device_id", "camera_1")
        rtdb_ev_counts = {}

    db_counts = {
        et: db.query(VisionAlertEvent).filter(
            VisionAlertEvent.plant_id == plant_id,
            VisionAlertEvent.event_type == et,
        ).count()
        for et in EVENT_FOLDER_MAP
    }
    disk_counts = _get_folder_counts()
    evidence_counts = {
        et: max(db_counts.get(et, 0), disk_counts.get(et, 0), int(rtdb_ev_counts.get(et, 0) or 0))
        for et in EVENT_FOLDER_MAP
    }

    return {
        "plant_id": plant_id,
        "device_id": device_id,
        "monitor_connected": monitor_connected,
        "camera_connected": camera_connected,
        "alarm_active": alarm_active,
        "fps": round(fps, 1),
        "detection_count": detection_count,
        "last_updated": effective_last_updated,
        "fire": {
            "active": fire_active,
            "status_text": "FIRE: DETECTED" if fire_active else "FIRE: NORMAL",
            "confidence": round(fire_conf, 4),
        },
        "ppe": {
            "violation_active": ppe_active,
            "status_text": "PPE: VIOLATION" if ppe_active else "PPE: NO VIOLATION CLASS DETECTED",
            "violations": ppe_violations,
            "detections": _live_vision_state["ppe_detections"] if (monitor_connected and not use_rtdb) else [],
        },
        "fall": {
            "active": fall_active,
            "status_text": "FALL: POSSIBLE FALL DETECTED" if fall_active else "FALL: NORMAL",
            "confidence": round(fall_conf, 4),
            "detections": _live_vision_state["fall_detections"] if (monitor_connected and not use_rtdb) else [],
        },
        "proximity": {
            "active": proximity_active,
            "status_text": "PROXIMITY: WORKER-FORKLIFT RISK" if proximity_active else "PROXIMITY: NO VISUAL RISK",
            "closest_gap_ratio": closest_gap,
            "gap_threshold": 0.08,
            "detections": _live_vision_state["proximity_detections"] if (monitor_connected and not use_rtdb) else [],
        },
        "models": _get_model_configs_with_weights(),
        "evidence_counts": evidence_counts,
        "total_evidence_images": sum(evidence_counts.values()),
    }


@router.get("/status")
def get_vision_status(plant_id: int = Query(default=1), db: Session = Depends(get_db)):
    return build_vision_status_payload(db, plant_id)


@router.post("/status")
async def update_vision_status(payload: VisionStatusIngest, db: Session = Depends(get_db)):
    _live_vision_state.update({
        "plant_id": payload.plant_id,
        "device_id": payload.device_id,
        "camera_connected": payload.camera_connected,
        "alarm_active": payload.alarm_active,
        "fps": payload.fps,
        "detection_count": payload.detection_count,
        "fire_active": payload.fire_active,
        "fire_confidence": payload.fire_confidence,
        "ppe_violation_active": payload.ppe_violation_active,
        "ppe_violations": payload.ppe_violations,
        "ppe_detections": payload.ppe_detections,
        "fall_active": payload.fall_active,
        "fall_confidence": payload.fall_confidence,
        "fall_detections": payload.fall_detections,
        "proximity_active": payload.proximity_active,
        "closest_gap_ratio": payload.closest_gap_ratio,
        "proximity_detections": payload.proximity_detections,
        "last_updated": utcnow(),
    })

    status_payload = build_vision_status_payload(db, payload.plant_id)
    writeData(f"vision_status/plant_{payload.plant_id}", status_payload)
    await ws_manager.broadcast("VISION_STATUS_UPDATED", status_payload)
    return status_payload


@router.post("/events", response_model=VisionEventOut)
async def record_vision_event(payload: VisionEventIngest, db: Session = Depends(get_db)):
    event_type = payload.event_type.upper()
    if event_type not in EVENT_FOLDER_MAP:
        raise HTTPException(status_code=400, detail=f"Unsupported vision event type: {event_type}")

    folder = payload.image_folder or EVENT_FOLDER_MAP[event_type]
    image_url = f"/api/v1/vision/evidence/{folder}/{payload.image_filename}" if payload.image_filename else None

    model_lookup = {m["key"]: m["name"] for m in MODEL_DEFINITIONS}
    default_labels = {
        "FIRE": "FIRE: DETECTED",
        "PPE": "PPE: VIOLATION",
        "FALL": "FALL: POSSIBLE FALL DETECTED",
        "PROXIMITY": "PROXIMITY: WORKER-FORKLIFT RISK",
        "MANUAL": "MANUAL EVIDENCE SCREENSHOT",
    }
    default_severities = {
        "FIRE": "CRITICAL",
        "FALL": "CRITICAL",
        "PROXIMITY": "HIGH",
        "PPE": "HIGH",
        "MANUAL": "INFO",
    }

    ev = VisionAlertEvent(
        plant_id=payload.plant_id,
        event_type=event_type,
        severity=payload.severity or default_severities.get(event_type, "HIGH"),
        model_name=model_lookup.get(event_type, "Integrated Vision Monitor"),
        status_label=payload.status_label or default_labels.get(event_type, event_type),
        confidence=payload.confidence,
        gap_ratio=payload.gap_ratio,
        detections_json=json.dumps(payload.detections) if payload.detections else None,
        image_filename=payload.image_filename,
        image_folder=folder,
        image_url=image_url,
        alarm_triggered=payload.alarm_triggered,
        verification_status="VERIFIED" if event_type == "MANUAL" else "PENDING",
        notes=payload.notes,
        created_at=utcnow(),
    )
    db.add(ev)
    db.commit()
    db.refresh(ev)

    # Optionally raise a plant safety incident for critical/high camera alerts (rate-limited per type)
    if payload.create_incident and event_type in {"FIRE", "PPE", "FALL", "PROXIMITY"}:
        now = utcnow()
        last_inc_time = _last_incident_created_at.get(event_type)
        if last_inc_time is None or (now - last_inc_time).total_seconds() >= 60:
            _last_incident_created_at[event_type] = now
            inc_category_map = {
                "FIRE": "FIRE_SMOKE",
                "PPE": "MISSING_PPE",
                "FALL": "WORKER_FALL_INJURY",
                "PROXIMITY": "RESTRICTED_ZONE_BREACH",
            }
            inc_count = db.query(Incident).count() + 1
            inc_num = f"INC-{now.strftime('%Y%m%d')}-{inc_count:04d}"
            incident = Incident(
                incident_number=inc_num,
                plant_id=payload.plant_id,
                zone_id=1,
                device_id="LAPTOP-WEBCAM-01",
                category=inc_category_map[event_type],
                severity=ev.severity,
                detection_method="CCTV_INFERENCE",
                title=f"[YOLO11] {ev.status_label}",
                description=(
                    f"Detected by {ev.model_name} (Confidence: {ev.confidence * 100:.1f}%). "
                    f"Evidence saved: {ev.image_filename or 'N/A'}."
                ),
                status="NEW",
                assigned_team="Rapid Emergency Response Team Alpha",
                created_at=now,
                is_simulated=False,
            )
            db.add(incident)
            if ev.severity == "CRITICAL":
                zone = db.query(Zone).filter(Zone.id == 1).first()
                if zone:
                    zone.hazard_status = "EVACUATE"
            db.commit()
            db.refresh(incident)
            await notification_engine.dispatch_incident_alerts(db, incident)
            await ws_manager.broadcast("INCIDENT_CREATED", {
                "id": incident.id,
                "incident_number": incident.incident_number,
                "title": incident.title,
                "severity": incident.severity,
                "status": incident.status,
                "zone_id": incident.zone_id,
            })

    writeData(f"vision_events/{ev.id}", {
        "id": ev.id,
        "plant_id": ev.plant_id,
        "event_type": ev.event_type,
        "severity": ev.severity,
        "model_name": ev.model_name,
        "status_label": ev.status_label,
        "confidence": ev.confidence,
        "gap_ratio": ev.gap_ratio,
        "detections": payload.detections,
        "image_filename": ev.image_filename,
        "image_folder": ev.image_folder,
        "image_url": ev.image_url,
        "alarm_triggered": ev.alarm_triggered,
        "verification_status": ev.verification_status,
        "created_at": ev.created_at,
    })
    writeData(f"events/vis_{ev.id}", {
        "id": f"vis_{ev.id}",
        "source": "VISION",
        "plant_id": ev.plant_id,
        "type": ev.event_type,
        "status": ev.verification_status,
        "severity": ev.severity,
        "title": ev.status_label,
        "model_name": ev.model_name,
        "confidence": ev.confidence,
        "gap_ratio": ev.gap_ratio,
        "alarm_triggered": ev.alarm_triggered,
        "started_at": ev.created_at,
        "started_at_ms": int(ev.created_at.timestamp() * 1000) if ev.created_at else 0,
    })
    if ev.image_filename:
        writeData(f"event_images/vis_{ev.id}", {
            "event_id": f"vis_{ev.id}",
            "plant_id": ev.plant_id,
            "type": ev.event_type,
            "image_filename": ev.image_filename,
            "image_folder": ev.image_folder,
            "image_url": ev.image_url,
            "captured_at": ev.created_at,
        })
    writeData(f"vision_status/plant_{payload.plant_id}", build_vision_status_payload(db, payload.plant_id))

    await ws_manager.broadcast("VISION_EVENT_RECORDED", {
        "id": ev.id,
        "event_type": ev.event_type,
        "severity": ev.severity,
        "status_label": ev.status_label,
        "confidence": ev.confidence,
        "image_url": ev.image_url,
        "created_at": str(ev.created_at),
    })

    return ev


@router.get("/events")
def list_vision_events(
    plant_id: int = Query(default=1),
    event_type: str = Query(default=None),
    limit: int = Query(default=100),
    db: Session = Depends(get_db),
):
    q = db.query(VisionAlertEvent).filter(VisionAlertEvent.plant_id == plant_id)
    if event_type and event_type.upper() != "ALL":
        q = q.filter(VisionAlertEvent.event_type == event_type.upper())
    db_events = q.order_by(VisionAlertEvent.created_at.desc()).limit(limit).all()

    known_filenames = {e.image_filename for e in db_events if e.image_filename}
    serialized = [
        {
            "id": e.id,
            "plant_id": e.plant_id,
            "event_type": e.event_type,
            "severity": e.severity,
            "model_name": e.model_name,
            "status_label": e.status_label,
            "confidence": e.confidence,
            "gap_ratio": e.gap_ratio,
            "detections": json.loads(e.detections_json) if e.detections_json else [],
            "image_filename": e.image_filename,
            "image_folder": e.image_folder,
            "image_url": e.image_url,
            "alarm_triggered": e.alarm_triggered,
            "verification_status": e.verification_status,
            "notes": e.notes,
            "created_at": e.created_at.isoformat() if e.created_at else None,
            "source": "DATABASE",
        }
        for e in db_events
    ]

    # Also discover any evidence .jpg images saved directly by vision_safety_monitor.py on disk
    model_lookup = {m["key"]: m["name"] for m in MODEL_DEFINITIONS}
    for et, folder_name in EVENT_FOLDER_MAP.items():
        if event_type and event_type.upper() != "ALL" and event_type.upper() != et:
            continue
        folder_path = OUTPUT_DIR / folder_name
        if not folder_path.exists():
            continue
        for img_path in sorted(folder_path.iterdir(), key=lambda p: p.stat().st_mtime, reverse=True):
            if not img_path.is_file() or img_path.suffix.lower() not in {".jpg", ".jpeg", ".png"}:
                continue
            if img_path.name in known_filenames:
                continue
            mtime = datetime.datetime.fromtimestamp(img_path.stat().st_mtime, tz=datetime.timezone.utc)
            serialized.append({
                "id": -abs(hash(img_path.name)) % 1000000,
                "plant_id": plant_id,
                "event_type": et,
                "severity": "CRITICAL" if et in {"FIRE", "FALL"} else ("INFO" if et == "MANUAL" else "HIGH"),
                "model_name": model_lookup.get(et, "Manual Screenshot"),
                "status_label": f"{et} Evidence Snapshot",
                "confidence": 0.0,
                "gap_ratio": None,
                "detections": [],
                "image_filename": img_path.name,
                "image_folder": folder_name,
                "image_url": f"/api/v1/vision/evidence/{folder_name}/{img_path.name}",
                "alarm_triggered": et != "MANUAL",
                "verification_status": "VERIFIED" if et == "MANUAL" else "PENDING",
                "notes": "Discovered in Industrial_Safety_Results directory",
                "created_at": mtime.isoformat(),
                "source": "FILESYSTEM",
            })

    serialized.sort(key=lambda item: item["created_at"] or "", reverse=True)
    return serialized[:limit]


@router.get("/evidence/{folder}/{filename}")
def get_evidence_image(folder: str, filename: str):
    if folder not in EVENT_FOLDER_MAP.values():
        raise HTTPException(status_code=400, detail="Invalid evidence folder")
    if "/" in filename or "\\" in filename or ".." in filename:
        raise HTTPException(status_code=400, detail="Invalid filename")

    file_path = (OUTPUT_DIR / folder / filename).resolve()
    expected_root = (OUTPUT_DIR / folder).resolve()
    if not str(file_path).startswith(str(expected_root)) or not file_path.is_file():
        raise HTTPException(status_code=404, detail="Evidence image not found")

    return FileResponse(str(file_path))


@router.post("/events/{event_id}/verify", response_model=VisionEventOut)
async def verify_vision_event(
    event_id: int,
    payload: VisionEventVerify,
    db: Session = Depends(get_db),
):
    ev = db.query(VisionAlertEvent).filter(VisionAlertEvent.id == event_id).first()
    if not ev:
        raise HTTPException(status_code=404, detail="Vision event not found")

    ev.verification_status = payload.status
    if payload.notes:
        ev.notes = payload.notes

    audit = AuditLog(
        user_id=None,
        username="VISION_OPERATOR",
        action="VERIFY_VISION_EVENT",
        entity_type="VISION_EVENT",
        entity_id=str(ev.id),
        details=f"Verified vision event #{ev.id} ({ev.event_type}) as {payload.status}",
    )
    db.add(audit)
    db.commit()
    db.refresh(ev)

    writeData(f"vision_events/{ev.id}/verification_status", ev.verification_status)
    writeData(f"events/vis_{ev.id}/status", ev.verification_status)
    if ev.notes:
        writeData(f"vision_events/{ev.id}/notes", ev.notes)

    await ws_manager.broadcast("VISION_EVENT_VERIFIED", {
        "id": ev.id,
        "verification_status": ev.verification_status,
    })
    return ev


@router.delete("/events/clear-all")
def clear_all_vision_events(plant_id: int = Query(default=1), db: Session = Depends(get_db)):
    ids = [row.id for row in db.query(VisionAlertEvent).filter(VisionAlertEvent.plant_id == plant_id).all()]
    deleted = db.query(VisionAlertEvent).filter(VisionAlertEvent.plant_id == plant_id).delete(synchronize_session=False)
    db.commit()
    writeData("vision_events", {})
    for eid in ids:
        deleteData(f"events/vis_{eid}")
        deleteData(f"event_images/vis_{eid}")
    return {"message": f"Cleared {deleted} vision event records"}


@router.delete("/events/{event_id}")
def delete_vision_event(event_id: int, db: Session = Depends(get_db)):
    ev = db.query(VisionAlertEvent).filter(VisionAlertEvent.id == event_id).first()
    if not ev:
        raise HTTPException(status_code=404, detail="Vision event not found")
    db.delete(ev)
    db.commit()
    deleteData(f"vision_events/{event_id}")
    deleteData(f"events/vis_{event_id}")
    deleteData(f"event_images/vis_{event_id}")
    return {"message": f"Vision event #{event_id} deleted"}
