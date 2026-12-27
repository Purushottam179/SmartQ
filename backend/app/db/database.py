from collections.abc import Generator

from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import settings


connect_args = {"check_same_thread": False} if settings.DATABASE_URL.startswith("sqlite") else {}

engine = create_engine(settings.DATABASE_URL, connect_args=connect_args, future=True)

if settings.DATABASE_URL.startswith("sqlite"):

    @event.listens_for(engine, "connect")
    def _set_sqlite_pragmas(dbapi_connection, _connection_record) -> None:
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA journal_mode=WAL;")
        cursor.execute("PRAGMA foreign_keys=ON;")
        cursor.execute("PRAGMA busy_timeout=5000;")
        cursor.close()


SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)


class Base(DeclarativeBase):
    """Declarative base for SmartQ SQLAlchemy models."""


def ensure_schema_migrations(target_engine=engine) -> None:
    """Safely add newly introduced columns on existing SQLite databases."""
    if not str(target_engine.url).startswith("sqlite"):
        return
    with target_engine.begin() as conn:
        token_cols = {row[1] for row in conn.execute(text("PRAGMA table_info(tokens)")).fetchall()}
        if token_cols and "recall_count" not in token_cols:
            conn.execute(
                text("ALTER TABLE tokens ADD COLUMN recall_count INTEGER NOT NULL DEFAULT 0")
            )
        if token_cols and "last_recalled_at" not in token_cols:
            conn.execute(text("ALTER TABLE tokens ADD COLUMN last_recalled_at DATETIME"))

        sensor_cols = {
            row[1] for row in conn.execute(text("PRAGMA table_info(sensor_events)")).fetchall()
        }
        if sensor_cols and "sensor_type" not in sensor_cols:
            conn.execute(
                text(
                    "ALTER TABLE sensor_events ADD COLUMN sensor_type VARCHAR(80) "
                    "NOT NULL DEFAULT 'ESP32 + Dual IR + Ultrasonic'"
                )
            )
        if sensor_cols and "source_mode" not in sensor_cols:
            conn.execute(
                text(
                    "ALTER TABLE sensor_events ADD COLUMN source_mode VARCHAR(20) "
                    "NOT NULL DEFAULT 'simulation'"
                )
            )
        if sensor_cols and "error_message" not in sensor_cols:
            conn.execute(text("ALTER TABLE sensor_events ADD COLUMN error_message VARCHAR(240)"))

        # Normalize legacy lowercase status values on existing DBs
        if sensor_cols:
            conn.execute(text("UPDATE sensor_events SET status = 'Online' WHERE status = 'online'"))
            conn.execute(text("UPDATE sensor_events SET status = 'Offline' WHERE status = 'offline'"))
            conn.execute(text("UPDATE sensor_events SET status = 'Error' WHERE status IN ('error', 'degraded')"))

        venue_cols = {
            row[1] for row in conn.execute(text("PRAGMA table_info(venues)")).fetchall()
        }
        if venue_cols and "settings_json" not in venue_cols:
            conn.execute(
                text("ALTER TABLE venues ADD COLUMN settings_json TEXT NOT NULL DEFAULT '{}'")
            )


def get_db() -> Generator[Session, None, None]:
    """Yield a database session per request and close cleanly."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
