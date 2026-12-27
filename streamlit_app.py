import asyncio
import html
import os
from pathlib import Path
import sys
from typing import Any, Callable, Coroutine, Optional, TypeVar

import pandas as pd
import streamlit as st

PROJECT_ROOT = Path(__file__).resolve().parent
BACKEND_DIR = PROJECT_ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))


def _load_secrets_into_env() -> None:
    """Propagate optional Streamlit Cloud secrets into env before loading SmartQ Settings."""
    try:
        for key in ("GEMINI_API_KEY", "GEMINI_MODEL", "DATABASE_URL", "AUTH_SECRET_KEY"):
            if key in st.secrets and key not in os.environ:
                os.environ[key] = str(st.secrets[key])
    except Exception:
        pass


_load_secrets_into_env()

from fastapi import HTTPException  # noqa: E402
from app.core.config import settings  # noqa: E402
from app.db.database import Base, SessionLocal, engine, ensure_schema_migrations  # noqa: E402
from app.db.seed import seed_initial_data  # noqa: E402
from app.models.counter import Counter  # noqa: E402
from app.models.token import Token  # noqa: E402
from app.models.venue import Venue  # noqa: E402
from app.schemas.counter import CounterStatusUpdateRequest  # noqa: E402
from app.schemas.optimization import ApplyRecommendationRequest  # noqa: E402
from app.schemas.telemetry import ManualSensorActionRequest  # noqa: E402
from app.schemas.token import (  # noqa: E402
    SERVICE_CATEGORY_CATALOG,
    TokenCreateRequest,
)
from app.services.ai_service import (  # noqa: E402
    generate_operations_insights,
    generate_visitor_support_reply,
    get_ai_integration_status,
)
from app.services.analytics_service import (  # noqa: E402
    build_analytics_dashboard,
    generate_analytics_csv_report,
)
from app.services.iot_simulator_service import (  # noqa: E402
    apply_manual_sensor_action,
    list_venue_nodes,
    list_venue_sensor_logs,
    simulate_tick_for_venue,
)
from app.services.ml_inference_service import (  # noqa: E402
    get_ml_model_status,
    predict_wait_for_venue,
)
from app.services.notification_service import get_token_tracking_snapshot  # noqa: E402
from app.services.queue_service import (  # noqa: E402
    call_next_token_for_counter,
    complete_counter_current_token,
    create_token,
    get_service_queues_snapshot,
    list_tokens_for_venue,
    recall_counter_token,
    skip_counter_current_token,
)
from app.services.routing_service import (  # noqa: E402
    apply_admin_recommendation,
    generate_optimization_report,
)


T = TypeVar("T")


def _run_async(coro: Coroutine[Any, Any, T]) -> T:
    try:
        return asyncio.run(coro)
    except RuntimeError:
        loop = asyncio.new_event_loop()
        try:
            return loop.run_until_complete(coro)
        finally:
            loop.close()


@st.cache_resource
def _init_database() -> bool:
    Base.metadata.create_all(bind=engine)
    ensure_schema_migrations(engine)
    db = SessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()
    return True


def _with_db(fn: Callable[[Any], T]) -> T:
    db = SessionLocal()
    try:
        return fn(db)
    finally:
        db.close()


def _safe_action(action: Callable[[], T], success_msg: Optional[str] = None) -> Optional[T]:
    try:
        result = action()
        if success_msg:
            st.toast(success_msg)
        return result
    except HTTPException as exc:
        st.error(str(exc.detail))
    except Exception as exc:
        st.error(str(exc))
    return None


def _render_overview(venue_id: str, venue: Venue) -> None:
    def load_overview(db):
        counters = db.query(Counter).filter(Counter.venue_id == venue_id).all()
        queues = get_service_queues_snapshot(db, venue_id)
        nodes = list_venue_nodes(db, venue_id)
        opt = generate_optimization_report(db, venue_id)
        pred = predict_wait_for_venue(db, venue_id=venue_id)
        dash = build_analytics_dashboard(db, venue_id, "today", None, None)
        return counters, queues, nodes, opt, pred, dash

    counters, queues, nodes, opt, pred, dash = _with_db(load_overview)

    serving_tokens = [tok for q in queues for tok in q.currently_serving]
    primary_serving = serving_tokens[0].token_id if serving_tokens else "Idle"
    primary_counter = serving_tokens[0].counter_code if serving_tokens else "No active call"
    net_occupancy = sum(max(0, n.net_occupancy) for n in nodes)
    online_nodes = sum(1 for n in nodes if n.status == "Online")

    c1, c2, c3, c4, c5, c6 = st.columns(6)
    c1.metric("Visitors Today", venue.total_visitors_today, f"vs {venue.yesterday_visitors} yday")
    c2.metric("Currently Waiting", opt.waiting_total, "Active tickets")
    c3.metric("Currently Serving", primary_serving, str(primary_counter))
    c4.metric(
        "ML Predicted Wait",
        f"{pred.predicted_wait_min:.1f} min",
        f"{pred.confidence_pct}% conf. (±{pred.uncertainty_margin_min:.1f}m)",
    )
    c5.metric("Active Counters", f"{opt.online_counters}/{opt.total_counters}")
    c6.metric("Congestion Tier", opt.congestion_level, f"Occ {net_occupancy} ({online_nodes}/{len(nodes)} IoT)")

    st.divider()
    left, right = st.columns([1.4, 1])

    with left:
        st.subheader("Service Category Queues (Live)")
        q_rows = [
            {
                "Code": q.service_code,
                "Service Category": q.service_category,
                "Waiting": q.waiting_count,
                "Active Desks": q.active_counters_count,
                "Est. Wait (min)": round(q.average_wait_min, 1),
                "Currently Serving": ", ".join(
                    f"{t.token_id} ({t.counter_code})" for t in q.currently_serving
                )
                or "Available",
            }
            for q in queues
        ]
        st.dataframe(pd.DataFrame(q_rows), width="stretch", hide_index=True)

        if dash.peak_visiting_hours:
            st.subheader("Hourly Arrivals vs IR Gate Entries")
            hourly_df = pd.DataFrame(
                [
                    {
                        "Hour": h.label,
                        "Digital Tokens": h.visitors,
                        "IR Entries": h.ir_entries,
                    }
                    for h in dash.peak_visiting_hours
                ]
            ).set_index("Hour")
            st.bar_chart(hourly_df, width="stretch")

    with right:
        st.subheader("Optimization Engine (Admin Confirmation Required)")
        if not opt.recommendations:
            st.success("Queues are balanced; no immediate counter actions needed.")
        else:
            for rec in opt.recommendations:
                with st.container(border=True):
                    st.markdown(f"**[{rec.severity}] {rec.title}**")
                    st.caption(rec.message)
                    if st.button(f"Confirm & Apply ({rec.action_type})", key=f"apply-{rec.id}"):
                        res = _safe_action(
                            lambda r=rec: _with_db(
                                lambda db: apply_admin_recommendation(
                                    db,
                                    venue_id,
                                    ApplyRecommendationRequest(
                                        action_type=r.action_type,
                                        target_counter_id=r.target_counter_id,
                                        target_token_id=r.target_token_id,
                                        service_code=r.service_code,
                                    ),
                                )
                            )
                        )
                        if res:
                            st.toast(res.message)
                            st.rerun()

        st.subheader("Physical Zone Occupancy")
        for n in nodes:
            pct = max(0, min(100, int(n.queue_density_pct)))
            st.markdown(f"**{n.zone_name}** (`{n.device_id}`) — `{n.status}` · {n.net_occupancy} ppl")
            st.progress(pct / 100.0, text=f"Density {pct}% · Ultrasonic {n.ultrasonic_distance_cm:.1f} cm")


def _render_queue_and_counters(venue_id: str) -> None:
    st.subheader("Real-Time Queue Engine & Counter Desks")
    counters, tokens = _with_db(
        lambda db: (
            db.query(Counter).filter(Counter.venue_id == venue_id).order_by(Counter.code.asc()).all(),
            list_tokens_for_venue(db, venue_id=venue_id),
        )
    )

    cols = st.columns(min(3, max(1, len(counters))))
    for idx, cnt in enumerate(counters):
        with cols[idx % len(cols)]:
            with st.container(border=True):
                st.markdown(f"### {cnt.code} · {cnt.name}")
                st.caption(f"Operator: {cnt.operator_name} · Status: **{cnt.status.upper()}**")
                st.metric("Current Token", cnt.current_token_number or "Idle", f"Served: {cnt.served_today}")

                b1, b2 = st.columns(2)
                if b1.button("Call Next", key=f"call-{cnt.id}", width="stretch"):
                    res = _safe_action(lambda cid=cnt.id: _with_db(lambda db: call_next_token_for_counter(db, cid)))
                    if res:
                        st.toast(f"Called {res[1].token_id} to {cnt.code}")
                        st.rerun()
                if b2.button("Recall", key=f"recall-{cnt.id}", width="stretch"):
                    res = _safe_action(lambda cid=cnt.id: _with_db(lambda db: recall_counter_token(db, cid)))
                    if res:
                        st.toast(f"Recalled {res.token_id} at {cnt.code}")
                        st.rerun()

                b3, b4 = st.columns(2)
                if b3.button("Complete", key=f"comp-{cnt.id}", width="stretch"):
                    res = _safe_action(lambda cid=cnt.id: _with_db(lambda db: complete_counter_current_token(db, cid)))
                    if res:
                        st.toast(f"Completed at {cnt.code}")
                        st.rerun()
                if b4.button("Skip", key=f"skip-{cnt.id}", width="stretch"):
                    res = _safe_action(lambda cid=cnt.id: _with_db(lambda db: skip_counter_current_token(db, cid)))
                    if res:
                        st.toast(f"Skipped at {cnt.code}")
                        st.rerun()

                new_status = st.selectbox(
                    "Desk State",
                    ["online", "paused", "offline"],
                    index=["online", "paused", "offline"].index(cnt.status)
                    if cnt.status in ("online", "paused", "offline")
                    else 0,
                    key=f"status-sel-{cnt.id}",
                )
                if new_status != cnt.status:
                    def _update_cnt(cid=cnt.id, st_val=new_status):
                        def _fn(db):
                            row = db.query(Counter).filter(Counter.id == cid).first()
                            if row:
                                validated = CounterStatusUpdateRequest(status=st_val)  # type: ignore[arg-type]
                                row.status = validated.status
                                db.commit()
                        _with_db(_fn)
                    _safe_action(_update_cnt, f"Updated {cnt.code} to {new_status}")
                    st.rerun()

    st.divider()
    st.subheader("Active Waiting & Serving Tokens")
    active_rows = [
        {
            "Token ID": t.token_id,
            "Visitor": t.visitor_name,
            "Category": t.service_category,
            "Priority": t.priority.upper(),
            "Status": t.status,
            "Position": f"#{t.queue_position}" if t.queue_position > 0 else "Active",
            "Est. Wait (min)": round(t.estimated_wait_min, 1),
            "Counter": t.counter_code or "Unassigned",
        }
        for t in tokens
        if t.status in ("Waiting", "Called", "Serving")
    ]
    if active_rows:
        st.dataframe(pd.DataFrame(active_rows), width="stretch", hide_index=True)
    else:
        st.info("No active Waiting/Serving tokens in this venue right now.")


def _render_kiosk(venue_id: str, venue: Venue) -> None:
    st.subheader("Digital Token Generation & Printable Receipt")
    left, right = st.columns([1.1, 1])

    with left:
        with st.form("smartq-kiosk-form", clear_on_submit=True):
            visitor_name = st.text_input("Visitor Full Name", placeholder="e.g., Aarav Sharma")
            phone_masked = st.text_input("Mobile / Reference (Optional)", value="Walk-in / Kiosk")
            service_category = st.selectbox(
                "Service Category",
                list(SERVICE_CATEGORY_CATALOG.keys()),
            )
            priority = st.selectbox("Priority Tier", ["standard", "priority", "emergency"])
            notes = st.text_area("Notes (Optional)", height=70)
            submitted = st.form_submit_button("Generate Digital Token", type="primary")

            if submitted:
                if not visitor_name.strip():
                    st.warning("Please enter the visitor's name.")
                else:
                    created = _safe_action(
                        lambda: _with_db(
                            lambda db: create_token(
                                db,
                                TokenCreateRequest(
                                    venue_id=venue_id,
                                    visitor_name=visitor_name.strip(),
                                    phone_masked=phone_masked.strip() or "Walk-in / Kiosk",
                                    service_category=service_category,
                                    priority=priority,  # type: ignore[arg-type]
                                    source="kiosk",
                                    notes=notes.strip() or None,
                                ),
                            )
                        )
                    )
                    if created:
                        st.session_state["last_kiosk_token"] = created.model_dump()
                        st.success(f"Generated Token **{created.token_id}** (Queue #{created.queue_position})")

    with right:
        last_tok = st.session_state.get("last_kiosk_token")
        if last_tok:
            with st.container(border=True):
                st.markdown(f"### Digital Receipt · `{last_tok['token_id']}`")
                st.write(f"**Venue:** {venue.name}")
                st.write(f"**Visitor:** {last_tok['visitor_name']}")
                st.write(f"**Category:** {last_tok['service_category']}")
                st.write(f"**Priority:** {str(last_tok['priority']).upper()}")
                st.write(f"**Queue Position:** #{last_tok['queue_position']}")
                st.write(f"**Estimated Wait:** ~{last_tok['estimated_wait_min']:.1f} min")
                st.write(f"**Status:** {last_tok['status']}")

                receipt_html = (
                    "<html><body style='font-family:sans-serif;padding:24px'>"
                    f"<h2>SmartQ Token Receipt: {html.escape(str(last_tok['token_id']))}</h2>"
                    f"<p><strong>Venue:</strong> {html.escape(venue.name)}</p>"
                    f"<p><strong>Visitor:</strong> {html.escape(str(last_tok['visitor_name']))}</p>"
                    f"<p><strong>Category:</strong> {html.escape(str(last_tok['service_category']))}</p>"
                    f"<p><strong>Queue Position:</strong> #{last_tok['queue_position']}</p>"
                    f"<p><strong>Estimated Wait:</strong> ~{last_tok['estimated_wait_min']:.1f} min</p>"
                    "</body></html>"
                )
                st.download_button(
                    "Download Printable Receipt (.html)",
                    data=receipt_html,
                    file_name=f"smartq-receipt-{last_tok['token_id']}.html",
                    mime="text/html",
                )
        else:
            st.info("Submit the kiosk form to generate a unique token and digital receipt.")


def _render_tracker_and_support(venue_id: str) -> None:
    st.subheader("Live Visitor Token Tracker & AI Support Concierge")
    tokens = _with_db(lambda db: list_tokens_for_venue(db, venue_id=venue_id))
    default_tok = tokens[0].token_id if tokens else "GEN-101"
    token_query = st.text_input("Enter Token ID to Track", value=default_tok).strip().upper()

    if token_query:
        snap = _safe_action(lambda: _with_db(lambda db: get_token_tracking_snapshot(db, token_query)))
        if snap:
            c1, c2, c3, c4 = st.columns(4)
            c1.metric("Token Status", snap.token.status)
            c2.metric("Queue Position", f"#{snap.token.queue_position}" if snap.token.queue_position else "—")
            c3.metric("People Ahead", snap.people_ahead)
            c4.metric("Est. Wait", f"~{snap.token.estimated_wait_min:.1f} min")

            if snap.turn_approaching:
                st.warning(f"Turn Approaching for {snap.token.token_id}! Please move near the service counter.")
            if snap.notifications:
                st.markdown("**Persisted Notifications**")
                for n in snap.notifications[:5]:
                    st.info(f"**{n.title}** — {n.message}")

    st.divider()
    st.markdown("### Visitor Support AI Assistant")
    ai_status = get_ai_integration_status()
    st.caption(ai_status.note)
    visitor_q = st.text_input(
        "Ask about queue speed, waiting area crowd, or your token",
        placeholder="Which service category is fastest right now?",
    )
    if st.button("Ask Visitor Concierge", type="primary") and visitor_q.strip():
        reply = _safe_action(
            lambda: _with_db(
                lambda db: _run_async(
                    generate_visitor_support_reply(
                        db,
                        venue_id=venue_id,
                        question=visitor_q.strip(),
                        token_id=token_query or None,
                        history=[],
                    )
                )
            )
        )
        if reply:
            st.markdown(reply.answer)
            st.caption(f"Provider: `{reply.provider}` ({reply.model})")


def _render_lobby_tv(venue_id: str, venue: Venue) -> None:
    st.subheader(f"Public Lobby TV Board — {venue.name}")
    queues = _with_db(lambda db: get_service_queues_snapshot(db, venue_id))
    tokens = _with_db(lambda db: list_tokens_for_venue(db, venue_id=venue_id))

    serving = [t for t in tokens if t.status in ("Called", "Serving")]
    waiting = sorted(
        [t for t in tokens if t.status == "Waiting"],
        key=lambda x: (x.queue_position or 999),
    )
    completed = [t for t in tokens if t.status == "Completed"][:5]

    top_a, top_b = st.columns([1.2, 1])
    with top_a:
        st.markdown("### Now Serving")
        if not serving:
            st.info("Counters are ready for the next token call.")
        for t in serving:
            st.success(f"## {t.token_id}  →  **{t.counter_code or 'Desk'}** ({t.service_category})")

    with top_b:
        st.markdown("### Next 5 Upcoming Tokens")
        if not waiting:
            st.write("No visitors waiting.")
        for t in waiting[:5]:
            st.write(f"**{t.token_id}** — {t.service_category} (~{t.estimated_wait_min:.0f} min)")

        total_w = sum(q.waiting_count for q in queues)
        avg_w = round(sum(t.estimated_wait_min for t in waiting) / max(1, len(waiting)), 1) if waiting else 0.0
        st.metric("Total Waiting / Avg Wait", f"{total_w} waiting", f"~{avg_w} min est.")

    if completed:
        st.caption("Recently Completed: " + ", ".join(t.token_id for t in completed))


def _render_iot_monitor(venue_id: str) -> None:
    st.subheader("IoT Device Monitoring (Virtual Simulation Mode)")
    st.info(
        "Running in **Virtual IoT Simulation Mode** on Streamlit Cloud. Physical ESP32 + Dual IR "
        "+ HC-SR04 hardware requires a reachable local MQTT broker (`1883`) as documented in `iot/esp32/HARDWARE_SETUP.md`."
    )

    c1, c2 = st.columns([1, 3])
    if c1.button("Run Simulation Tick", type="primary"):
        _safe_action(lambda: _with_db(lambda db: simulate_tick_for_venue(db, venue_id)), "Simulated IR tick recorded")
        st.rerun()

    nodes, logs = _with_db(lambda db: (list_venue_nodes(db, venue_id), list_venue_sensor_logs(db, venue_id, 20)))

    for n in nodes:
        with st.container(border=True):
            st.markdown(f"**{n.device_id}** · {n.zone_name} · `{n.status}` · `{n.source_mode.upper()}`")
            m1, m2, m3, m4 = st.columns(4)
            m1.metric("Occupancy", n.net_occupancy)
            m2.metric("Entries / Exits", f"+{n.ir_in_count} / -{n.ir_out_count}")
            m3.metric("Ultrasonic", f"{n.ultrasonic_distance_cm:.1f} cm")
            m4.metric("Queue Density", f"{n.queue_density_pct}%")

            a1, a2, a3, a4 = st.columns(4)
            if a1.button("+1 Entry", key=f"in-{n.device_id}"):
                _safe_action(lambda did=n.device_id: _with_db(lambda db: apply_manual_sensor_action(db, did, ManualSensorActionRequest(action="entry", count=1))))
                st.rerun()
            if a2.button("-1 Exit", key=f"out-{n.device_id}"):
                _safe_action(lambda did=n.device_id: _with_db(lambda db: apply_manual_sensor_action(db, did, ManualSensorActionRequest(action="exit", count=1))))
                st.rerun()
            if a3.button("Simulate Surge", key=f"surge-{n.device_id}"):
                _safe_action(lambda did=n.device_id: _with_db(lambda db: apply_manual_sensor_action(db, did, ManualSensorActionRequest(action="surge", count=15))))
                st.rerun()
            if a4.button("Reset Baseline", key=f"rst-{n.device_id}"):
                _safe_action(lambda did=n.device_id: _with_db(lambda db: apply_manual_sensor_action(db, did, ManualSensorActionRequest(action="reset"))))
                st.rerun()

    if logs:
        st.subheader("Recent Sensor Telemetry Log")
        st.dataframe(
            pd.DataFrame(
                [
                    {
                        "Device": l.device_id,
                        "Event": l.event_type,
                        "In/Out": f"+{l.in_delta}/-{l.out_delta}",
                        "Occ": l.occupancy_after,
                        "Density %": l.queue_density_pct,
                        "Message": l.message or "",
                    }
                    for l in logs
                ]
            ),
            width="stretch",
            hide_index=True,
        )


def _render_analytics_ml_ai(venue_id: str) -> None:
    st.subheader("Analytics, Scikit-Learn Wait Predictor & AI Copilot")
    range_preset = st.selectbox("Reporting Window", ["today", "7d", "30d"], index=1)

    dash, ml_status, csv_data = _with_db(
        lambda db: (
            build_analytics_dashboard(db, venue_id, range_preset, None, None),  # type: ignore[arg-type]
            get_ml_model_status(db),
            generate_analytics_csv_report(db, venue_id, range_preset, None, None),  # type: ignore[arg-type]
        )
    )

    k1, k2, k3, k4 = st.columns(4)
    k1.metric("Visitors in Range", dash.total_visitors_in_range, f"Peak: {dash.peak_hour_label}")
    k2.metric("Avg Wait / Service", f"{dash.average_wait_min:.1f}m", f"Service {dash.average_service_min:.1f}m")
    k3.metric("Completed / Cancelled", f"{dash.completed_tokens} / {dash.cancelled_tokens}", f"SLA {dash.sla_compliance_pct:.1f}%")
    k4.metric(
        "ML Status",
        ml_status.model_maturity.upper(),
        f"MAE {ml_status.mae_minutes}m · R² {ml_status.r2_score}",
    )

    st.download_button(
        "Download Analytics CSV Report",
        data=csv_data,
        file_name=f"smartq-analytics-{venue_id}-{range_preset}.csv",
        mime="text/csv",
    )

    if dash.visitors_per_day:
        st.markdown("**Visitors Trend**")
        v_df = pd.DataFrame(
            [{"Date": d.label, "Visitors": d.visitors, "Completed": d.completed} for d in dash.visitors_per_day]
        ).set_index("Date")
        st.line_chart(v_df, width="stretch")

    st.divider()
    col_ml, col_ai = st.columns(2)

    with col_ml:
        st.markdown("### Interactive ML What-If Wait Predictor")
        if ml_status.is_experimental:
            st.warning(
                f"Experimental Mode ({ml_status.real_samples_count}/{ml_status.min_real_samples_required} real logs) — "
                "blending queueing baseline with Scikit-learn regressor."
            )
        p_wait = st.slider("People Waiting", 0, 80, 14)
        p_cnt = st.slider("Active Counters", 1, 10, 2)
        p_svc = st.slider("Avg Service Time (min)", 2.0, 20.0, 5.5, 0.5)
        if st.button("Predict Wait Time"):
            res = _with_db(
                lambda db: predict_wait_for_venue(
                    db,
                    venue_id=venue_id,
                    people_waiting=p_wait,
                    active_counters=p_cnt,
                    avg_service_time_min=p_svc,
                    current_queue_length=p_wait,
                )
            )
            st.success(
                f"Predicted Wait: **{res.predicted_wait_min:.1f} min** "
                f"(Range {res.confidence_interval_min[0]}–{res.confidence_interval_min[1]} min, {res.congestion_level})"
            )

    with col_ai:
        st.markdown("### AI Operations Copilot")
        ai_stat = get_ai_integration_status()
        st.caption(ai_stat.note)
        op_q = st.text_input(
            "Operational question",
            value="Summarize live bottlenecks, ML wait forecast, and counter staffing moves.",
        )
        if st.button("Analyze Operations", type="primary") and op_q.strip():
            ans = _safe_action(
                lambda: _with_db(
                    lambda db: _run_async(
                        generate_operations_insights(
                            db,
                            venue_id=venue_id,
                            question=op_q.strip(),
                            focus="general",
                            history=[],
                        )
                    )
                )
            )
            if ans:
                st.markdown(ans.answer)
                st.caption(f"Provider: `{ans.provider}` ({ans.model}) · Gemini model: `{settings.GEMINI_MODEL}`")


def main() -> None:
    st.set_page_config(
        page_title="SmartQ — IoT & AI Queue Management",
        page_icon="🎯",
        layout="wide",
    )
    _init_database()

    with st.sidebar:
        st.markdown("## SmartQ Cloud Console")
        st.caption("IoT-Enabled Intelligent Queue Management")

        venues = _with_db(lambda db: db.query(Venue).order_by(Venue.created_at.asc()).all())
        venue_map = {v.short_name: v for v in venues}
        selected_name = st.selectbox("Active Venue", list(venue_map.keys()))
        active_venue = venue_map[selected_name]

        page = st.radio(
            "Navigation",
            [
                "Operations Overview",
                "Queue & Counter Desks",
                "Token Kiosk & Receipt",
                "Visitor Tracker & AI",
                "Public Lobby TV",
                "IoT Device Monitor",
                "Analytics, ML & AI Copilot",
            ],
        )

        st.divider()
        st.caption("Simulation Mode active on Streamlit Cloud. Full React + FastAPI WebSocket SaaS UI runs locally or via Docker.")

    st.title(f"SmartQ · {active_venue.short_name}")
    st.caption(f"{active_venue.name} · {active_venue.location} · Target SLA ≤ {active_venue.sla_wait_minutes} min")

    if page == "Operations Overview":
        _render_overview(active_venue.id, active_venue)
    elif page == "Queue & Counter Desks":
        _render_queue_and_counters(active_venue.id)
    elif page == "Token Kiosk & Receipt":
        _render_kiosk(active_venue.id, active_venue)
    elif page == "Visitor Tracker & AI":
        _render_tracker_and_support(active_venue.id)
    elif page == "Public Lobby TV":
        _render_lobby_tv(active_venue.id, active_venue)
    elif page == "IoT Device Monitor":
        _render_iot_monitor(active_venue.id)
    else:
        _render_analytics_ml_ai(active_venue.id)


if __name__ == "__main__":
    main()
