import asyncio
import contextlib
import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from backend.config import settings
from backend.database import engine, Base, SessionLocal
from backend.models import utcnow
from database.seed_data import seed_database
from backend.simulator import simulator
from backend.websocket_manager import ws_manager

# Import all routers
from backend.routers.auth_routes import router as auth_router
from backend.routers.dashboard_routes import router as dashboard_router
from backend.routers.telemetry_routes import router as telemetry_router
from backend.routers.incidents_routes import router as incidents_router
from backend.routers.alerts_routes import router as alerts_router
from backend.routers.digital_twin_routes import router as digital_twin_router
from backend.routers.devices_routes import router as devices_router
from backend.routers.workers_routes import router as workers_router
from backend.routers.equipment_routes import router as equipment_router
from backend.routers.ai_routes import router as ai_router
from backend.routers.cctv_routes import router as cctv_router
from backend.routers.evacuation_routes import router as evacuation_router
from backend.routers.gateways_routes import router as gateways_router
from backend.routers.reports_routes import router as reports_router
from backend.routers.audit_routes import router as audit_router
from backend.routers.settings_routes import router as settings_router
from backend.routers.simulator_routes import router as simulator_router
from backend.routers.vision_routes import router as vision_router
from backend.routers.firebase_routes import router as firebase_router
from backend.firebase_admin import is_firebase_enabled, perform_firebase_handshake, get_firebase_status
from backend.firebase_sync import sync_database_to_firebase

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")
logger = logging.getLogger("smart_industry.app")

PLANT_ID = 1
FIREBASE_RETRY_DELAYS = (0, 5, 15, 30, 60, 120)   # seconds before each attempt

simulation_task = None
firebase_retry_task = None


def _sync_firebase_now(plant_id: int = PLANT_ID) -> dict:
    """Blocking: runs in a worker thread with its OWN database session."""
    db = SessionLocal()
    try:
        return sync_database_to_firebase(db, plant_id=plant_id)
    finally:
        db.close()


async def _firebase_bootstrap_and_sync():
    """Handshake + initial sync in the background, so a slow or offline network can
    never delay or block API startup. Retries with growing delays, then optionally
    re-syncs periodically (FIREBASE_RESYNC_INTERVAL_SECONDS in .env)."""
    synced = False
    for attempt, delay in enumerate(FIREBASE_RETRY_DELAYS, start=1):
        if delay:
            await asyncio.sleep(delay)
        handshake = await asyncio.to_thread(perform_firebase_handshake, 1, 0.5)
        if not handshake.get("roundtrip_ok"):
            logger.warning(
                f"Firebase handshake failed (attempt {attempt}/{len(FIREBASE_RETRY_DELAYS)}): "
                f"{handshake.get('handshake_error')}"
            )
            continue

        result = await asyncio.to_thread(_sync_firebase_now, PLANT_ID)
        if result.get("synced"):
            logger.info("Initial Firebase sync completed.")
            synced = True
            break
        logger.warning(f"Firebase sync incomplete (attempt {attempt}): {result}")

    if not synced:
        logger.error(
            "Firebase initial sync did not complete. Check FIREBASE_DATABASE_URL (region!), the "
            "service-account key and the internet connection. Use /api/health to see the status."
        )

    interval = settings.FIREBASE_RESYNC_INTERVAL_SECONDS
    while interval > 0:
        await asyncio.sleep(interval)
        try:
            await asyncio.to_thread(_sync_firebase_now, PLANT_ID)
        except Exception:
            logger.exception("Periodic Firebase re-sync failed")


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Initializing Smart Industry 360 database tables...")
    Base.metadata.create_all(bind=engine)

    global firebase_retry_task, simulation_task

    db = SessionLocal()
    try:
        seed_database(db)
    finally:
        db.close()

    if is_firebase_enabled():
        firebase_retry_task = asyncio.create_task(_firebase_bootstrap_and_sync())
    else:
        logger.warning(f"Firebase sync disabled: {get_firebase_status().get('error')}")

    # Start background industrial simulator if enabled
    if settings.SIMULATION_ENABLED:
        logger.info("Launching background industrial telemetry simulator loop...")
        simulation_task = asyncio.create_task(simulator.run_simulation_loop())

    yield

    # Teardown
    simulator.is_running = False
    for task in (firebase_retry_task, simulation_task):
        if task and not task.done():
            task.cancel()
            with contextlib.suppress(asyncio.CancelledError, Exception):
                await task
    logger.info("Background tasks stopped.")


app = FastAPI(
    title="Smart Industry 360 API",
    description="Intelligent IoT- and AI-Enabled Industrial Safety, Emergency Response, and Real-Time Monitoring System",
    version=settings.VERSION,
    lifespan=lifespan
)

# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# WebSocket Endpoint
@app.websocket("/ws/live")
async def websocket_endpoint(websocket: WebSocket):
    await ws_manager.connect(websocket)
    try:
        while True:
            # Keep connection open; receive client pings
            data = await websocket.receive_text()
            if data == "ping":
                await websocket.send_text("pong")
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)
    except Exception as e:
        logger.warning(f"WebSocket connection error: {e}")
        ws_manager.disconnect(websocket)

# Health Check
@app.get("/api/health", tags=["Health"])
def health_check():
    firebase = get_firebase_status()
    return {
        "status": "HEALTHY",
        "service": "Smart Industry 360 Enterprise API Gateway",
        "version": settings.VERSION,
        "timestamp": str(utcnow()),
        "simulation_enabled": settings.SIMULATION_ENABLED,
        "firebase_enabled": is_firebase_enabled(),
        "firebase": {
            "roundtrip_ok": firebase.get("roundtrip_ok"),
            "database_url": firebase.get("database_url"),
            "latency_ms": firebase.get("latency_ms"),
            "last_handshake_at": firebase.get("last_handshake_at"),
            "error": firebase.get("handshake_error") or firebase.get("error"),
        },
    }

# Register Routers
api_v1 = settings.API_V1_STR
app.include_router(auth_router, prefix=api_v1)
app.include_router(dashboard_router, prefix=api_v1)
app.include_router(telemetry_router, prefix=api_v1)
app.include_router(incidents_router, prefix=api_v1)
app.include_router(alerts_router, prefix=api_v1)
app.include_router(digital_twin_router, prefix=api_v1)
app.include_router(devices_router, prefix=api_v1)
app.include_router(workers_router, prefix=api_v1)
app.include_router(equipment_router, prefix=api_v1)
app.include_router(ai_router, prefix=api_v1)
app.include_router(cctv_router, prefix=api_v1)
app.include_router(evacuation_router, prefix=api_v1)
app.include_router(gateways_router, prefix=api_v1)
app.include_router(reports_router, prefix=api_v1)
app.include_router(audit_router, prefix=api_v1)
app.include_router(settings_router, prefix=api_v1)
app.include_router(simulator_router, prefix=api_v1)
app.include_router(vision_router, prefix=api_v1)
app.include_router(firebase_router, prefix=api_v1)
