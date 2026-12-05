from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from backend.database import get_db
from backend.firebase_admin import (
    get_firebase_status,
    is_firebase_enabled,
    readData,
    writeData,
    deleteData,
)
from backend.firebase_sync import sync_database_to_firebase
from backend.models import utcnow

router = APIRouter(prefix="/firebase", tags=["Firebase Realtime Database"])


@router.get("/status")
def firebase_status(verify_connection: bool = Query(default=False)):
    info = get_firebase_status()
    if verify_connection and is_firebase_enabled():
        probe_payload = {"checked_at": str(utcnow()), "status": "OK"}
        wrote = writeData("_health_probe", probe_payload)
        read_back = readData("_health_probe") if wrote else None
        deleteData("_health_probe")
        info["roundtrip_ok"] = bool(wrote and read_back and read_back.get("status") == "OK")
    return info


@router.post("/sync")
def trigger_firebase_sync(plant_id: int = Query(default=1), db: Session = Depends(get_db)):
    result = sync_database_to_firebase(db, plant_id=plant_id)
    return {
        "firebase": get_firebase_status(),
        "sync_result": result,
    }


@router.get("/snapshot")
def get_firebase_snapshot():
    if not is_firebase_enabled():
        return {"enabled": False, "collections": {}}
    root = readData("/") or {}
    counts = {
        k: (len(v) if isinstance(v, dict) else (len(v) if isinstance(v, list) else 1))
        for k, v in root.items()
    }
    return {
        "enabled": True,
        "collections": counts,
    }
