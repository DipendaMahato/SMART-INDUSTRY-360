"""
config.py
Central settings for Smart Industry 360.

IMPORTANT: the project .env file is loaded BEFORE any value is read, so
SECRET_KEY, SIMULATION_ENABLED, FIREBASE_DATABASE_URL, GOOGLE_APPLICATION_CREDENTIALS
... from .env are really applied (previously .env was only read later by
firebase_admin.py, after these settings had already been fixed).
"""

from __future__ import annotations

import logging
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

_logger = logging.getLogger("smart_industry.config")


def _load_env_file(path: Path) -> None:
    """Minimal .env reader. Keeps Windows backslashes untouched and never
    overrides variables that already exist in the real environment."""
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


for _folder in dict.fromkeys((BASE_DIR, Path.cwd())):
    _load_env_file(_folder / ".env")


def _get_bool(name: str, default: bool) -> bool:
    return os.getenv(name, str(default)).strip().lower() in {"1", "true", "yes", "on"}


def _get_int(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, str(default)).strip())
    except ValueError:
        return default


def _get_float(name: str, default: float) -> float:
    try:
        return float(os.getenv(name, str(default)).strip())
    except ValueError:
        return default


_DEFAULT_SECRET_KEY = "smart-industry-360-enterprise-sec-token-998877665544"


class Settings:
    PROJECT_NAME: str = os.getenv("PROJECT_NAME", "Smart Industry 360")
    VERSION: str = os.getenv("VERSION", "1.0.0")
    API_V1_STR: str = "/api/v1"
    SECRET_KEY: str = os.getenv("SECRET_KEY", _DEFAULT_SECRET_KEY)
    ALGORITHM: str = os.getenv("ALGORITHM", "HS256")
    ACCESS_TOKEN_EXPIRE_MINUTES: int = _get_int("ACCESS_TOKEN_EXPIRE_MINUTES", 60 * 24)
    DATABASE_URL: str = os.getenv("DATABASE_URL", "sqlite:///./smart_industry.db")
    MQTT_BROKER_HOST: str = os.getenv("MQTT_BROKER_HOST", "localhost")
    MQTT_BROKER_PORT: int = _get_int("MQTT_BROKER_PORT", 1883)
    MQTT_USERNAME: str = os.getenv("MQTT_USERNAME", "industrial_edge_01")
    MQTT_PASSWORD: str = os.getenv("MQTT_PASSWORD", "edge_sec_key_2026")
    SIMULATION_ENABLED: bool = _get_bool("SIMULATION_ENABLED", True)
    ALERT_ESCALATION_TIMEOUT_SECONDS: int = _get_int("ALERT_ESCALATION_TIMEOUT_SECONDS", 45)
    TELEMETRY_INTERVAL_SECONDS: float = _get_float("TELEMETRY_INTERVAL_SECONDS", 3.0)
    AI_ANOMALY_THRESHOLD: float = _get_float("AI_ANOMALY_THRESHOLD", 0.65)

    # ---- Firebase Realtime Database ----
    FIREBASE_ENABLED: bool = _get_bool("FIREBASE_ENABLED", True)
    FIREBASE_DATABASE_URL: str = os.getenv(
        "FIREBASE_DATABASE_URL",
        "https://smart-industry-90b78-default-rtdb.asia-southeast1.firebasedatabase.app",
    )
    GOOGLE_APPLICATION_CREDENTIALS: str = os.getenv("GOOGLE_APPLICATION_CREDENTIALS", "")
    # 0 = only sync at startup. Example: 600 = full safety-net re-sync every 10 minutes.
    FIREBASE_RESYNC_INTERVAL_SECONDS: int = _get_int("FIREBASE_RESYNC_INTERVAL_SECONDS", 0)


settings = Settings()

if settings.SECRET_KEY == _DEFAULT_SECRET_KEY:
    _logger.warning("SECRET_KEY is the built-in default. Set a strong SECRET_KEY in .env for production.")
