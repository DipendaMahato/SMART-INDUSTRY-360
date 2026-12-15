"""
firebase_sync.py
Synchronizes the authoritative SQLite state to Firebase Realtime Database so the
dashboard sees the same data. Node access (see database/firebase_rules.json):
  - Public read: vision_status, plants, zones, ai_models, evacuation_plans, gateway_health, events
  - Authenticated read: event_images, audit_logs, system_settings, incidents
  - Admin-only: vision_events, live_telemetry, devices, notifications, workers

Safety rules of this module (the old version violated them):
  * Nodes that the YOLO monitor writes to LIVE (vision_status/plant_N, events/<fire_...>,
    event_images/<fire_...>) are never replaced wholesale - only merged / partially updated,
    so a backend (re)sync can no longer wipe live camera data or evidence counters.
  * Blocking function: call it with asyncio.to_thread() from async code.
"""

from __future__ import annotations

import json
import datetime
import logging
from typing import Any, Callable

from sqlalchemy.orm import Session

from backend.firebase_admin import (
    is_firebase_enabled,
    writeData,
    updateData,
    deleteData,
    readData,
    multiUpdate,
    readShallowKeys,
    safe_key,
    to_epoch_ms,
)
from backend.models import (
    Plant,
    Zone,
    Device,
    Telemetry,
    Incident,
    Notification,
    Worker,
    AIModelMetadata,
    VisionAlertEvent,
    EvacuationPlan,
    GatewayHealth,
    AuditLog,
    SystemSetting,
)
from backend.routers.vision_routes import build_vision_status_payload

logger = logging.getLogger("smart_industry.firebase_sync")

_to_epoch_ms = to_epoch_ms  # backwards-compatible alias

EVIDENCE_KEYS = ("FIRE", "PPE", "FALL", "PROXIMITY", "MANUAL")
MONITOR_FRESH_SECONDS = 60


# ─── Record builders (datetimes are converted to UTC "Z" strings on write) ──

def build_vision_event_record(ev: VisionAlertEvent, detections: list | None = None) -> dict:
    parsed_dets = detections if detections is not None else (
        json.loads(ev.detections_json) if ev.detections_json else []
    )
    return {
        "id": ev.id,
        "plant_id": ev.plant_id,
        "event_type": ev.event_type,
        "severity": ev.severity,
        "model_name": ev.model_name,
        "status_label": ev.status_label,
        "confidence": ev.confidence,
        "gap_ratio": ev.gap_ratio,
        "detections": parsed_dets,
        "image_filename": ev.image_filename,
        "image_folder": ev.image_folder,
        "image_url": ev.image_url,
        "alarm_triggered": ev.alarm_triggered,
        "verification_status": ev.verification_status,
        "notes": ev.notes,
        "created_at": ev.created_at,
    }


def build_public_event_from_vision(ev: VisionAlertEvent) -> dict:
    return {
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
        "started_at_ms": to_epoch_ms(ev.created_at),
    }


def build_public_event_from_incident(inc: Incident) -> dict:
    return {
        "id": f"inc_{inc.incident_number}",
        "source": "INCIDENT",
        "incident_number": inc.incident_number,
        "plant_id": inc.plant_id,
        "zone_id": inc.zone_id,
        "type": inc.category,
        "status": inc.status,
        "severity": inc.severity,
        "title": inc.title,
        "started_at": inc.created_at,
        "started_at_ms": to_epoch_ms(inc.created_at),
    }


def incident_record(inc: Incident) -> dict:
    return {
        "id": inc.id,
        "incident_number": inc.incident_number,
        "plant_id": inc.plant_id,
        "zone_id": inc.zone_id,
        "device_id": inc.device_id,
        "category": inc.category,
        "severity": inc.severity,
        "detection_method": inc.detection_method,
        "title": inc.title,
        "description": inc.description,
        "status": inc.status,
        "assigned_team": inc.assigned_team,
        "created_at": inc.created_at,
        "acknowledged_at": inc.acknowledged_at,
        "resolved_at": inc.resolved_at,
        "resolution_notes": inc.resolution_notes,
        "is_simulated": inc.is_simulated,
    }


def audit_log_record(a: AuditLog) -> dict:
    return {
        "id": a.id,
        "user_id": a.user_id,
        "username": a.username,
        "action": a.action,
        "entity_type": a.entity_type,
        "entity_id": a.entity_id,
        "details": a.details,
        "ip_address": a.ip_address,
        "timestamp": a.timestamp,
    }


def notification_record(n: Notification) -> dict:
    return {
        "id": n.id,
        "incident_id": n.incident_id,
        "alert_level": n.alert_level,
        "channel": n.channel,
        "recipient_group": n.recipient_group,
        "title": n.title,
        "message": n.message,
        "delivery_status": n.delivery_status,
        "escalation_level": n.escalation_level,
        "created_at": n.created_at,
        "acknowledged_at": n.acknowledged_at,
    }


# ─── Path-update builders (build on the event-loop thread, send in a worker thread) ──

def incident_firebase_updates(inc: Incident) -> dict[str, Any]:
    key = safe_key(inc.incident_number)
    return {
        f"incidents/{key}": incident_record(inc),
        f"events/inc_{key}": build_public_event_from_incident(inc),
    }


def audit_firebase_updates(audit: AuditLog) -> dict[str, Any]:
    if audit.id is None:
        return {}
    return {f"audit_logs/{audit.id}": audit_log_record(audit)}


def notification_firebase_updates(notif: Notification) -> dict[str, Any]:
    return {f"notifications/notif_{notif.id}": notification_record(notif)}


# ─── Single-record syncs (kept for existing routers) ────────────────────────

def sync_incident_nodes(inc: Incident) -> None:
    """Write incident to `incidents` (auth read) and `events` (public dashboard read)."""
    if not is_firebase_enabled():
        return
    multiUpdate(incident_firebase_updates(inc))


def sync_audit_log_node(audit: AuditLog) -> None:
    if not is_firebase_enabled():
        return
    updates = audit_firebase_updates(audit)
    if updates:
        multiUpdate(updates)


def sync_notification_node(notif: Notification) -> None:
    if not is_firebase_enabled():
        return
    multiUpdate(notification_firebase_updates(notif))


# ─── vision_status merge (protects the live YOLO monitor data) ──────────────

def _parse_iso(value: Any) -> datetime.datetime | None:
    if not isinstance(value, str):
        return None
    try:
        parsed = datetime.datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=datetime.timezone.utc)
    return parsed


def _monitor_is_live(existing: dict) -> bool:
    if not existing.get("monitor_connected"):
        return False
    stamp = _parse_iso(existing.get("last_updated") or existing.get("last_update"))
    if stamp is None:
        return False
    age = (datetime.datetime.now(datetime.timezone.utc) - stamp).total_seconds()
    return age <= MONITOR_FRESH_SECONDS


def _count(value: Any) -> int:
    try:
        return int(value or 0)
    except (TypeError, ValueError):
        return 0


def merge_vision_status(existing: Any, built: Any) -> dict:
    """Combine what Firebase already holds (written live by the YOLO monitor) with the
    payload built from the SQL database."""
    existing = existing if isinstance(existing, dict) else {}
    built = built if isinstance(built, dict) else {}

    merged = dict(built)

    if _monitor_is_live(existing):
        merged.update(existing)        # a running monitor is the source of truth

    # The monitor reports the REAL weights location; the backend cannot see it.
    if existing.get("models"):
        merged["models"] = existing["models"]

    # Evidence counters must never go backwards
    built_counts = built.get("evidence_counts") if isinstance(built.get("evidence_counts"), dict) else {}
    old_counts = existing.get("evidence_counts") if isinstance(existing.get("evidence_counts"), dict) else {}
    counts = {
        key: max(_count(built_counts.get(key)), _count(old_counts.get(key)))
        for key in set(EVIDENCE_KEYS) | set(built_counts) | set(old_counts)
    }
    merged["evidence_counts"] = counts
    merged["total_evidence_images"] = sum(counts.values())
    return merged


# ─── Partial-node sync helper ───────────────────────────────────────────────

def _sync_prefixed_children(
    node: str,
    prefixes: tuple[str, ...],
    new_children: dict[str, Any],
    failed: list[str],
) -> None:
    """Make children of `node` whose key starts with one of `prefixes` equal to
    `new_children`, WITHOUT touching any other child (e.g. live YOLO events)."""
    updates: dict[str, Any] = {f"{node}/{safe_key(k)}": v for k, v in new_children.items()}

    existing_keys = readShallowKeys(node)
    if existing_keys:
        wanted = {safe_key(k) for k in new_children}
        for key in existing_keys:
            if key.startswith(prefixes) and key not in wanted:
                updates[f"{node}/{key}"] = None      # stale row -> delete

    if updates and not multiUpdate(updates):
        failed.append(node)


# ─── Full synchronisation ───────────────────────────────────────────────────

def sync_database_to_firebase(db: Session, plant_id: int = 1) -> dict:
    """Push the SQL state into Firebase RTDB. Blocking - run it in a worker thread."""
    if not is_firebase_enabled():
        return {"synced": False, "reason": "Firebase Admin SDK is not enabled"}

    failed: list[str] = []
    summary: dict[str, Any] = {}

    def put(path: str, value: Any) -> bool:
        ok = writeData(path, value)
        if not ok:
            failed.append(path)
        return ok

    # Quick connectivity check: if the very first write fails, stop instead of
    # grinding through 20 more failing writes.
    plants = {
        str(p.id): {
            "id": p.id, "name": p.name, "code": p.code, "location": p.location,
            "timezone": p.timezone, "latitude": p.latitude, "longitude": p.longitude,
            "is_active": p.is_active, "created_at": p.created_at,
        }
        for p in db.query(Plant).all()
    }
    if not put("plants", plants):
        return {"synced": False, "reason": "first write failed - check Firebase URL/credentials/network",
                "failed_nodes": failed}
    summary["plants"] = len(plants)

    def step_metadata():
        zones = {
            str(z.id): {
                "id": z.id, "plant_id": z.plant_id, "name": z.name, "code": z.code,
                "floor_level": z.floor_level, "zone_type": z.zone_type,
                "max_occupancy": z.max_occupancy, "current_occupancy": z.current_occupancy,
                "hazard_status": z.hazard_status, "is_evacuation_route": z.is_evacuation_route,
                "created_at": z.created_at,
            }
            for z in db.query(Zone).all()
        }
        put("zones", zones)

        ai_models = {
            str(m.id): {
                "id": m.id, "model_name": m.model_name, "model_type": m.model_type,
                "version": m.version, "status": m.status, "precision": m.precision,
                "recall": m.recall, "f1_score": m.f1_score, "latency_ms": m.latency_ms,
            }
            for m in db.query(AIModelMetadata).all()
        }
        # keep runtime fields written by the YOLO monitor (weights_present, weights_file ...)
        existing = readData("ai_models")
        if isinstance(existing, list):
            existing = {str(i): v for i, v in enumerate(existing) if isinstance(v, dict)}
        if isinstance(existing, dict):
            for k, v in existing.items():
                if not isinstance(v, dict):
                    continue
                if k in ai_models:
                    merged = dict(v)
                    merged.update(ai_models[k])
                    ai_models[k] = merged
                else:
                    ai_models[k] = v
        put("ai_models", ai_models)

        put("evacuation_plans", {
            str(p.id): {
                "id": p.id, "plant_id": p.plant_id, "zone_id": p.zone_id,
                "primary_route_name": p.primary_route_name,
                "secondary_route_name": p.secondary_route_name,
                "assembly_point_name": p.assembly_point_name,
                "exit_door_id": p.exit_door_id, "is_blocked": p.is_blocked,
            }
            for p in db.query(EvacuationPlan).all()
        })

        put("gateway_health", {
            safe_key(g.gateway_id): {
                "gateway_id": g.gateway_id, "plant_id": g.plant_id, "name": g.name,
                "ip_address": g.ip_address, "status": g.status,
                "broker_connected": g.broker_connected, "ping_latency_ms": g.ping_latency_ms,
                "packet_loss_percent": g.packet_loss_percent,
                "buffered_events_count": g.buffered_events_count,
                "last_heartbeat_at": g.last_heartbeat_at,
            }
            for g in db.query(GatewayHealth).all()
        })
        return {"zones": len(zones), "ai_models": len(ai_models)}

    def step_vision():
        status_path = f"vision_status/plant_{plant_id}"
        merged = merge_vision_status(readData(status_path), build_vision_status_payload(db, plant_id))
        if not updateData(status_path, merged):       # merge, never replace
            failed.append(status_path)

        vision_rows = db.query(VisionAlertEvent).all()
        vision_events = {str(ev.id): build_vision_event_record(ev) for ev in vision_rows}
        put("vision_events", vision_events)

        # snapshots made by the SQL side are vis_<id>; the YOLO monitor's are fire_/ppe_/...
        _sync_prefixed_children("event_images", ("vis_",), {
            f"vis_{ev.id}": {
                "event_id": f"vis_{ev.id}", "plant_id": ev.plant_id, "type": ev.event_type,
                "image_filename": ev.image_filename, "image_folder": ev.image_folder,
                "image_url": ev.image_url, "captured_at": ev.created_at,
            }
            for ev in vision_rows if ev.image_filename
        }, failed)
        return {"vision_events": len(vision_events), "_vision_rows": vision_rows}

    def step_incidents_and_events(vision_rows):
        incident_rows = db.query(Incident).all()
        incidents = {safe_key(i.incident_number): incident_record(i) for i in incident_rows}
        put("incidents", incidents)

        public_events: dict[str, Any] = {}
        for ev in vision_rows:
            public_events[f"vis_{ev.id}"] = build_public_event_from_vision(ev)
        for inc in incident_rows:
            public_events[f"inc_{safe_key(inc.incident_number)}"] = build_public_event_from_incident(inc)

        # only vis_/inc_ rows are touched; live YOLO events stay exactly as they are
        _sync_prefixed_children("events", ("vis_", "inc_"), public_events, failed)
        return {"incidents": len(incidents), "events": len(public_events)}

    def step_audit_settings():
        audit_rows = db.query(AuditLog).order_by(AuditLog.timestamp.desc()).limit(200).all()
        audit_logs = {str(a.id): audit_log_record(a) for a in audit_rows}
        put("audit_logs", audit_logs)

        put("system_settings", {
            safe_key(s.key): {
                "key": s.key, "value": s.value, "description": s.description,
                "updated_at": s.updated_at,
            }
            for s in db.query(SystemSetting).all()
        })
        return {"audit_logs": len(audit_logs)}

    def step_operational():
        device_rows = db.query(Device).all()
        devices = {
            safe_key(d.device_id): {
                "device_id": d.device_id, "plant_id": d.plant_id, "zone_id": d.zone_id,
                "name": d.name, "device_type": d.device_type,
                "connection_status": d.connection_status,
                "signal_strength_dbm": d.signal_strength_dbm,
                "battery_percentage": d.battery_percentage,
                "firmware_version": d.firmware_version, "ip_address": d.ip_address,
                "mac_address": d.mac_address, "last_seen_at": d.last_seen_at,
                "is_simulated": d.is_simulated,
            }
            for d in device_rows
        }
        put("devices", devices)

        live_telemetry = {}
        for d in device_rows:
            latest = (
                db.query(Telemetry)
                .filter(Telemetry.device_id == d.device_id)
                .order_by(Telemetry.timestamp.desc())
                .first()
            )
            if latest:
                live_telemetry[safe_key(d.device_id)] = {
                    "device_id": latest.device_id, "plant_id": d.plant_id,
                    "zone_id": latest.zone_id, "metric_name": latest.metric_name,
                    "metric_value": latest.metric_value, "unit": latest.unit,
                    "min_threshold": latest.min_threshold, "max_threshold": latest.max_threshold,
                    "status": latest.status, "quality_score": latest.quality_score,
                    "is_simulated": latest.is_simulated, "timestamp": latest.timestamp,
                }
        put("live_telemetry", live_telemetry)

        put("notifications", {f"notif_{n.id}": notification_record(n) for n in db.query(Notification).all()})

        put("workers", {
            safe_key(w.badge_number): {
                "id": w.id, "badge_number": w.badge_number, "department": w.department,
                "current_zone_id": w.current_zone_id, "is_on_site": w.is_on_site,
                "evacuated": w.evacuated, "heart_rate": w.heart_rate, "body_temp": w.body_temp,
                "last_checkin_at": w.last_checkin_at,
            }
            for w in db.query(Worker).all()
        })

        for legacy_key in ("equipment", "work_orders", "camera_events", "ai_anomalies"):
            deleteData(legacy_key)
        return {"devices": len(devices)}

    # Each section is isolated: one failing section no longer aborts the whole sync.
    def run(name: str, fn: Callable, *args) -> Any:
        try:
            return fn(*args)
        except Exception:
            logger.exception(f"Firebase sync section '{name}' failed")
            failed.append(name)
            return None

    summary.update(run("metadata", step_metadata) or {})
    vision_part = run("vision", step_vision) or {}
    vision_rows = vision_part.pop("_vision_rows", [])
    summary.update(vision_part)
    summary.update(run("incidents_events", step_incidents_and_events, vision_rows) or {})
    summary.update(run("audit_settings", step_audit_settings) or {})
    summary.update(run("operational", step_operational) or {})

    summary["synced"] = not failed
    if failed:
        summary["failed_nodes"] = failed
        logger.warning(f"Firebase sync finished with failures: {failed}")
    else:
        logger.info(f"Synced Smart Industry 360 state to Firebase RTDB: {summary}")
    return summary
