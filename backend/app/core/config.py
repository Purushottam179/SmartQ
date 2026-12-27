from pathlib import Path
import secrets
from typing import List

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parents[2]
DEFAULT_DB_PATH = BASE_DIR / "smartq.db"


class Settings(BaseSettings):
    """Application settings loaded from environment variables or backend/.env."""

    PROJECT_NAME: str = "SmartQ – IoT Enabled Intelligent Queue Management API"
    VERSION: str = "1.0.0"
    API_V1_PREFIX: str = "/api/v1"
    DATABASE_URL: str = f"sqlite:///{DEFAULT_DB_PATH.as_posix()}"
    CORS_ORIGINS: List[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
    ]

    # MQTT Hardware Broker Configuration (override via backend/.env)
    SMARTQ_MQTT_ENABLED: bool = True
    MQTT_BROKER_HOST: str = "127.0.0.1"
    MQTT_BROKER_PORT: int = 1883
    MQTT_USERNAME: str = ""
    MQTT_PASSWORD: str = ""
    MQTT_TELEMETRY_TOPIC: str = "smartq/+/+/+"

    # Visitor Notification & Optional Extension Channels
    TURN_APPROACHING_POSITION: int = 2
    TURN_APPROACHING_WAIT_MIN: float = 4.0
    SMS_EXTENSION_ENABLED: bool = False
    WHATSAPP_EXTENSION_ENABLED: bool = False
    SMS_WEBHOOK_URL: str = ""
    WHATSAPP_WEBHOOK_URL: str = ""

    # Gemini AI / LLM Integration (override via .env or backend/.env)
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-2.5-flash"
    GEMINI_TIMEOUT_SECONDS: float = 15.0

    # Authentication & RBAC Configuration (override via backend/.env)
    AUTH_SECRET_KEY: str = Field(default_factory=lambda: secrets.token_urlsafe(48))
    AUTH_TOKEN_EXPIRE_MINUTES: int = 480
    IOT_INGEST_API_KEY: str = ""
    SMARTQ_BOOTSTRAP_ADMIN_USER: str = ""
    SMARTQ_BOOTSTRAP_ADMIN_PASSWORD: str = ""
    SMARTQ_BOOTSTRAP_MANAGER_USER: str = ""
    SMARTQ_BOOTSTRAP_MANAGER_PASSWORD: str = ""
    SMARTQ_BOOTSTRAP_OPERATOR_USER: str = ""
    SMARTQ_BOOTSTRAP_OPERATOR_PASSWORD: str = ""
    SMARTQ_BOOTSTRAP_OPERATOR_COUNTER: str = "cnt-hub-1"

    model_config = SettingsConfigDict(
        env_file=(str(BASE_DIR.parent / ".env"), str(BASE_DIR / ".env")),
        extra="ignore",
    )


settings = Settings()
