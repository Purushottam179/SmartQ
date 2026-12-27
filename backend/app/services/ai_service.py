import json
from typing import Any, Dict, List, Optional, Tuple

from fastapi import HTTPException
import httpx
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.logging import logger
from app.models.counter import Counter
from app.models.sensor_event import SensorEvent
from app.models.token import Token
from app.models.venue import Venue
from app.schemas.ai import (
    AIChatMessage,
    AIChatResponse,
    AIContextSnapshot,
    AIFocusLiteral,
    AIStatusResponse,
)
from app.schemas.token import TokenResponse
from app.services.ml_inference_service import predict_wait_for_venue
from app.services.queue_service import (
    compute_queue_positions,
    get_service_queues_snapshot,
    get_token_by_identifier,
    serialize_token,
)
from app.services.routing_service import generate_optimization_report
from app.utils.time_utils import utc_now

GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models"

OPERATIONS_PROMPTS = [
    "Which service lanes have bottlenecks right now and which standby desk should open?",
    "Summarize current ML wait forecast vs SLA and physical IoT lobby occupancy.",
    "Draft a concise shift handover brief covering priority queue load and counter efficiency.",
]

VISITOR_PROMPTS = [
    "Which service category is fastest right now?",
    "How does Priority Service work and what counters handle it?",
    "Is the waiting lobby crowded right now?",
]


def get_ai_integration_status() -> AIStatusResponse:
    """Report non-secret Gemini LLM API integration configuration status."""
    configured = bool((settings.GEMINI_API_KEY or "").strip())
    return AIStatusResponse(
        configured=configured,
        provider="gemini" if configured else "local_fallback",
        model=settings.GEMINI_MODEL,
        endpoint_ready=configured,
        capabilities=["operations_insights", "visitor_support", "db_context_grounding"],
        note=(
            f"Google Gemini API active ({settings.GEMINI_MODEL})."
            if configured
            else "GEMINI_API_KEY is not set; using SmartQ deterministic DB-grounded fallback."
        ),
    )


def _load_venue_context(
    db: Session,
    venue_id: str,
    *,
    include_internal: bool,
    token_id: Optional[str] = None,
) -> Tuple[Venue, AIContextSnapshot, Dict[str, Any], Optional[TokenResponse]]:
    venue = db.query(Venue).filter(Venue.id == venue_id).first()
    if venue is None:
        raise HTTPException(status_code=404, detail="Venue not found.")

    counters = db.query(Counter).filter(Counter.venue_id == venue_id).all()
    sensors = db.query(SensorEvent).filter(SensorEvent.venue_id == venue_id).all()
    service_queues = get_service_queues_snapshot(db, venue_id)
    ml_pred = predict_wait_for_venue(db, venue_id=venue_id)
    opt_report = generate_optimization_report(db, venue_id)

    waiting_count = sum(q.waiting_count for q in service_queues)
    online_counters = sum(1 for c in counters if c.status == "online")
    net_occupancy = sum(max(0, s.net_occupancy) for s in sensors)

    tracked_token: Optional[TokenResponse] = None
    if token_id and token_id.strip():
        try:
            tok_orm = get_token_by_identifier(db, token_id.strip())
        except HTTPException:
            tok_orm = None
        if tok_orm is not None and tok_orm.venue_id == venue_id:
            venue_waiting = (
                db.query(Token)
                .filter(Token.venue_id == venue_id, Token.status == "Waiting")
                .all()
            )
            positions = compute_queue_positions(venue_waiting)
            tracked_token = serialize_token(tok_orm, positions)

    snapshot = AIContextSnapshot(
        venue_id=venue.id,
        venue_name=venue.short_name,
        waiting_count=waiting_count,
        active_counters=online_counters,
        total_counters=len(counters),
        predicted_wait_min=ml_pred.predicted_wait_min,
        actual_avg_wait_min=ml_pred.actual_avg_wait_min,
        congestion_level=opt_report.congestion_level,
        net_occupancy=net_occupancy,
        tracked_token_id=tracked_token.token_id if tracked_token else None,
        tracked_token_status=tracked_token.status if tracked_token else None,
    )

    queue_summary = [
        {
            "service_code": q.service_code,
            "service_category": q.service_category,
            "waiting_count": q.waiting_count,
            "active_counters_count": q.active_counters_count,
            "average_wait_min": q.average_wait_min,
            "currently_serving": [
                {
                    "token_id": t.token_id,
                    "counter_code": t.counter_code,
                    "status": t.status,
                }
                for t in q.currently_serving[:3]
            ],
        }
        for q in service_queues
    ]

    context_payload: Dict[str, Any] = {
        "venue": {
            "id": venue.id,
            "name": venue.name,
            "domain": venue.domain,
            "location": venue.location,
            "sla_wait_minutes": venue.sla_wait_minutes,
            "max_zone_capacity": venue.max_zone_capacity,
            "total_visitors_today": venue.total_visitors_today,
        },
        "ml_wait_forecast": {
            "predicted_wait_min": ml_pred.predicted_wait_min,
            "actual_avg_wait_min": ml_pred.actual_avg_wait_min,
            "confidence_interval_min": ml_pred.confidence_interval_min,
            "congestion_level": opt_report.congestion_level,
            "model_status": ml_pred.model_status,
        },
        "physical_occupancy": {
            "net_occupancy": net_occupancy,
            "capacity": venue.max_zone_capacity,
            "peak_density_pct": max((s.queue_density_pct for s in sensors), default=0),
        },
        "service_queues": queue_summary,
    }

    if tracked_token is not None:
        context_payload["tracked_token"] = {
            "token_id": tracked_token.token_id,
            "service_category": tracked_token.service_category,
            "service_code": tracked_token.service_code,
            "priority": tracked_token.priority,
            "status": tracked_token.status,
            "queue_position": tracked_token.queue_position,
            "estimated_wait_min": tracked_token.estimated_wait_min,
            "counter_code": tracked_token.counter_code,
            "stage": tracked_token.stage,
            "total_stages": tracked_token.total_stages,
        }

    if include_internal:
        context_payload["counters"] = [
            {
                "code": c.code,
                "name": c.name,
                "operator_name": c.operator_name,
                "status": c.status,
                "service_types": json.loads(c.service_types_json or "[]"),
                "current_token_number": c.current_token_number,
                "served_today": c.served_today,
                "avg_handle_min": c.avg_handle_min,
                "efficiency_pct": c.efficiency_pct,
            }
            for c in counters
        ]
        context_payload["iot_nodes"] = [
            {
                "device_id": s.device_id,
                "zone_name": s.zone_name,
                "source_mode": s.source_mode,
                "status": s.status,
                "net_occupancy": s.net_occupancy,
                "queue_density_pct": s.queue_density_pct,
                "ultrasonic_distance_cm": s.ultrasonic_distance_cm,
            }
            for s in sensors
        ]
        context_payload["optimization"] = {
            "congestion_level": opt_report.congestion_level,
            "congestion_score": opt_report.congestion_score,
            "overall_utilization_pct": opt_report.overall_utilization_pct,
            "recommendations": [
                {
                    "title": r.title,
                    "severity": r.severity,
                    "message": r.message,
                    "target_counter_code": r.target_counter_code,
                }
                for r in opt_report.recommendations[:5]
            ],
            "long_wait_alerts": [
                {
                    "token_id": lw.token_id,
                    "service_category": lw.service_category,
                    "elapsed_wait_min": lw.elapsed_wait_min,
                    "excess_min": lw.excess_min,
                }
                for lw in opt_report.long_waiting_tokens[:5]
            ],
        }

    return venue, snapshot, context_payload, tracked_token


def _build_gemini_contents(
    question: str,
    context_payload: Dict[str, Any],
    history: List[AIChatMessage],
) -> List[Dict[str, Any]]:
    contents: List[Dict[str, Any]] = []
    for msg in history[-8:]:
        gemini_role = "model" if msg.role == "assistant" else "user"
        contents.append({"role": gemini_role, "parts": [{"text": msg.content.strip()}]})

    user_prompt = (
        "Live SmartQ Ground-Truth Telemetry (JSON):\n"
        f"{json.dumps(context_payload, indent=2)}\n\n"
        f"Question: {question.strip()}"
    )
    contents.append({"role": "user", "parts": [{"text": user_prompt}]})
    return contents


async def _call_gemini_api(
    *,
    system_instruction: str,
    contents: List[Dict[str, Any]],
) -> Tuple[Optional[str], Optional[str]]:
    api_key = (settings.GEMINI_API_KEY or "").strip()
    if not api_key:
        return None, "GEMINI_API_KEY not configured on server"

    url = f"{GEMINI_API_BASE}/{settings.GEMINI_MODEL}:generateContent"
    body = {
        "system_instruction": {"parts": [{"text": system_instruction}]},
        "contents": contents,
        "generationConfig": {
            "temperature": 0.3,
            "maxOutputTokens": 650,
        },
    }
    headers = {
        "Content-Type": "application/json",
        "x-goog-api-key": api_key,
    }

    try:
        async with httpx.AsyncClient(timeout=settings.GEMINI_TIMEOUT_SECONDS) as client:
            resp = await client.post(url, json=body, headers=headers)
        if resp.status_code >= 400:
            logger.warning("Gemini API returned HTTP %s", resp.status_code)
            return None, f"Gemini API returned HTTP {resp.status_code}"

        data = resp.json()
        candidates = data.get("candidates") or []
        if not candidates:
            return None, "Gemini API returned no response candidates"

        parts = (candidates[0].get("content") or {}).get("parts") or []
        text = "".join(str(p.get("text", "")) for p in parts).strip()
        if not text:
            return None, "Gemini API returned empty text"
        return text, None
    except httpx.TimeoutException:
        return None, "Gemini API request timed out"
    except Exception as exc:
        logger.warning("Gemini API invocation failed: %s", type(exc).__name__)
        return None, f"Gemini upstream request error ({type(exc).__name__})"


def _build_operations_fallback(
    *,
    question: str,
    focus: AIFocusLiteral,
    venue: Venue,
    snapshot: AIContextSnapshot,
    context_payload: Dict[str, Any],
) -> str:
    q_lower = question.lower()
    queues = context_payload["service_queues"]
    busiest = max(queues, key=lambda q: q["waiting_count"], default=None)
    recs = context_payload.get("optimization", {}).get("recommendations", [])
    long_waits = context_payload.get("optimization", {}).get("long_wait_alerts", [])
    peak_density = context_payload["physical_occupancy"]["peak_density_pct"]
    inactive_counters = [
        c for c in context_payload.get("counters", []) if c["status"] != "online"
    ]

    lines = [
        f"**{venue.short_name} — Live Operations Briefing** ({snapshot.congestion_level} congestion)",
        f"- **Queue Load:** {snapshot.waiting_count} waiting across {snapshot.active_counters}/{snapshot.total_counters} active counters; ML forecast **{snapshot.predicted_wait_min:.1f} min** (actual avg **{snapshot.actual_avg_wait_min:.1f} min**, SLA <= {venue.sla_wait_minutes} min).",
        f"- **Physical IoT Lobby Occupancy:** {snapshot.net_occupancy}/{venue.max_zone_capacity} persons ({peak_density}% peak ultrasonic lane density).",
    ]

    if busiest and (busiest["waiting_count"] > 0 or focus == "bottlenecks" or "bottleneck" in q_lower):
        lines.append(
            f"- **Primary Queue Pressure:** {busiest['service_category']} ({busiest['service_code']}) has {busiest['waiting_count']} waiting across {busiest['active_counters_count']} desk(s) (~{busiest['average_wait_min']:.1f}m est.)."
        )

    if long_waits:
        lw_list = ", ".join(f"{x['token_id']} ({x['elapsed_wait_min']:.1f}m)" for x in long_waits[:3])
        lines.append(f"- **SLA Watch:** Elevated wait detected for {lw_list}.")

    if recs and (focus in ("general", "bottlenecks", "staffing") or any(k in q_lower for k in ("open", "desk", "counter", "staff", "recommend"))):
        lines.append("- **Recommended Actions (Requires Admin Confirmation):**")
        for rec in recs[:3]:
            lines.append(f"  - *{rec['title']}* ({rec['severity']}): {rec['message']}")
    elif inactive_counters:
        codes = ", ".join(c["code"] for c in inactive_counters)
        lines.append(f"- **Standby Capacity:** Counters currently paused/offline: {codes}.")

    if focus == "iot" or any(k in q_lower for k in ("iot", "sensor", "esp32", "occupancy", "ultrasonic", "ir")):
        iot_nodes = context_payload.get("iot_nodes", [])
        if iot_nodes:
            node_summary = "; ".join(
                f"{n['device_id']} [{n['status']}/{n['source_mode']}]: {n['net_occupancy']} occ, {n['queue_density_pct']}%"
                for n in iot_nodes[:4]
            )
            lines.append(f"- **Node Health:** {node_summary}.")

    return "\n".join(lines)


def _build_visitor_support_fallback(
    *,
    question: str,
    venue: Venue,
    snapshot: AIContextSnapshot,
    context_payload: Dict[str, Any],
    tracked_token: Optional[TokenResponse],
) -> str:
    q_lower = question.lower()
    queues = context_payload["service_queues"]
    fastest = min(
        [q for q in queues if q["active_counters_count"] > 0] or queues,
        key=lambda q: (q["average_wait_min"], q["waiting_count"]),
        default=None,
    )

    lines: List[str] = []
    if tracked_token is not None:
        counter_hint = (
            f" at **Counter {tracked_token.counter_code}**" if tracked_token.counter_code else ""
        )
        lines.append(
            f"**Token {tracked_token.token_id} ({tracked_token.service_category})**: "
            f"Status is **{tracked_token.status}**{counter_hint}, Queue Position **#{tracked_token.queue_position}**, "
            f"estimated wait **~{round(tracked_token.estimated_wait_min)} min**."
        )
        if tracked_token.status == "Called":
            lines.append("Your token is currently being called — please proceed to the counter right away.")
        elif tracked_token.status == "Waiting" and tracked_token.queue_position <= settings.TURN_APPROACHING_POSITION:
            lines.append("Your turn is approaching soon; please stay near the waiting area.")

    if "crowd" in q_lower or "busy" in q_lower or "occupancy" in q_lower or "wait" in q_lower or not lines:
        lines.append(
            f"**{venue.short_name}** currently has **{snapshot.waiting_count} waiting visitor(s)** "
            f"across **{snapshot.active_counters}** active desk(s) with **{snapshot.congestion_level}** congestion "
            f"(~{snapshot.predicted_wait_min:.1f} min typical wait, lobby occupancy {snapshot.net_occupancy}/{venue.max_zone_capacity})."
        )

    if fastest and any(k in q_lower for k in ("fast", "quick", "service", "category", "which", "kyc", "id", "bank", "doc", "priority", "support")):
        cat_lines = ", ".join(
            f"{q['service_category']} ({q['waiting_count']} waiting, ~{q['average_wait_min']:.0f}m)"
            for q in queues
        )
        lines.append(f"**Service Lanes:** {cat_lines}.")
        lines.append(
            f"Fastest active lane right now: **{fastest['service_category']}** ({fastest['waiting_count']} waiting, ~{fastest['average_wait_min']:.1f} min)."
        )

    if "priority" in q_lower:
        lines.append(
            "**Priority Services (PRI)** prioritizes seniors, medical emergencies, and assisted visitors ahead of standard queues."
        )

    return "\n\n".join(lines)


async def generate_operations_insights(
    db: Session,
    *,
    venue_id: str,
    question: str,
    focus: AIFocusLiteral,
    history: List[AIChatMessage],
) -> AIChatResponse:
    venue, snapshot, context_payload, _ = _load_venue_context(
        db, venue_id, include_internal=True
    )
    status_info = get_ai_integration_status()
    system_instruction = (
        "You are SmartQ AI Copilot, an operations analyst for an IoT-enabled intelligent queue management system. "
        "Answer ONLY using facts from the supplied live SmartQ telemetry JSON. Be concise, practical, and explicit "
        "about counter codes, service categories, wait forecasts, SLA targets, and IoT occupancy. Never claim an "
        "optimization action has already been applied; recommendations always require admin confirmation."
    )
    contents = _build_gemini_contents(
        f"[Focus: {focus}] {question}", context_payload, history
    )
    gemini_text, fallback_reason = await _call_gemini_api(
        system_instruction=system_instruction, contents=contents
    )

    if gemini_text:
        return AIChatResponse(
            answer=gemini_text,
            provider="gemini",
            model=settings.GEMINI_MODEL,
            mode="operations_insights",
            configured=status_info.configured,
            fallback_reason=None,
            generated_at=utc_now(),
            context_snapshot=snapshot,
            suggested_prompts=OPERATIONS_PROMPTS,
        )

    fallback_text = _build_operations_fallback(
        question=question,
        focus=focus,
        venue=venue,
        snapshot=snapshot,
        context_payload=context_payload,
    )
    return AIChatResponse(
        answer=fallback_text,
        provider="local_fallback",
        model="smartq-deterministic-analyst",
        mode="operations_insights",
        configured=status_info.configured,
        fallback_reason=fallback_reason,
        generated_at=utc_now(),
        context_snapshot=snapshot,
        suggested_prompts=OPERATIONS_PROMPTS,
    )


async def generate_visitor_support_reply(
    db: Session,
    *,
    venue_id: str,
    question: str,
    token_id: Optional[str],
    history: List[AIChatMessage],
) -> AIChatResponse:
    venue, snapshot, context_payload, tracked_token = _load_venue_context(
        db, venue_id, include_internal=False, token_id=token_id
    )
    status_info = get_ai_integration_status()
    system_instruction = (
        "You are SmartQ Visitor Concierge, a polite public lobby assistant helping citizens, patients, and customers "
        "understand queues, estimated wait times, service categories, and their tracked token status. Use ONLY the "
        "supplied public SmartQ venue and token context JSON. Keep replies friendly, accurate, and under 140 words."
    )
    contents = _build_gemini_contents(question, context_payload, history)
    gemini_text, fallback_reason = await _call_gemini_api(
        system_instruction=system_instruction, contents=contents
    )

    prompts = list(VISITOR_PROMPTS)
    if tracked_token is not None:
        prompts.insert(0, f"What should I know right now about my token {tracked_token.token_id}?")

    if gemini_text:
        return AIChatResponse(
            answer=gemini_text,
            provider="gemini",
            model=settings.GEMINI_MODEL,
            mode="visitor_support",
            configured=status_info.configured,
            fallback_reason=None,
            generated_at=utc_now(),
            context_snapshot=snapshot,
            suggested_prompts=prompts[:4],
        )

    fallback_text = _build_visitor_support_fallback(
        question=question,
        venue=venue,
        snapshot=snapshot,
        context_payload=context_payload,
        tracked_token=tracked_token,
    )
    return AIChatResponse(
        answer=fallback_text,
        provider="local_fallback",
        model="smartq-visitor-concierge",
        mode="visitor_support",
        configured=status_info.configured,
        fallback_reason=fallback_reason,
        generated_at=utc_now(),
        context_snapshot=snapshot,
        suggested_prompts=prompts[:4],
    )
