from fastapi import APIRouter

from app.api.routes import ai, analytics, auth, counters, health, iot, ml, notifications, optimization, tokens, venues, ws

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(venues.router)
api_router.include_router(tokens.router)
api_router.include_router(counters.router)
api_router.include_router(iot.router)
api_router.include_router(analytics.router)
api_router.include_router(ml.router)
api_router.include_router(notifications.router)
api_router.include_router(optimization.router)
api_router.include_router(ai.router)
api_router.include_router(ws.router)
