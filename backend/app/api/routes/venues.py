import json
from typing import List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.models.user import User
from app.models.venue import Venue
from app.schemas.token import SERVICE_CATEGORY_CATALOG
from app.schemas.venue import (
    ServiceConfigSchema,
    VenueResponse,
    VenueSettingsSchema,
    VenueSettingsUpdateRequest,
    VenueUpdateRequest,
)
from app.services.auth_service import require_roles
from app.services.iot_simulator_service import simulator_state

router = APIRouter(tags=["Venues & Services"])


def _to_venue_response(venue: Venue) -> VenueResponse:
    raw_services = json.loads(venue.services_json)
    return VenueResponse(
        id=venue.id,
        code=venue.code,
        name=venue.name,
        short_name=venue.short_name,
        domain=venue.domain,
        location=venue.location,
        sla_wait_minutes=venue.sla_wait_minutes,
        max_zone_capacity=venue.max_zone_capacity,
        total_visitors_today=venue.total_visitors_today,
        yesterday_visitors=venue.yesterday_visitors,
        services=[ServiceConfigSchema(**svc) for svc in raw_services],
    )


@router.get("/services", response_model=List[ServiceConfigSchema])
def list_supported_service_categories() -> List[ServiceConfigSchema]:
    """Return the supported SmartQ service categories."""
    return [
        ServiceConfigSchema(
            code=meta["code"],
            name=meta["name"],
            prefix=meta["prefix"],
            avg_service_min=meta["avg_service_min"],
            sla_target_min=meta["sla_target_min"],
            stages=meta["stages"],
        )
        for meta in SERVICE_CATEGORY_CATALOG.values()
    ]


@router.get("/venues", response_model=List[VenueResponse])
def list_venues(db: Session = Depends(get_db)) -> List[VenueResponse]:
    """Return all configured venues."""
    venues = db.query(Venue).order_by(Venue.created_at.asc()).all()
    return [_to_venue_response(v) for v in venues]


@router.get("/venues/{venue_id}", response_model=VenueResponse)
def get_venue(venue_id: str, db: Session = Depends(get_db)) -> VenueResponse:
    """Return details for a specific venue."""
    venue = db.query(Venue).filter(Venue.id == venue_id).first()
    if venue is None:
        raise HTTPException(status_code=404, detail="Venue not found.")
    return _to_venue_response(venue)


@router.patch("/venues/{venue_id}", response_model=VenueResponse)
def update_venue(
    venue_id: str,
    payload: VenueUpdateRequest,
    _admin: User = Depends(require_roles("super_admin")),
    db: Session = Depends(get_db),
) -> VenueResponse:
    """Super Admin only: update venue SLA wait target and max waiting zone capacity."""
    venue = db.query(Venue).filter(Venue.id == venue_id).first()
    if venue is None:
        raise HTTPException(status_code=404, detail="Venue not found.")

    if payload.sla_wait_minutes is not None:
        venue.sla_wait_minutes = payload.sla_wait_minutes
    if payload.max_zone_capacity is not None:
        venue.max_zone_capacity = payload.max_zone_capacity

    db.commit()
    db.refresh(venue)
    return _to_venue_response(venue)


def _parse_venue_settings(venue: Venue) -> VenueSettingsSchema:
    defaults = VenueSettingsSchema().model_dump()
    try:
        raw = json.loads(venue.settings_json or "{}")
        if not isinstance(raw, dict):
            raw = {}
    except json.JSONDecodeError:
        raw = {}
    merged = {**defaults, **raw}
    return VenueSettingsSchema(**merged)


@router.get("/venues/{venue_id}/settings", response_model=VenueSettingsSchema)
def get_venue_settings(
    venue_id: str,
    db: Session = Depends(get_db),
) -> VenueSettingsSchema:
    """Return persisted operational settings for a venue (safe non-secret configuration)."""
    venue = db.query(Venue).filter(Venue.id == venue_id).first()
    if venue is None:
        raise HTTPException(status_code=404, detail="Venue not found.")
    return _parse_venue_settings(venue)


@router.put("/venues/{venue_id}/settings", response_model=VenueSettingsSchema)
def update_venue_settings(
    venue_id: str,
    payload: VenueSettingsUpdateRequest,
    _admin: User = Depends(require_roles("super_admin")),
    db: Session = Depends(get_db),
) -> VenueSettingsSchema:
    """Super Admin only: persist operational, routing, IoT, display & AI settings in SQLite."""
    venue = db.query(Venue).filter(Venue.id == venue_id).first()
    if venue is None:
        raise HTTPException(status_code=404, detail="Venue not found.")

    current = _parse_venue_settings(venue).model_dump()
    updates = payload.model_dump(exclude_unset=True, exclude_none=True)
    merged = VenueSettingsSchema(**{**current, **updates})

    venue.settings_json = merged.model_dump_json()
    db.commit()
    db.refresh(venue)

    if "telemetry_interval_sec" in updates:
        simulator_state.interval_sec = float(merged.telemetry_interval_sec)

    return merged
