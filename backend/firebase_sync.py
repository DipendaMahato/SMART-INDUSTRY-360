"""
firebase_sync.py
Synchronizes the authoritative SQLite state to Firebase Realtime Database so
Firebase RTDB matches the security rules schema across all nodes:
  - Public read: vision_status, plants, zones, ai_models, evacuation_plans, gateway_health, events
  - Authenticated read: event_images, audit_logs, system_settings, incidents
  - Admin-only read/write: vision_events, live_telemetry, devices, notifications, workers
"""

import json
import datetime
import logging
from sqlalchemy.orm import Session
from backend.firebase_admin import is_firebase_enabled, writeData, deleteData, readData
from backend.models import (
    Plant,
    Zone,
    Device,
    Telemetry,
    Incident,
    Notification,
    Worker,
    Equipment,
    WorkOrder,
    AIModelMetadata,
    VisionAlertEvent,
    EvacuationPlan,
    GatewayHealth,
    AuditLog,
    SystemSetting,
)
from backend.routers.vision_routes import build_vision_status_payload

logger = logging.getLogger("smart_industry.firebase_sync")


def _to_epoch_ms(dt: datetime.datetime | None) -> int:
    if dt is None:
        return 0
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=datetime.timezone.utc)
    return int(dt.timestamp() * 1000)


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
        "started_at_ms": _to_epoch_ms(ev.created_at),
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
        "started_at_ms": _to_epoch_ms(inc.created_at),
    }


def sync_incident_nodes(inc: Incident) -> None:
    """Write incident to both `incidents` (auth read) and `events` (public dashboard read)."""
    if not is_firebase_enabled():
        return
    writeData(f"incidents/{inc.incident_number}", {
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
    })
    writeData(f"events/inc_{inc.incident_number}", build_public_event_from_incident(inc))


def sync_audit_log_node(audit: AuditLog) -> None:
    """Sync audit log entry to `audit_logs/{id}` matching indexed fields."""
    if not is_firebase_enabled() or audit.id is None:
        return
    writeData(f"audit_logs/{audit.id}", {
        "id": audit.id,
        "user_id": audit.user_id,
        "username": audit.username,
        "action": audit.action,
        "entity_type": audit.entity_type,
        "entity_id": audit.entity_id,
        "details": audit.details,
        "ip_address": audit.ip_address,
        "timestamp": audit.timestamp,
    })


def sync_database_to_firebase(db: Session, plant_id: int = 1) -> dict:
    """Push current database collections cleanly into Firebase Realtime Database."""
    if not is_firebase_enabled():
        return {"synced": False, "reason": "Firebase Admin SDK is not enabled"}

    # 1. Public Dashboard Metadata: plants, zones, ai_models, evacuation_plans, gateway_health
    plants = {
        str(p.id): {
            "id": p.id,
            "name": p.name,
            "code": p.code,
            "location": p.location,
            "timezone": p.timezone,
            "latitude": p.latitude,
            "longitude": p.longitude,
            "is_active": p.is_active,
            "created_at": p.created_at,
        }
        for p in db.query(Plant).all()
    }
    writeData("plants", plants)

    zones = {
        str(z.id): {
            "id": z.id,
            "plant_id": z.plant_id,
            "name": z.name,
            "code": z.code,
            "floor_level": z.floor_level,
            "zone_type": z.zone_type,
            "max_occupancy": z.max_occupancy,
            "current_occupancy": z.current_occupancy,
            "hazard_status": z.hazard_status,
            "is_evacuation_route": z.is_evacuation_route,
            "created_at": z.created_at,
        }
        for z in db.query(Zone).all()
    }
    writeData("zones", zones)

    ai_models = {
        str(m.id): {
            "id": m.id,
            "model_name": m.model_name,
            "model_type": m.model_type,
            "version": m.version,
            "status": m.status,
            "precision": m.precision,
            "recall": m.recall,
            "f1_score": m.f1_score,
            "latency_ms": m.latency_ms,
        }
        for m in db.query(AIModelMetadata).all()
    }
    # Preserve extra runtime fields from FirebaseReporter if ai_models already exists
    existing_ai_models = readData("ai_models")
    if isinstance(existing_ai_models, dict):
        for k, v in existing_ai_models.items():
            if k in ai_models and isinstance(v, dict):
                merged_model = dict(v)
                merged_model.update(ai_models[k])
                ai_models[k] = merged_model
            elif k not in ai_models and isinstance(v, dict):
                ai_models[k] = v
    elif isinstance(existing_ai_models, list):
        for idx, v in enumerate(existing_ai_models):
            if isinstance(v, dict) and str(idx) in ai_models:
                merged_model = dict(v)
                merged_model.update(ai_models[str(idx)])
                ai_models[str(idx)] = merged_model
    writeData("ai_models", ai_models)

    evacuation_plans = {
        str(p.id): {
            "id": p.id,
            "plant_id": p.plant_id,
            "zone_id": p.zone_id,
            "primary_route_name": p.primary_route_name,
            "secondary_route_name": p.secondary_route_name,
            "assembly_point_name": p.assembly_point_name,
            "exit_door_id": p.exit_door_id,
            "is_blocked": p.is_blocked,
        }
        for p in db.query(EvacuationPlan).all()
    }
    writeData("evacuation_plans", evacuation_plans)

    gateways = {
        g.gateway_id: {
            "gateway_id": g.gateway_id,
            "plant_id": g.plant_id,
            "name": g.name,
            "ip_address": g.ip_address,
            "status": g.status,
            "broker_connected": g.broker_connected,
            "ping_latency_ms": g.ping_latency_ms,
            "packet_loss_percent": g.packet_loss_percent,
            "buffered_events_count": g.buffered_events_count,
            "last_heartbeat_at": g.last_heartbeat_at,
        }
        for g in db.query(GatewayHealth).all()
    }
    writeData("gateway_health", gateways)

    # 2. Vision Status & Events + Event Images (preserve live FirebaseReporter stream)
    vision_status = build_vision_status_payload(db, plant_id)
    writeData(f"vision_status/plant_{plant_id}", vision_status)

    vision_rows = db.query(VisionAlertEvent).all()
    vision_events = {str(ev.id): build_vision_event_record(ev) for ev in vision_rows}
    writeData("vision_events", vision_events)

    event_images = {}
    existing_event_images = readData("event_images")
    if isinstance(existing_event_images, dict):
        for k, v in existing_event_images.items():
            if not str(k).startswith("vis_") and isinstance(v, dict):
                event_images[k] = v
    for ev in vision_rows:
        if ev.image_filename:
            event_images[f"vis_{ev.id}"] = {
                "event_id": f"vis_{ev.id}",
                "plant_id": ev.plant_id,
                "type": ev.event_type,
                "image_filename": ev.image_filename,
                "image_folder": ev.image_folder,
                "image_url": ev.image_url,
                "captured_at": ev.created_at,
            }
    writeData("event_images", event_images)

    # 3. Incidents & Combined Public `events` Feed (indexed by started_at_ms, started_at, type, status, plant_id)
    incident_rows = db.query(Incident).all()
    incidents = {
        inc.incident_number: {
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
        for inc in incident_rows
    }
    writeData("incidents", incidents)

    events = {}
    existing_events = readData("events")
    if isinstance(existing_events, dict):
        for k, v in existing_events.items():
            if not str(k).startswith("vis_") and not str(k).startswith("inc_") and isinstance(v, dict):
                events[k] = v
    for ev in vision_rows:
        events[f"vis_{ev.id}"] = build_public_event_from_vision(ev)
    for inc in incident_rows:
        events[f"inc_{inc.incident_number}"] = build_public_event_from_incident(inc)
    writeData("events", events)

    # 4. Audit Logs & System Settings (auth != null read rule)
    audit_rows = db.query(AuditLog).order_by(AuditLog.timestamp.desc()).limit(200).all()
    audit_logs = {
        str(a.id): {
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
        for a in audit_rows
    }
    writeData("audit_logs", audit_logs)

    system_settings = {
        s.key: {
            "key": s.key,
            "value": s.value,
            "description": s.description,
            "updated_at": s.updated_at,
        }
        for s in db.query(SystemSetting).all()
    }
    writeData("system_settings", system_settings)

    # 5. Sensor Devices, Live Telemetry, Notifications, Workers (admin-only read/write rule)
    device_rows = db.query(Device).all()
    devices = {
        d.device_id: {
            "device_id": d.device_id,
            "plant_id": d.plant_id,
            "zone_id": d.zone_id,
            "name": d.name,
            "device_type": d.device_type,
            "connection_status": d.connection_status,
            "signal_strength_dbm": d.signal_strength_dbm,
            "battery_percentage": d.battery_percentage,
            "firmware_version": d.firmware_version,
            "ip_address": d.ip_address,
            "mac_address": d.mac_address,
            "last_seen_at": d.last_seen_at,
            "is_simulated": d.is_simulated,
        }
        for d in device_rows
    }
    writeData("devices", devices)

    live_telemetry = {}
    for d in device_rows:
        latest = (
            db.query(Telemetry)
            .filter(Telemetry.device_id == d.device_id)
            .order_by(Telemetry.timestamp.desc())
            .first()
        )
        if latest:
            live_telemetry[d.device_id] = {
                "device_id": latest.device_id,
                "zone_id": latest.zone_id,
                "metric_name": latest.metric_name,
                "metric_value": latest.metric_value,
                "unit": latest.unit,
                "min_threshold": latest.min_threshold,
                "max_threshold": latest.max_threshold,
                "status": latest.status,
                "quality_score": latest.quality_score,
                "is_simulated": latest.is_simulated,
                "timestamp": latest.timestamp,
            }
    writeData("live_telemetry", live_telemetry)

    notifications = {
        f"notif_{n.id}": {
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
        for n in db.query(Notification).all()
    }
    writeData("notifications", notifications)

    workers = {
        w.badge_number: {
            "id": w.id,
            "badge_number": w.badge_number,
            "department": w.department,
            "current_zone_id": w.current_zone_id,
            "is_on_site": w.is_on_site,
            "evacuated": w.evacuated,
            "heart_rate": w.heart_rate,
            "body_temp": w.body_temp,
            "last_checkin_at": w.last_checkin_at,
        }
        for w in db.query(Worker).all()
    }
    writeData("workers", workers)

    # Clear legacy unused nodes so stale collections don't remain in RTDB
    for legacy_key in ["equipment", "work_orders", "camera_events", "ai_anomalies"]:
        deleteData(legacy_key)

    summary = {
        "synced": True,
        "plants": len(plants),
        "zones": len(zones),
        "events": len(events),
        "event_images": len(event_images),
        "vision_events": len(vision_events),
        "incidents": len(incidents),
        "audit_logs": len(audit_logs),
        "ai_models": len(ai_models),
        "devices": len(devices),
    }
    logger.info(f"Synced Smart Industry 360 state to Firebase RTDB: {summary}")
    return summary
