"""Congestion tier classification, long-wait detection, and inactive/congested counter analysis."""

from __future__ import annotations

import json
from typing import Dict, List, Tuple

from app.models.counter import Counter
from app.models.sensor_event import SensorEvent
from app.models.token import Token
from app.models.venue import Venue
from app.schemas.optimization import CongestionTierLiteral, LongWaitTokenAlert
from app.utils.time_utils import ensure_utc, utc_now


def parse_counter_services(counter: Counter) -> List[str]:
    try:
        parsed = json.loads(counter.service_types_json)
        return [str(s).upper() for s in parsed] if isinstance(parsed, list) else []
    except json.JSONDecodeError:
        return []


def parse_venue_sla_map(venue: Venue) -> Dict[str, int]:
    sla_map: Dict[str, int] = {}
    try:
        services = json.loads(venue.services_json)
        for svc in services:
            code = str(svc.get("code", "")).upper()
            if code:
                sla_map[code] = int(svc.get("sla_target_min", venue.sla_wait_minutes))
    except json.JSONDecodeError:
        pass
    return sla_map


def classify_congestion_level(
    *,
    waiting_count: int,
    online_counters: int,
    avg_wait_min: float,
    max_wait_min: float,
    sla_wait_min: int,
    peak_iot_density_pct: int,
) -> Tuple[CongestionTierLiteral, int]:
    """Classify queue congestion cleanly into Low, Medium, High, or Critical with 0-100 score."""
    if waiting_count == 0 and peak_iot_density_pct < 45:
        return "Low", max(5, peak_iot_density_pct // 3)

    if online_counters == 0 and waiting_count > 0:
        return "Critical", 95

    load_per_counter = waiting_count / max(1, online_counters)
    sla = max(3, sla_wait_min)

    score = min(
        100,
        int(
            round(
                min(40.0, load_per_counter * 6.5)
                + min(30.0, (max_wait_min / sla) * 18.0)
                + min(30.0, peak_iot_density_pct * 0.32)
            )
        ),
    )

    if (
        peak_iot_density_pct >= 85
        or load_per_counter >= 7.0
        or max_wait_min >= sla * 1.75
        or score >= 78
    ):
        return "Critical", max(score, 80)

    if (
        peak_iot_density_pct >= 70
        or load_per_counter >= 4.5
        or max_wait_min >= sla * 1.25
        or score >= 58
    ):
        return "High", max(score, 60)

    if (
        peak_iot_density_pct >= 45
        or load_per_counter >= 2.2
        or avg_wait_min >= sla * 0.75
        or score >= 34
    ):
        return "Medium", max(score, 35)

    return "Low", max(5, score)


def detect_long_waiting_tokens(
    *,
    venue: Venue,
    waiting_tokens: List[Token],
    positions: Dict[int, int],
) -> List[LongWaitTokenAlert]:
    """Identify tokens whose elapsed or estimated waiting time exceeds SLA/priority thresholds."""
    now = utc_now()
    sla_map = parse_venue_sla_map(venue)
    alerts: List[LongWaitTokenAlert] = []

    for tok in waiting_tokens:
        created = ensure_utc(tok.created_at) or now
        elapsed_min = round(max(0.0, (now - created).total_seconds() / 60.0), 1)
        base_sla = sla_map.get(tok.service_code.upper(), venue.sla_wait_minutes)

        # Priority/emergency cases have stricter acceptable wait windows
        effective_sla = (
            max(2, int(round(base_sla * 0.5)))
            if tok.priority == "emergency"
            else max(4, int(round(base_sla * 0.75)))
            if tok.priority == "priority"
            else base_sla
        )

        projected_wait = max(elapsed_min, float(tok.estimated_wait_min))
        if projected_wait > effective_sla or elapsed_min > effective_sla * 0.9:
            excess = round(max(0.1, projected_wait - effective_sla), 1)
            severity: CongestionTierLiteral = (
                "Critical"
                if projected_wait >= effective_sla * 1.5 or tok.priority == "emergency"
                else "High"
            )
            alerts.append(
                LongWaitTokenAlert(
                    token_id=tok.token_id,
                    visitor_name=tok.visitor_name,
                    service_category=tok.service_category,
                    service_code=tok.service_code,
                    priority=tok.priority,
                    queue_position=positions.get(tok.id, 0),
                    elapsed_wait_min=elapsed_min,
                    estimated_wait_min=round(float(tok.estimated_wait_min), 1),
                    sla_target_min=effective_sla,
                    excess_min=excess,
                    severity=severity,
                )
            )

    alerts.sort(key=lambda a: (-a.excess_min, a.queue_position))
    return alerts


def get_peak_iot_density(sensors: List[SensorEvent]) -> int:
    online_sensors = [s for s in sensors if s.status == "Online"]
    target = online_sensors if online_sensors else sensors
    if not target:
        return 0
    return max(int(s.queue_density_pct) for s in target)
