"""
firebase_sync.py
Synchronizes the authoritative SQLite state to Firebase Realtime Database so
Firebase RTDB always reflects live, clean plant telemetry, incidents, vision
events, zones, devices, workers, and settings without stale placeholder data.
"""

import json
import logging
from sqlalchemy.orm import Session
from backend.firebase_admin import is_firebase_enabled, writeData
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
    SystemSetting,
)
from backend.routers.vision_routes import build_vision_status_payload

logger = logging.getLogger("smart_industry.firebase_sync")


def sync_database_to_firebase(db: Session, plant_id: int = 1) -> dict:
    """Push current database collections cleanly into Firebase Realtime Database."""
    if not is_firebase_enabled():
        return {"synced": False, "reason": "Firebase Admin SDK is not enabled"}

    # 1. Plants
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

    # 2. Zones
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

    # 3. Registered Devices & Latest Telemetry (keeps real sensors intact; {} if none)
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

    # 4. Incidents & Notifications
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
        for inc in db.query(Incident).all()
    }
    writeData("incidents", incidents)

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

    # 5. Workers, Gateways, Evacuation Plans, Settings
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

    # 6. 4 YOLO11 AI Models + Vision Status & Events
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
    writeData("ai_models", ai_models)

    vision_status = build_vision_status_payload(db, plant_id)
    writeData(f"vision_status/plant_{plant_id}", vision_status)

    vision_events = {
        str(ev.id): {
            "id": ev.id,
            "plant_id": ev.plant_id,
            "event_type": ev.event_type,
            "severity": ev.severity,
            "model_name": ev.model_name,
            "status_label": ev.status_label,
            "confidence": ev.confidence,
            "gap_ratio": ev.gap_ratio,
            "detections": json.loads(ev.detections_json) if ev.detections_json else [],
            "image_filename": ev.image_filename,
            "image_folder": ev.image_folder,
            "image_url": ev.image_url,
            "alarm_triggered": ev.alarm_triggered,
            "verification_status": ev.verification_status,
            "created_at": ev.created_at,
        }
        for ev in db.query(VisionAlertEvent).all()
    }
    writeData("vision_events", vision_events)

    # 7. Clear purged collections so stale fake data does not persist in Firebase RTDB
    writeData("equipment", {
        e.equipment_id: {"equipment_id": e.equipment_id, "name": e.name, "status": e.status}
        for e in db.query(Equipment).all()
    })
    writeData("work_orders", {
        w.work_order_number: {"work_order_number": w.work_order_number, "title": w.title, "status": w.status}
        for w in db.query(WorkOrder).all()
    })
    writeData("camera_events", {})
    writeData("ai_anomalies", {})

    summary = {
        "synced": True,
        "plants": len(plants),
        "zones": len(zones),
        "devices": len(devices),
        "incidents": len(incidents),
        "vision_events": len(vision_events),
        "ai_models": len(ai_models),
        "workers": len(workers),
    }
    logger.info(f"Synced Smart Industry 360 state to Firebase RTDB: {summary}")
    return summary
