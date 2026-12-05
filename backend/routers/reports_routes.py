import io
import csv
from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session
from backend.models import Incident, Notification, Device, AuditLog, VisionAlertEvent, utcnow
from backend.database import get_db
from backend.routers.vision_routes import build_vision_status_payload

router = APIRouter(prefix="/reports", tags=["Reports and Analytics"])

@router.get("/metrics")
def get_report_metrics(plant_id: int = Query(default=1), db: Session = Depends(get_db)):
    incidents = db.query(Incident).filter(Incident.plant_id == plant_id).all()
    
    total = len(incidents)
    by_severity = {"LOW": 0, "MEDIUM": 0, "HIGH": 0, "CRITICAL": 0}
    by_category = {}
    by_status = {}
    
    ack_times_sec = []
    res_times_sec = []

    for inc in incidents:
        by_severity[inc.severity] = by_severity.get(inc.severity, 0) + 1
        by_category[inc.category] = by_category.get(inc.category, 0) + 1
        by_status[inc.status] = by_status.get(inc.status, 0) + 1

        if inc.acknowledged_at and inc.created_at:
            delta = (inc.acknowledged_at - inc.created_at).total_seconds()
            if delta >= 0:
                ack_times_sec.append(delta)

        if inc.resolved_at and inc.created_at:
            delta = (inc.resolved_at - inc.created_at).total_seconds()
            if delta >= 0:
                res_times_sec.append(delta)

    avg_mtta = round(sum(ack_times_sec) / len(ack_times_sec), 1) if ack_times_sec else None
    avg_mttr = round(sum(res_times_sec) / len(res_times_sec) / 60.0, 1) if res_times_sec else None

    # Devices uptime (None when no physical IoT devices are registered)
    devices = db.query(Device).filter(Device.plant_id == plant_id).all()
    online_count = sum(1 for d in devices if d.connection_status in ["ONLINE", "NORMAL"])
    offline_count = sum(1 for d in devices if d.connection_status == "OFFLINE")
    uptime_rate = round((online_count / len(devices)) * 100, 1) if devices else None

    vision_status = build_vision_status_payload(db, plant_id)
    vision_events = db.query(VisionAlertEvent).filter(VisionAlertEvent.plant_id == plant_id).all()
    vision_events_count = len(vision_events)

    # Real false-alarm rate computed from evaluated incidents and vision alerts
    false_incidents = sum(1 for inc in incidents if inc.status == "FALSE_ALARM")
    false_vision = sum(1 for ev in vision_events if ev.verification_status == "FALSE_POSITIVE")
    total_evaluated = total + vision_events_count
    false_alarm_rate = (
        round(((false_incidents + false_vision) / total_evaluated) * 100, 1)
        if total_evaluated > 0
        else None
    )

    # Real compliance score computed only when live devices, vision monitoring, or incidents exist
    has_live_or_historical_data = (
        len(devices) > 0
        or total > 0
        or vision_status["monitor_connected"]
        or vision_events_count > 0
        or vision_status["total_evidence_images"] > 0
    )
    if has_live_or_historical_data:
        open_critical = sum(
            1 for inc in incidents
            if inc.severity == "CRITICAL" and inc.status in ("NEW", "ACKNOWLEDGED", "RESPONDING")
        )
        open_other = sum(
            1 for inc in incidents
            if inc.severity in ("HIGH", "MEDIUM") and inc.status in ("NEW", "ACKNOWLEDGED", "RESPONDING")
        )
        score = 100.0 - (open_critical * 15.0) - (open_other * 5.0)
        if vision_status["alarm_active"]:
            score -= 15.0
        if devices:
            score -= (offline_count / len(devices)) * 15.0
        compliance_score = round(max(0.0, min(100.0, score)), 1)
    else:
        compliance_score = None

    return {
        "plant_id": plant_id,
        "total_incidents": total,
        "registered_devices": len(devices),
        "mtta_seconds": avg_mtta,
        "mttr_minutes": avg_mttr,
        "device_uptime_percent": uptime_rate,
        "incident_distribution": {
            "by_severity": by_severity,
            "by_category": by_category,
            "by_status": by_status
        },
        "vision_metrics": {
            "total_vision_events": max(vision_events_count, vision_status["total_evidence_images"]),
            "by_event_type": vision_status["evidence_counts"],
            "alarm_active": vision_status["alarm_active"],
            "camera_connected": vision_status["camera_connected"],
        },
        "safety_audit_compliance_score": compliance_score,
        "false_alarm_rate_percent": false_alarm_rate,
        "generated_at": str(utcnow())
    }

@router.get("/export/incidents.csv")
def export_incidents_csv(plant_id: int = Query(default=1), db: Session = Depends(get_db)):
    incidents = db.query(Incident).filter(Incident.plant_id == plant_id).order_by(Incident.created_at.desc()).all()
    
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "Incident Number", "Category", "Severity", "Title",
        "Status", "Zone ID", "Device ID", "Created At",
        "Acknowledged At", "Resolved At", "Assigned Team"
    ])
    for inc in incidents:
        writer.writerow([
            inc.incident_number,
            inc.category,
            inc.severity,
            inc.title,
            inc.status,
            inc.zone_id,
            inc.device_id or "N/A",
            inc.created_at.isoformat() if inc.created_at else "",
            inc.acknowledged_at.isoformat() if inc.acknowledged_at else "",
            inc.resolved_at.isoformat() if inc.resolved_at else "",
            inc.assigned_team or "N/A"
        ])
    
    csv_content = output.getvalue()
    return Response(
        content=csv_content,
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename=smart_industry_incidents_plant_{plant_id}.csv"}
    )
