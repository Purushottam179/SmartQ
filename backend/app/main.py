import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.router import api_router
from app.core.config import settings
from app.core.logging import logger, setup_logging
from app.db.database import Base, SessionLocal, engine, ensure_schema_migrations
from app.db.seed import seed_initial_data
from app.services.iot_simulator_service import run_iot_simulator_loop
from app.services.mqtt_service import mqtt_bridge


@asynccontextmanager
async def lifespan(_app: FastAPI):
    setup_logging()
    Base.metadata.create_all(bind=engine)
    ensure_schema_migrations(engine)
    db = SessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()

    sim_task = asyncio.create_task(run_iot_simulator_loop())
    if mqtt_bridge is not None:
        mqtt_bridge.start(loop=asyncio.get_running_loop())

    logger.info("SmartQ backend started, SQLite initialized, and IoT simulator loop running.")
    try:
        yield
    finally:
        sim_task.cancel()
        try:
            await sim_task
        except asyncio.CancelledError:
            pass
        if mqtt_bridge is not None:
            mqtt_bridge.stop()


app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router, prefix=settings.API_V1_PREFIX)
