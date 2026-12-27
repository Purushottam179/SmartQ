"""Intelligent queue optimization, counter utilization, and admin-confirmed recommendation engine."""

from __future__ import annotations

from typing import Dict, List, Optional, Tuple

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.counter import Counter
from app.models.sensor_event import SensorEvent
from app.models.token import Token
from app.models.venue import Venue
from app.schemas.optimization import (
    ApplyRecommendationRequest,
    ApplyRecommendationResponse,
    CongestionTierLiteral,
    CounterOptimizationMetric,
    DistributionProposal,
    OptimizationRecommendation,
    OptimizationReportResponse,
)
from app.schemas.token import TokenStatusUpdateRequest, TokenUpdateRequest
from app.services.alert_service import (
    classify_congestion_level,
    detect_long_waiting_tokens,
    get_peak_iot_density,
    parse_counter_services,
)
from app.services.queue_service import (
    PRIORITY_RANK,
    call_next_token_for_counter,
    compute_queue_positions,
    get_token_by_identifier,
    update_token_fields,
    update_token_status,
)
from app.utils.time_utils import ensure_utc, utc_now


def _calculate_counter_utilization(
    counter: Counter,
    allocated_load: int,
    now_utc,
) -> float:
    """Compute realistic 0-100% counter utilization from active session, shift throughput, and load."""
    if counter.status != "online":
        return 0.0

    active_since = ensure_utc(counter.active_since) or now_utc
    shift_minutes = max(30.0, (now_utc - active_since).total_seconds() / 60.0)
    throughput_pct = min(
        100.0,
        (float(counter.served_today) * float(counter.avg_handle_min) / shift_minutes) * 100.0,
    )
    backlog_pct = min(100.0, (allocated_load / 6.0) * 100.0)
    active_floor = 65.0 if counter.current_token_id is not None else 0.0

    combined = max(active_floor, 0.55 * throughput_pct + 0.45 * backlog_pct)
    return round(min(100.0, combined), 1)


def _distribute_waiting_tokens_read_only(
    waiting_tokens: List[Token],
    online_counters: List[Counter],
) -> Tuple[Dict[str, int], List[DistributionProposal]]:
    """Simulate balanced distribution of Waiting tokens across compatible online counters.

    Strictly respects priority order (emergency -> priority -> standard, then FIFO) and
    service-category compatibility without mutating database state.
    """
    counter_services: Dict[str, List[str]] = {
        c.id: parse_counter_services(c) for c in online_counters
    }
    counter_loads: Dict[str, int] = {
        c.id: (1 if c.current_token_id is not None else 0) for c in online_counters
    }
    waiting_allocated: Dict[str, int] = {c.id: 0 for c in online_counters}
    proposals: List[DistributionProposal] = []

    ordered_waiting = sorted(
        waiting_tokens,
        key=lambda t: (
            -PRIORITY_RANK.get(t.priority, 1),
            ensure_utc(t.created_at) or utc_now(),
            t.id,
        ),
    )

    idle_compatible_used: set[str] = set()

    for tok in ordered_waiting:
        compatible = [
            c
            for c in online_counters
            if tok.service_code.upper() in counter_services.get(c.id, [])
        ]
        if not compatible:
            continue

        # Least-loaded compatible counter
        compatible.sort(key=lambda c: (counter_loads[c.id], c.code))
        chosen = compatible[0]
        counter_loads[chosen.id] += 1
        waiting_allocated[chosen.id] += 1

        # Propose immediate assignment if chosen counter is currently idle and unclaimed in preview
        if chosen.current_token_id is None and chosen.id not in idle_compatible_used:
            idle_compatible_used.add(chosen.id)
            proposals.append(
                DistributionProposal(
                    token_id=tok.token_id,
                    visitor_name=tok.visitor_name,
                    service_category=tok.service_category,
                    service_code=tok.service_code,
                    priority=tok.priority,
                    queue_position=0,  # Populated below
                    recommended_counter_id=chosen.id,
                    recommended_counter_code=chosen.code,
                    reason=(
                        f"{chosen.code} is online and idle, and supports {tok.service_category}."
                    ),
                )
            )

    return waiting_allocated, proposals


def generate_optimization_report(db: Session, venue_id: str) -> OptimizationReportResponse:
    """Analyze congestion, utilization, inactive counters, and build admin-confirmable recommendations."""
    venue = db.query(Venue).filter(Venue.id == venue_id).first()
    if venue is None:
        raise HTTPException(status_code=404, detail=f"Venue '{venue_id}' not found.")

    counters = (
        db.query(Counter)
        .filter(Counter.venue_id == venue_id)
        .order_by(Counter.code.asc())
        .all()
    )
    all_tokens = db.query(Token).filter(Token.venue_id == venue_id).all()
    sensors = db.query(SensorEvent).filter(SensorEvent.venue_id == venue_id).all()

    positions = compute_queue_positions(all_tokens)
    waiting_tokens = [t for t in all_tokens if t.status == "Waiting"]
    online_counters = [c for c in counters if c.status == "online"]

    allocated_by_counter, proposals = _distribute_waiting_tokens_read_only(
        waiting_tokens=waiting_tokens,
        online_counters=online_counters,
    )

    # Fill accurate per-category queue position on distribution proposals
    token_by_code = {t.token_id: t for t in waiting_tokens}
    for prop in proposals:
        orm_tok = token_by_code.get(prop.token_id)
        if orm_tok:
            prop.queue_position = positions.get(orm_tok.id, 1)

    now = utc_now()
    counter_metrics: List[CounterOptimizationMetric] = []
    congested_counters: List[CounterOptimizationMetric] = []
    inactive_counters: List[CounterOptimizationMetric] = []

    for cnt in counters:
        svcs = parse_counter_services(cnt)
        compatible_waiting = [
            t for t in waiting_tokens if t.service_code.upper() in svcs
        ]
        compat_count = len(compatible_waiting)
        alloc_count = allocated_by_counter.get(cnt.id, 0)
        util_pct = _calculate_counter_utilization(cnt, alloc_count, now)

        is_inactive = cnt.status in ("paused", "offline") or (
            cnt.status == "online" and cnt.current_token_id is None and compat_count > 0
        )
        inactive_reason: Optional[str] = None
        if cnt.status == "paused":
            inactive_reason = "Counter is paused/standby"
        elif cnt.status == "offline":
            inactive_reason = "Counter is offline"
        elif cnt.status == "online" and cnt.current_token_id is None and compat_count > 0:
            inactive_reason = f"Online & idle with {compat_count} compatible waiting visitor(s)"

        is_congested = cnt.status == "online" and (alloc_count >= 5 or compat_count >= 6)

        metric = CounterOptimizationMetric(
            counter_id=cnt.id,
            counter_code=cnt.code,
            counter_name=cnt.name,
            operator_name=cnt.operator_name,
            status=cnt.status,
            service_types=svcs,
            current_token_number=cnt.current_token_number,
            served_today=cnt.served_today,
            compatible_waiting_count=compat_count,
            allocated_load_count=alloc_count,
            utilization_pct=util_pct,
            is_congested=is_congested,
            is_inactive=is_inactive,
            inactive_reason=inactive_reason,
        )
        counter_metrics.append(metric)
        if is_congested:
            congested_counters.append(metric)
        if is_inactive:
            inactive_counters.append(metric)

    avg_wait = (
        round(sum(t.estimated_wait_min for t in waiting_tokens) / len(waiting_tokens), 1)
        if waiting_tokens
        else 0.0
    )
    max_wait = (
        max(
            max(
                t.estimated_wait_min,
                ((now - (ensure_utc(t.created_at) or now)).total_seconds() / 60.0),
            )
            for t in waiting_tokens
        )
        if waiting_tokens
        else 0.0
    )
    peak_density = get_peak_iot_density(sensors)

    congestion_level, congestion_score = classify_congestion_level(
        waiting_count=len(waiting_tokens),
        online_counters=len(online_counters),
        avg_wait_min=avg_wait,
        max_wait_min=max_wait,
        sla_wait_min=venue.sla_wait_minutes,
        peak_iot_density_pct=peak_density,
    )

    long_wait_alerts = detect_long_waiting_tokens(
        venue=venue,
        waiting_tokens=waiting_tokens,
        positions=positions,
    )

    overall_util = (
        round(
            sum(m.utilization_pct for m in counter_metrics if m.status == "online")
            / max(1, len(online_counters)),
            1,
        )
        if online_counters
        else 0.0
    )

    recommendations = _build_recommendations(
        counter_metrics=counter_metrics,
        congested_counters=congested_counters,
        inactive_counters=inactive_counters,
        long_wait_alerts=long_wait_alerts,
        proposals=proposals,
        congestion_level=congestion_level,
        waiting_total=len(waiting_tokens),
    )

    return OptimizationReportResponse(
        venue_id=venue_id,
        congestion_level=congestion_level,
        congestion_score=congestion_score,
        overall_utilization_pct=overall_util,
        waiting_total=len(waiting_tokens),
        online_counters=len(online_counters),
        total_counters=len(counters),
        inactive_counters_count=len(inactive_counters),
        congested_counters_count=len(congested_counters),
        auto_apply_enabled=False,
        counter_metrics=counter_metrics,
        long_waiting_tokens=long_wait_alerts,
        proposed_distributions=proposals,
        recommendations=recommendations,
    )


def _build_recommendations(
    *,
    counter_metrics: List[CounterOptimizationMetric],
    congested_counters: List[CounterOptimizationMetric],
    inactive_counters: List[CounterOptimizationMetric],
    long_wait_alerts,
    proposals: List[DistributionProposal],
    congestion_level: CongestionTierLiteral,
    waiting_total: int,
) -> List[OptimizationRecommendation]:
    recommendations: List[OptimizationRecommendation] = []
    standby_counters = [c for c in inactive_counters if c.status in ("paused", "offline")]

    # 1. High-congestion counters paired with compatible standby counters to open
    for congested in congested_counters:
        compatible_standby = next(
            (
                sb
                for sb in standby_counters
                if set(sb.service_types) & set(congested.service_types)
            ),
            standby_counters[0] if standby_counters else None,
        )
        if compatible_standby:
            shared_svcs = sorted(set(compatible_standby.service_types) & set(congested.service_types))
            svc_label = ", ".join(shared_svcs) if shared_svcs else ", ".join(compatible_standby.service_types)
            recommendations.append(
                OptimizationRecommendation(
                    id=f"rec-open-{congested.counter_code}-{compatible_standby.counter_code}",
                    action_type="activate_counter",
                    severity="Critical" if congested.compatible_waiting_count >= 10 else "High",
                    title=f"High Congestion at {congested.counter_code}",
                    message=(
                        f"Counter {congested.counter_code} has {congested.compatible_waiting_count} waiting visitors. "
                        f"Consider activating Counter {compatible_standby.counter_code} ({svc_label})."
                    ),
                    target_counter_id=compatible_standby.counter_id,
                    target_counter_code=compatible_standby.counter_code,
                    service_code=shared_svcs[0] if shared_svcs else None,
                    requires_confirmation=True,
                )
            )
        else:
            recommendations.append(
                OptimizationRecommendation(
                    id=f"rec-cong-{congested.counter_code}",
                    action_type="rebalance_notice",
                    severity="High",
                    title=f"Sustained Load on {congested.counter_code}",
                    message=(
                        f"Counter {congested.counter_code} has {congested.compatible_waiting_count} waiting visitors "
                        f"({congested.utilization_pct}% utilization). Provision an additional compatible counter."
                    ),
                    target_counter_id=congested.counter_id,
                    target_counter_code=congested.counter_code,
                    requires_confirmation=True,
                )
            )

    # 2. Standby counters with waiting demand even before threshold breach
    if not congested_counters and standby_counters and waiting_total > 0:
        for sb in standby_counters:
            if sb.compatible_waiting_count >= 2 or congestion_level in ("High", "Critical"):
                recommendations.append(
                    OptimizationRecommendation(
                        id=f"rec-standby-{sb.counter_code}",
                        action_type="activate_counter",
                        severity="Medium" if congestion_level in ("Low", "Medium") else congestion_level,
                        title=f"Inactive Standby Counter {sb.counter_code}",
                        message=(
                            f"Counter {sb.counter_code} is {sb.status} while {sb.compatible_waiting_count} compatible "
                            f"visitors wait ({', '.join(sb.service_types)}). Consider activating {sb.counter_code}."
                        ),
                        target_counter_id=sb.counter_id,
                        target_counter_code=sb.counter_code,
                        service_code=sb.service_types[0] if sb.service_types else None,
                        requires_confirmation=True,
                    )
                )

    # 3. Compatible visitor distribution to idle online counters
    for prop in proposals:
        recommendations.append(
            OptimizationRecommendation(
                id=f"rec-assign-{prop.token_id}-{prop.recommended_counter_code}",
                action_type="assign_compatible_token",
                severity="High" if prop.priority in ("emergency", "priority") else "Medium",
                title=f"Route {prop.token_id} to Idle Counter {prop.recommended_counter_code}",
                message=(
                    f"Counter {prop.recommended_counter_code} is idle and compatible with {prop.service_category}. "
                    f"Confirm to call {prop.token_id} ({prop.visitor_name}, {prop.priority})."
                ),
                target_counter_id=prop.recommended_counter_id,
                target_counter_code=prop.recommended_counter_code,
                target_token_id=prop.token_id,
                service_code=prop.service_code,
                requires_confirmation=True,
            )
        )

    # 4. Unusually long waiting time warnings
    for lw in long_wait_alerts[:3]:
        if lw.priority == "standard":
            recommendations.append(
                OptimizationRecommendation(
                    id=f"rec-longwait-{lw.token_id}",
                    action_type="prioritize_long_wait",
                    severity=lw.severity,
                    title=f"Unusually Long Wait: {lw.token_id}",
                    message=(
                        f"Token {lw.token_id} ({lw.service_category}) projected wait {lw.estimated_wait_min}m "
                        f"exceeds {lw.sla_target_min}m SLA by {lw.excess_min}m. Consider elevating priority."
                    ),
                    target_token_id=lw.token_id,
                    service_code=lw.service_code,
                    requires_confirmation=True,
                )
            )

    return recommendations


def apply_admin_recommendation(
    db: Session,
    venue_id: str,
    payload: ApplyRecommendationRequest,
) -> ApplyRecommendationResponse:
    """Execute an administrator-confirmed optimization action while preserving priority & compatibility."""
    action = payload.action_type

    if action == "activate_counter":
        if not payload.target_counter_id:
            raise HTTPException(status_code=400, detail="target_counter_id is required.")
        counter = (
            db.query(Counter)
            .filter(Counter.id == payload.target_counter_id, Counter.venue_id == venue_id)
            .first()
        )
        if counter is None:
            raise HTTPException(status_code=404, detail="Target counter not found.")

        counter.status = "online"
        db.commit()
        db.refresh(counter)

        msg = f"Administrator confirmed: Counter {counter.code} activated online."
        if payload.call_next_after_activate and counter.current_token_id is None:
            try:
                _cnt, called_tok = call_next_token_for_counter(
                    db, counter.id, service_category=payload.service_code
                )
                msg = (
                    f"Counter {counter.code} activated and called next compatible token "
                    f"{called_tok.tokenNumber if hasattr(called_tok, 'tokenNumber') else called_tok.token_id}."
                )
            except HTTPException:
                pass

    elif action == "assign_compatible_token":
        if not payload.target_counter_id:
            raise HTTPException(status_code=400, detail="target_counter_id is required.")
        counter = (
            db.query(Counter)
            .filter(Counter.id == payload.target_counter_id, Counter.venue_id == venue_id)
            .first()
        )
        if counter is None:
            raise HTTPException(status_code=404, detail="Target counter not found.")
        if counter.status != "online":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Counter {counter.code} is {counter.status}. Activate it first.",
            )

        supported_services = set(parse_counter_services(counter))

        if payload.target_token_id:
            tok = get_token_by_identifier(db, payload.target_token_id)
            if tok.venue_id != venue_id or tok.status != "Waiting":
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Token {tok.token_id} is no longer Waiting.",
                )
            if tok.service_code.upper() not in supported_services:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=(
                        f"Service incompatibility: Counter {counter.code} ({', '.join(sorted(supported_services))}) "
                        f"cannot serve {tok.service_category} ({tok.service_code})."
                    ),
                )

            # Respect priority rules: ensure no higher-priority Waiting token for the same compatible service is bypassed
            higher_priority_exists = (
                db.query(Token)
                .filter(
                    Token.venue_id == venue_id,
                    Token.status == "Waiting",
                    Token.service_code == tok.service_code,
                )
                .all()
            )
            max_rank = max(
                (PRIORITY_RANK.get(other.priority, 1) for other in higher_priority_exists),
                default=1,
            )
            if PRIORITY_RANK.get(tok.priority, 1) < max_rank:
                # Call highest-priority token in that service category instead of bypassing priority
                _cnt, called_tok = call_next_token_for_counter(
                    db, counter.id, service_category=tok.service_code
                )
                msg = (
                    f"Priority rule preserved: called highest-priority {called_tok.token_id} "
                    f"to compatible Counter {counter.code}."
                )
            else:
                updated = update_token_status(
                    db,
                    tok.token_id,
                    TokenStatusUpdateRequest(status="Called", counter_id=counter.id),
                )
                msg = (
                    f"Assigned {updated.token_id} ({updated.service_category}) "
                    f"to compatible Counter {counter.code}."
                )
        else:
            _cnt, called_tok = call_next_token_for_counter(
                db, counter.id, service_category=payload.service_code
            )
            msg = f"Called {called_tok.token_id} to compatible Counter {counter.code}."

    elif action == "prioritize_long_wait":
        if not payload.target_token_id:
            raise HTTPException(status_code=400, detail="target_token_id is required.")
        tok = get_token_by_identifier(db, payload.target_token_id)
        if tok.status != "Waiting":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Token {tok.token_id} is {tok.status} and cannot be prioritized.",
            )
        next_priority = "emergency" if tok.priority == "priority" else "priority"
        updated = update_token_fields(
            db, tok.token_id, TokenUpdateRequest(priority=next_priority)
        )
        msg = f"Elevated {updated.token_id} to {next_priority.upper()} priority (Queue #{updated.queue_position})."

    else:
        msg = "Recommendation acknowledged by administrator."

    refreshed = generate_optimization_report(db, venue_id)
    return ApplyRecommendationResponse(applied=True, message=msg, report=refreshed)
