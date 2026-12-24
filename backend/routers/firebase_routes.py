from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from backend.database import get_db
from backend.firebase_admin import (
    deleteData,
    get_firebase_status,
    is_firebase_enabled,
    perform_firebase_handshake,
    readData,
    safe_key,
)
from backend.firebase_sync import sync_database_to_firebase

router = APIRouter(prefix="/firebase", tags=["Firebase Realtime Database"])


@router.get("/status")
def firebase_status(verify_connection: bool = Query(default=False)):
    if verify_connection and is_firebase_enabled():
        return perform_firebase_handshake(retries=1, retry_delay=0.5)
    return get_firebase_status()


@router.post("/handshake")
def trigger_firebase_handshake(plant_id: int = Query(default=1), db: Session = Depends(get_db)):
    handshake = perform_firebase_handshake(retries=2, retry_delay=0.5)
    sync_result = sync_database_to_firebase(db, plant_id=plant_id) if handshake.get("roundtrip_ok") else None
    return {
        "firebase": handshake,
        "sync_result": sync_result,
    }


@router.post("/sync")
def trigger_firebase_sync(plant_id: int = Query(default=1), db: Session = Depends(get_db)):
    handshake = perform_firebase_handshake(retries=1, retry_delay=0.5)
    result = sync_database_to_firebase(db, plant_id=plant_id)
    return {
        "firebase": handshake,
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


@router.get("/events")
def list_rtdb_events(plant_id: int = Query(default=1), limit: int = Query(default=50)):
    if not is_firebase_enabled():
        return []
    raw = readData("events") or {}
    if not isinstance(raw, dict):
        return []
    items = [
        ev for ev in raw.values()
        if isinstance(ev, dict) and (ev.get("plant_id") is None or int(ev.get("plant_id")) == plant_id)
    ]
    items.sort(key=lambda x: x.get("started_at_ms") or 0, reverse=True)
    return items[:limit]


@router.delete("/events")
def clear_rtdb_events(plant_id: int | None = Query(default=None)):
    if not is_firebase_enabled():
        raise HTTPException(status_code=503, detail="Firebase integration is disabled")
    if plant_id is None:
        deleteData("events")
        deleteData("event_images")
        return {"status": "cleared"}
    raw = readData("events") or {}
    if isinstance(raw, dict):
        for key, ev in raw.items():
            if isinstance(ev, dict) and (ev.get("plant_id") is None or int(ev.get("plant_id")) == plant_id):
                clean_id = safe_key(key)
                deleteData(f"events/{clean_id}")
                deleteData(f"event_images/{clean_id}")
    return {"status": "cleared", "plant_id": plant_id}


@router.delete("/events/{event_id}")
def delete_rtdb_event(event_id: str):
    if not is_firebase_enabled():
        raise HTTPException(status_code=503, detail="Firebase integration is disabled")
    clean_id = safe_key(event_id)
    ok = deleteData(f"events/{clean_id}")
    deleteData(f"event_images/{clean_id}")
    if not ok:
        raise HTTPException(status_code=502, detail="Failed to delete event in Firebase")
    return {"status": "deleted", "id": clean_id}


@router.get("/event-image/{event_id}")
def get_rtdb_event_image(event_id: str):
    if not is_firebase_enabled():
        raise HTTPException(status_code=503, detail="Firebase integration is disabled")
    record = readData(f"event_images/{event_id}")
    if not isinstance(record, dict):
        raise HTTPException(status_code=404, detail="Event snapshot not found")
    return record


@router.get("/sensors")
def get_rtdb_sensors(limit: int = Query(default=30, ge=1, le=200)):
    if not is_firebase_enabled():
        return {"enabled": False, "live": None, "history": []}
    live = readData("SmartIndustry360")
    raw_history = readData("sensor_history") or {}
    history = []
    if isinstance(raw_history, dict):
        for key, item in raw_history.items():
            if isinstance(item, dict):
                entry = {"id": key, **item}
                history.append(entry)
        history.sort(key=lambda x: x.get("timestamp") or 0)
        history = history[-limit:]
    return {
        "enabled": True,
        "live": live if isinstance(live, dict) else None,
        "history": history,
    }


@router.delete("/sensors/history")
def clear_sensor_history():
    if not is_firebase_enabled():
        raise HTTPException(status_code=503, detail="Firebase integration is disabled")
    ok = deleteData("sensor_history")
    if not ok:
        raise HTTPException(status_code=502, detail="Failed to clear sensor history in Firebase")
    return {"status": "cleared"}


@router.delete("/sensors/history/{entry_id}")
def delete_sensor_history_entry(entry_id: str):
    if not is_firebase_enabled():
        raise HTTPException(status_code=503, detail="Firebase integration is disabled")
    clean_id = safe_key(entry_id)
    ok = deleteData(f"sensor_history/{clean_id}")
    if not ok:
        raise HTTPException(status_code=502, detail="Failed to delete sensor history entry")
    return {"status": "deleted", "id": clean_id}
