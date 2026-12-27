from collections import Counter as PyCounter, defaultdict
import csv
from datetime import date, datetime, time, timedelta, timezone
import io
import json
from typing import Dict, List, Optional, Tuple

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.counter import Counter
from app.models.sensor_event import SensorEvent, SensorEventLog
from app.models.service_log import ServiceLog
from app.models.token import Token
from app.models.venue import Venue
from app.schemas.analytics import (
    AnalyticsDashboardResponse,
    AnalyticsRangeLiteral,
    CategoryPerformanceMetric,
    CongestionHistoryPoint,
    CounterUtilizationMetric,
    DailyVisitorMetric,
    PeakHourMetric,
    WeeklyVisitorMetric,
)
from app.services.alert_service import classify_congestion_level, parse_venue_sla_map
from app.utils.time_utils import ensure_utc, utc_now


def resolve_date_window(
    range_preset: AnalyticsRangeLiteral,
    start_date_str: Optional[str],
    end_date_str: Optional[str],
) -> Tuple[date, date, datetime, datetime]:
    """Validate and resolve analytics date boundaries in UTC."""
    today = utc_now().date()

    if range_preset == "today":
        start_d = today
        end_d = today
    elif range_preset == "7d":
        start_d = today - timedelta(days=6)
        end_d = today
    elif range_preset == "30d":
        start_d = today - timedelta(days=29)
        end_d = today
    elif range_preset == "custom":
        if not start_date_str or not end_date_str:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Both start_date and end_date (YYYY-MM-DD) are required for custom date range.",
            )
        try:
            start_d = date.fromisoformat(start_date_str.strip())
            end_d = date.fromisoformat(end_date_str.strip())
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Dates must use ISO format YYYY-MM-DD.",
            ) from exc

        if start_d > end_d:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="start_date must be earlier than or equal to end_date.",
            )
        if (end_d - start_d).days > 365:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Custom date range cannot exceed 365 days.",
            )
    else:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Unsupported range filter '{range_preset}'.",
        )

    start_dt = datetime.combine(start_d, time.min, tzinfo=timezone.utc)
    end_dt = datetime.combine(end_d, time.max, tzinfo=timezone.utc)
    return start_d, end_d, start_dt, end_dt


def _effective_token_wait_min(tok: Token) -> Optional[float]:
    if tok.actual_wait_min is not None:
        return max(0.0, float(tok.actual_wait_min))
    if tok.called_at is not None and tok.created_at is not None:
        called = ensure_utc(tok.called_at)
        created = ensure_utc(tok.created_at)
        if called and created:
            return round(max(0.0, (called - created).total_seconds() / 60.0), 1)
    if tok.status == "Waiting":
        return float(tok.estimated_wait_min)
    return None


def _effective_token_service_min(tok: Token) -> Optional[float]:
    if tok.completed_at is not None and tok.called_at is not None:
        done = ensure_utc(tok.completed_at)
        called = ensure_utc(tok.called_at)
        if done and called and done >= called:
            return round((done - called).total_seconds() / 60.0, 1)
    return None


def build_analytics_dashboard(
    db: Session,
    venue_id: str,
    range_preset: AnalyticsRangeLiteral = "7d",
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
) -> AnalyticsDashboardResponse:
    """Compute comprehensive queue analytics directly from SQLite tables."""
    venue = db.query(Venue).filter(Venue.id == venue_id).first()
    if venue is None:
        raise HTTPException(status_code=404, detail="Venue not found.")

    start_d, end_d, start_dt, end_dt = resolve_date_window(
        range_preset, start_date, end_date
    )
    now = utc_now()
    today_d = now.date()
    week_start_dt = datetime.combine(today_d - timedelta(days=6), time.min, tzinfo=timezone.utc)
    today_start_dt = datetime.combine(today_d, time.min, tzinfo=timezone.utc)

    # Query raw persisted DB rows for the venue
    all_tokens = db.query(Token).filter(Token.venue_id == venue_id).all()
    all_logs = db.query(ServiceLog).filter(ServiceLog.venue_id == venue_id).all()
    all_sensor_logs = (
        db.query(SensorEventLog).filter(SensorEventLog.venue_id == venue_id).all()
    )
    counters = (
        db.query(Counter)
        .filter(Counter.venue_id == venue_id)
        .order_by(Counter.code.asc())
        .all()
    )
    sensors = db.query(SensorEvent).filter(SensorEvent.venue_id == venue_id).all()

    # Filter records within [start_dt, end_dt]
    tokens_in_range: List[Token] = []
    tokens_today_rows: List[Token] = []
    tokens_week_rows: List[Token] = []
    for tok in all_tokens:
        created = ensure_utc(tok.created_at) or now
        if start_dt <= created <= end_dt:
            tokens_in_range.append(tok)
        if created >= today_start_dt:
            tokens_today_rows.append(tok)
        if created >= week_start_dt:
            tokens_week_rows.append(tok)

    logs_in_range = [
        log
        for log in all_logs
        if start_dt <= (ensure_utc(log.logged_at) or now) <= end_dt
    ]
    sensor_logs_in_range = [
        sl
        for sl in all_sensor_logs
        if start_dt <= (ensure_utc(sl.recorded_at) or now) <= end_dt
    ]

    sla_map = parse_venue_sla_map(venue)

    # Status and category breakdowns across actual range tokens
    status_counts = PyCounter(t.status for t in tokens_in_range)
    category_counts = PyCounter(t.service_category for t in tokens_in_range)

    completed_count = status_counts.get("Completed", 0)
    cancelled_count = status_counts.get("Cancelled", 0)
    skipped_count = status_counts.get("Skipped", 0)
    waiting_count = status_counts.get("Waiting", 0)
    serving_count = status_counts.get("Serving", 0) + status_counts.get("Called", 0)

    total_visitors_in_range = len(tokens_in_range)
    visitors_today = len(tokens_today_rows)
    visitors_this_week = len(tokens_week_rows)

    closed_total = completed_count + cancelled_count + skipped_count
    completion_rate_pct = (
        round((completed_count / closed_total) * 100.0, 1) if closed_total > 0 else 0.0
    )
    cancellation_rate_pct = (
        round((cancelled_count / max(1, total_visitors_in_range)) * 100.0, 1)
        if total_visitors_in_range > 0
        else 0.0
    )

    # Average waiting time (real recorded waits + ServiceLogs + current Waiting estimates)
    wait_samples: List[float] = [
        max(0.0, float(log.actual_wait_min)) for log in logs_in_range
    ]
    for tok in tokens_in_range:
        w = _effective_token_wait_min(tok)
        if w is not None:
            wait_samples.append(w)
    average_wait_min = (
        round(sum(wait_samples) / len(wait_samples), 1) if wait_samples else 0.0
    )

    # Average service time (from real ServiceLogs & token completed-called timestamps)
    service_samples: List[float] = [
        max(0.1, float(log.service_duration_min)) for log in logs_in_range
    ]
    for tok in tokens_in_range:
        dur = _effective_token_service_min(tok)
        if dur is not None and dur > 0:
            service_samples.append(dur)
    if service_samples:
        average_service_min = round(sum(service_samples) / len(service_samples), 1)
    elif counters:
        average_service_min = round(
            sum(c.avg_handle_min for c in counters) / len(counters), 1
        )
    else:
        average_service_min = 0.0

    # SLA compliance computed strictly from wait samples against category SLA targets
    sla_total = 0
    sla_compliant = 0
    for tok in tokens_in_range:
        w = _effective_token_wait_min(tok)
        if w is not None:
            sla_total += 1
            target = sla_map.get(tok.service_code.upper(), venue.sla_wait_minutes)
            if w <= target:
                sla_compliant += 1
    sla_compliance_pct = (
        round((sla_compliant / sla_total) * 100.0, 1) if sla_total > 0 else 100.0
    )

    # 1. Total visitors per day over [start_d, end_d]
    tokens_by_day: Dict[date, List[Token]] = defaultdict(list)
    for tok in tokens_in_range:
        d = (ensure_utc(tok.created_at) or now).date()
        tokens_by_day[d].append(tok)

    logs_by_day: Dict[date, List[ServiceLog]] = defaultdict(list)
    for log in logs_in_range:
        d = (ensure_utc(log.logged_at) or now).date()
        logs_by_day[d].append(log)

    ir_by_day: Dict[date, int] = defaultdict(int)
    for sl in sensor_logs_in_range:
        d = (ensure_utc(sl.recorded_at) or now).date()
        ir_by_day[d] += max(0, sl.in_delta)

    day_count = (end_d - start_d).days + 1
    visitors_per_day: List[DailyVisitorMetric] = []
    for offset in range(day_count):
        cur_d = start_d + timedelta(days=offset)
        day_toks = tokens_by_day.get(cur_d, [])
        day_logs = logs_by_day.get(cur_d, [])
        day_waits = [
            w for w in (_effective_token_wait_min(t) for t in day_toks) if w is not None
        ] + [float(lg.actual_wait_min) for lg in day_logs]
        day_svcs = [float(lg.service_duration_min) for lg in day_logs] + [
            s for s in (_effective_token_service_min(t) for t in day_toks) if s is not None
        ]

        visitors_per_day.append(
            DailyVisitorMetric(
                date=cur_d.isoformat(),
                label=cur_d.strftime("%b %d"),
                visitors=len(day_toks),
                completed=sum(1 for t in day_toks if t.status == "Completed"),
                cancelled=sum(1 for t in day_toks if t.status == "Cancelled"),
                ir_entries=ir_by_day.get(cur_d, 0),
                avg_wait_min=round(sum(day_waits) / len(day_waits), 1) if day_waits else 0.0,
                avg_service_min=round(sum(day_svcs) / len(day_svcs), 1) if day_svcs else 0.0,
            )
        )

    avg_visitors_per_day = round(total_visitors_in_range / max(1, day_count), 1)

    # 2. Total visitors per week (grouped across weeks present in window + up to 4 weeks for comparison)
    weekly_bucket_tokens: Dict[Tuple[int, int], List[Token]] = defaultdict(list)
    weekly_start_dates: Dict[Tuple[int, int], date] = {}
    # Seed week buckets covered by [start_d, end_d] (plus at least past 4 weeks if tokens exist there)
    for offset in range(day_count):
        cur_d = start_d + timedelta(days=offset)
        iso = cur_d.isocalendar()
        wk_key = (iso.year, iso.week)
        weekly_start_dates.setdefault(
            wk_key, cur_d - timedelta(days=cur_d.weekday())
        )
    for tok in tokens_in_range:
        created_d = (ensure_utc(tok.created_at) or now).date()
        iso = created_d.isocalendar()
        wk_key = (iso.year, iso.week)
        weekly_bucket_tokens[wk_key].append(tok)
        weekly_start_dates.setdefault(
            wk_key, created_d - timedelta(days=created_d.weekday())
        )

    visitors_per_week: List[WeeklyVisitorMetric] = []
    for wk_key in sorted(weekly_start_dates.keys()):
        wk_toks = weekly_bucket_tokens.get(wk_key, [])
        wk_waits = [
            w for w in (_effective_token_wait_min(t) for t in wk_toks) if w is not None
        ]
        wk_start = weekly_start_dates[wk_key]
        visitors_per_week.append(
            WeeklyVisitorMetric(
                week_key=f"{wk_key[0]}-W{wk_key[1]:02d}",
                label=f"Wk of {wk_start.strftime('%b %d')}",
                visitors=len(wk_toks),
                completed=sum(1 for t in wk_toks if t.status == "Completed"),
                cancelled=sum(1 for t in wk_toks if t.status == "Cancelled"),
                avg_wait_min=round(sum(wk_waits) / len(wk_waits), 1) if wk_waits else 0.0,
            )
        )

    # 3. Peak visiting hours (hourly rollup from Token.created_at + SensorEventLog)
    hour_tokens: Dict[int, int] = defaultdict(int)
    hour_ir: Dict[int, int] = defaultdict(int)
    for tok in tokens_in_range:
        hr = (ensure_utc(tok.created_at) or now).hour
        hour_tokens[hr] += 1
    for sl in sensor_logs_in_range:
        hr = (ensure_utc(sl.recorded_at) or now).hour
        hour_ir[hr] += max(0, sl.in_delta)

    active_hours = sorted(
        set(range(8, 21)) | set(hour_tokens.keys()) | set(hour_ir.keys())
    )
    max_hour_count = max(
        (hour_tokens.get(h, 0) for h in active_hours),
        default=0,
    )
    peak_hr = next(
        (h for h in active_hours if hour_tokens.get(h, 0) == max_hour_count),
        active_hours[0] if active_hours else 9,
    )
    peak_visiting_hours: List[PeakHourMetric] = []
    for hr in active_hours:
        cnt = hour_tokens.get(hr, 0)
        peak_visiting_hours.append(
            PeakHourMetric(
                hour=hr,
                label=f"{hr:02d}:00",
                visitors=cnt,
                ir_entries=hour_ir.get(hr, 0),
                is_peak=(max_hour_count > 0 and cnt == max_hour_count),
            )
        )
    peak_hour_label = f"{peak_hr:02d}:00–{(peak_hr + 1) % 24:02d}:00"
    peak_hour_visitors = max_hour_count

    # 4. Counter utilization computed from actual tokens/logs handled per counter
    logs_by_counter: Dict[str, List[ServiceLog]] = defaultdict(list)
    for log in logs_in_range:
        logs_by_counter[log.counter_id].append(log)

    toks_by_counter: Dict[str, List[Token]] = defaultdict(list)
    for tok in tokens_in_range:
        if tok.counter_id:
            toks_by_counter[tok.counter_id].append(tok)

    # Active shift capacity reference in minutes (minimum 120m to avoid extreme distortion on short demos)
    shift_minutes_window = max(120.0, float(day_count) * 480.0)
    max_tokens_per_counter = max(
        [len(toks_by_counter.get(c.id, [])) + len(logs_by_counter.get(c.id, [])) for c in counters]
        + [1]
    )

    counter_utilization: List[CounterUtilizationMetric] = []
    for c in counters:
        c_toks = toks_by_counter.get(c.id, [])
        c_logs = logs_by_counter.get(c.id, [])
        handled = len(c_toks) + len(c_logs)
        completed_c = sum(1 for t in c_toks if t.status == "Completed") + len(c_logs)
        skipped_c = sum(1 for t in c_toks if t.status == "Skipped")

        dur_vals = [float(lg.service_duration_min) for lg in c_logs] + [
            d for d in (_effective_token_service_min(t) for t in c_toks) if d is not None
        ]
        avg_svc_c = (
            round(sum(dur_vals) / len(dur_vals), 1)
            if dur_vals
            else round(float(c.avg_handle_min), 1)
        )

        # Combine busy minutes ratio with live/active desk throughput
        busy_minutes = max(sum(dur_vals), handled * float(c.avg_handle_min))
        if range_preset == "today":
            # Include counter's live active session & handled load today
            live_busy = 45.0 if c.current_token_id is not None else 0.0
            relative_load = (handled / max(1, max_tokens_per_counter)) * 65.0
            util_pct = (
                0.0
                if c.status == "offline"
                else min(100.0, round(live_busy * 0.45 + relative_load + (busy_minutes / shift_minutes_window) * 100.0, 1))
            )
        else:
            util_pct = (
                0.0
                if c.status == "offline"
                else min(
                    100.0,
                    round(max((busy_minutes / shift_minutes_window) * 100.0, (handled / max(1, max_tokens_per_counter)) * 82.0), 1),
                )
            )

        counter_utilization.append(
            CounterUtilizationMetric(
                counter_id=c.id,
                counter_code=c.code,
                counter_name=c.name,
                status=c.status,
                tokens_handled=handled,
                completed_tokens=completed_c,
                skipped_tokens=skipped_c,
                avg_service_min=avg_svc_c,
                utilization_pct=util_pct,
            )
        )

    online_counters_list = [cu for cu in counter_utilization if cu.status != "offline"]
    overall_counter_utilization_pct = (
        round(
            sum(cu.utilization_pct for cu in online_counters_list)
            / max(1, len(online_counters_list)),
            1,
        )
        if online_counters_list
        else 0.0
    )

    # 5. Queue congestion history built from SensorEventLog densities, ServiceLogs, & Token volume
    congestion_history: List[CongestionHistoryPoint] = []
    if range_preset == "today":
        # Hourly congestion points across active hours
        sensor_by_hr: Dict[int, List[int]] = defaultdict(list)
        for sl in sensor_logs_in_range:
            hr = (ensure_utc(sl.recorded_at) or now).hour
            sensor_by_hr[hr].append(sl.queue_density_pct)
        service_q_by_hr: Dict[int, List[int]] = defaultdict(list)
        for lg in logs_in_range:
            hr = (ensure_utc(lg.logged_at) or now).hour
            service_q_by_hr[hr].append(lg.queue_length_at_issue)
        fallback_density = max((s.queue_density_pct for s in sensors), default=25)

        for hr in active_hours:
            densities = sensor_by_hr.get(hr, [])
            q_depths = service_q_by_hr.get(hr, [])
            hr_toks = hour_tokens.get(hr, 0)
            peak_dens = max(densities) if densities else (fallback_density if hr == now.hour else min(95, hr_toks * 12))
            q_depth = max(q_depths) if q_depths else hr_toks
            online_cnt = max(1, len([c for c in counters if c.status == "online"]))
            level, score = classify_congestion_level(
                waiting_count=q_depth,
                online_counters=online_cnt,
                avg_wait_min=average_wait_min,
                max_wait_min=average_wait_min,
                sla_wait_min=venue.sla_wait_minutes,
                peak_iot_density_pct=peak_dens,
            )
            congestion_history.append(
                CongestionHistoryPoint(
                    label=f"{hr:02d}:00",
                    congestion_score=score,
                    congestion_level=level,
                    peak_density_pct=peak_dens,
                    queue_depth=q_depth,
                )
            )
    else:
        # Daily congestion history across selected window
        sensor_by_day: Dict[date, List[int]] = defaultdict(list)
        for sl in sensor_logs_in_range:
            d = (ensure_utc(sl.recorded_at) or now).date()
            sensor_by_day[d].append(sl.queue_density_pct)
        online_cnt = max(1, len([c for c in counters if c.status == "online"]))

        for day_item in visitors_per_day:
            cur_d = date.fromisoformat(day_item.date)
            densities = sensor_by_day.get(cur_d, [])
            peak_dens = (
                max(densities)
                if densities
                else min(95, int(day_item.visitors * 8))
            )
            day_logs_d = logs_by_day.get(cur_d, [])
            q_depth = (
                max((lg.queue_length_at_issue for lg in day_logs_d), default=0)
                if day_logs_d
                else day_item.visitors
            )
            level, score = classify_congestion_level(
                waiting_count=q_depth,
                online_counters=online_cnt,
                avg_wait_min=day_item.avg_wait_min,
                max_wait_min=day_item.avg_wait_min,
                sla_wait_min=venue.sla_wait_minutes,
                peak_iot_density_pct=peak_dens,
            )
            congestion_history.append(
                CongestionHistoryPoint(
                    label=day_item.label,
                    congestion_score=score,
                    congestion_level=level,
                    peak_density_pct=peak_dens,
                    queue_depth=q_depth,
                )
            )

    # 6. Service Category performance breakdown
    raw_svcs = json.loads(venue.services_json)
    category_performance: List[CategoryPerformanceMetric] = []
    for svc in raw_svcs:
        code = svc["code"]
        name = svc["name"]
        sla_target = int(svc.get("sla_target_min", venue.sla_wait_minutes))
        cat_toks = [t for t in tokens_in_range if t.service_code == code]
        cat_logs = [lg for lg in logs_in_range if lg.service_code == code]
        waits_cat = [
            w for w in (_effective_token_wait_min(t) for t in cat_toks) if w is not None
        ] + [float(lg.actual_wait_min) for lg in cat_logs]
        svcs_cat = [float(lg.service_duration_min) for lg in cat_logs] + [
            s for s in (_effective_token_service_min(t) for t in cat_toks) if s is not None
        ]
        compliant_cat = sum(1 for w in waits_cat if w <= sla_target)
        category_performance.append(
            CategoryPerformanceMetric(
                service_code=code,
                service_category=name,
                total_tokens=len(cat_toks),
                completed_tokens=sum(1 for t in cat_toks if t.status == "Completed"),
                cancelled_tokens=sum(1 for t in cat_toks if t.status == "Cancelled"),
                avg_wait_min=round(sum(waits_cat) / len(waits_cat), 1) if waits_cat else 0.0,
                avg_service_min=(
                    round(sum(svcs_cat) / len(svcs_cat), 1)
                    if svcs_cat
                    else float(svc.get("avg_service_min", 5.0))
                ),
                sla_compliance_pct=(
                    round((compliant_cat / len(waits_cat)) * 100.0, 1)
                    if waits_cat
                    else 100.0
                ),
            )
        )

    return AnalyticsDashboardResponse(
        venue_id=venue.id,
        venue_name=venue.name,
        range_preset=range_preset,
        start_date=start_d.isoformat(),
        end_date=end_d.isoformat(),
        generated_at=now,
        total_visitors_in_range=total_visitors_in_range,
        visitors_today=visitors_today,
        visitors_this_week=visitors_this_week,
        avg_visitors_per_day=avg_visitors_per_day,
        average_wait_min=average_wait_min,
        average_service_min=average_service_min,
        peak_hour_label=peak_hour_label,
        peak_hour_visitors=peak_hour_visitors,
        overall_counter_utilization_pct=overall_counter_utilization_pct,
        completed_tokens=completed_count,
        cancelled_tokens=cancelled_count,
        skipped_tokens=skipped_count,
        waiting_tokens=waiting_count,
        serving_tokens=serving_count,
        completion_rate_pct=completion_rate_pct,
        cancellation_rate_pct=cancellation_rate_pct,
        sla_compliance_pct=sla_compliance_pct,
        service_log_samples=len(logs_in_range),
        visitors_per_day=visitors_per_day,
        visitors_per_week=visitors_per_week,
        peak_visiting_hours=peak_visiting_hours,
        counter_utilization=counter_utilization,
        congestion_history=congestion_history,
        category_breakdown=dict(category_counts),
        status_breakdown=dict(status_counts),
        category_performance=category_performance,
    )


def generate_analytics_csv_report(
    db: Session,
    venue_id: str,
    range_preset: AnalyticsRangeLiteral = "7d",
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
) -> str:
    """Serialize comprehensive database analytics + token ledger into downloadable CSV."""
    report = build_analytics_dashboard(
        db=db,
        venue_id=venue_id,
        range_preset=range_preset,
        start_date=start_date,
        end_date=end_date,
    )
    _, _, start_dt, end_dt = resolve_date_window(range_preset, start_date, end_date)
    now = utc_now()
    tokens_in_range = [
        t
        for t in db.query(Token)
        .filter(Token.venue_id == venue_id)
        .order_by(Token.created_at.desc())
        .all()
        if start_dt <= (ensure_utc(t.created_at) or now) <= end_dt
    ]

    output = io.StringIO()
    writer = csv.writer(output)

    writer.writerow(["SmartQ Operational Analytics Report"])
    writer.writerow(["Venue", report.venue_name, "Venue ID", report.venue_id])
    writer.writerow(
        [
            "Filter Range",
            report.range_preset,
            "Window",
            f"{report.start_date} to {report.end_date}",
        ]
    )
    writer.writerow(["Generated At (UTC)", report.generated_at.isoformat()])
    writer.writerow([])

    writer.writerow(["Executive KPI Summary", "Value"])
    writer.writerow(["Total Visitors (Selected Range)", report.total_visitors_in_range])
    writer.writerow(["Total Visitors Today (DB Tokens)", report.visitors_today])
    writer.writerow(["Total Visitors This Week (7d DB Tokens)", report.visitors_this_week])
    writer.writerow(["Average Visitors Per Day", report.avg_visitors_per_day])
    writer.writerow(["Average Waiting Time (min)", report.average_wait_min])
    writer.writerow(["Average Service Time (min)", report.average_service_min])
    writer.writerow(
        [
            "Peak Visiting Hour",
            f"{report.peak_hour_label} ({report.peak_hour_visitors} visitors)",
        ]
    )
    writer.writerow(
        ["Overall Counter Utilization (%)", report.overall_counter_utilization_pct]
    )
    writer.writerow(["Completed Tokens", report.completed_tokens])
    writer.writerow(["Cancelled Tokens", report.cancelled_tokens])
    writer.writerow(["Skipped Tokens", report.skipped_tokens])
    writer.writerow(["SLA Compliance (%)", report.sla_compliance_pct])
    writer.writerow([])

    writer.writerow(
        [
            "Daily Breakdown Date",
            "Visitors",
            "Completed",
            "Cancelled",
            "IR Entries",
            "Avg Wait (min)",
            "Avg Service (min)",
        ]
    )
    for d in report.visitors_per_day:
        writer.writerow(
            [
                d.date,
                d.visitors,
                d.completed,
                d.cancelled,
                d.ir_entries,
                d.avg_wait_min,
                d.avg_service_min,
            ]
        )
    writer.writerow([])

    writer.writerow(
        [
            "Counter Code",
            "Counter Name",
            "Status",
            "Tokens Handled",
            "Completed",
            "Skipped",
            "Avg Service (min)",
            "Utilization (%)",
        ]
    )
    for c in report.counter_utilization:
        writer.writerow(
            [
                c.counter_code,
                c.counter_name,
                c.status,
                c.tokens_handled,
                c.completed_tokens,
                c.skipped_tokens,
                c.avg_service_min,
                c.utilization_pct,
            ]
        )
    writer.writerow([])

    writer.writerow(
        [
            "Congestion Period",
            "Congestion Score",
            "Congestion Level",
            "Peak Density (%)",
            "Queue Depth",
        ]
    )
    for ch in report.congestion_history:
        writer.writerow(
            [
                ch.label,
                ch.congestion_score,
                ch.congestion_level,
                ch.peak_density_pct,
                ch.queue_depth,
            ]
        )
    writer.writerow([])

    writer.writerow(
        [
            "Token ID",
            "Visitor Name",
            "Service Category",
            "Priority",
            "Status",
            "Counter",
            "Created At",
            "Called At",
            "Completed At",
            "Actual Wait (min)",
            "Estimated Wait (min)",
        ]
    )
    for tok in tokens_in_range:
        writer.writerow(
            [
                tok.token_id,
                tok.visitor_name,
                tok.service_category,
                tok.priority,
                tok.status,
                tok.counter_code or "",
                tok.created_at.isoformat() if tok.created_at else "",
                tok.called_at.isoformat() if tok.called_at else "",
                tok.completed_at.isoformat() if tok.completed_at else "",
                tok.actual_wait_min if tok.actual_wait_min is not None else "",
                tok.estimated_wait_min,
            ]
        )

    return output.getvalue()
