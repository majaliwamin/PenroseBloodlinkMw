"""Advisory AI analytics module for Penrose BloodlinkMw.

Every function here is READ-ONLY. Results are suggestions for a human operator. The AI module
never releases blood units, never decides compatibility, never approves or launches missions and
never changes operational data. All results use DEMO data and are labelled as advisory.
"""
from collections import Counter, defaultdict
from datetime import timedelta

from sqlalchemy.orm import Session

from .. import models as m
from ..safety import compartment_status
from ..utils import iso, parse_iso, utcnow

DISCLAIMER = (
    "Rule-based advisory analytics using DEMO data; no trained predictive model is deployed. "
    "Outputs never authorise blood release, determine compatibility or override aviation safety controls. "
    "A qualified person makes every decision."
)
PRODUCT_LABELS = {"PRBC": "Packed Red Blood Cells", "PLATELETS": "Platelets", "PLASMA": "Plasma", "WHOLE_BLOOD": "Whole Blood"}
PRODUCT_SHORT = {"PRBC": "PRBC", "PLATELETS": "Platelets", "PLASMA": "Plasma", "WHOLE_BLOOD": "Whole Blood"}
PRODUCTS = ["PRBC", "PLATELETS", "PLASMA", "WHOLE_BLOOD"]
EXPIRY_WINDOW_DAYS = {"PRBC": 5.0, "PLATELETS": 2.0, "PLASMA": 30.0, "WHOLE_BLOOD": 5.0}
SEVERITY_ORDER = {"critical": 0, "warning": 1, "watch": 2, "info": 3}


def _ins(key, category, severity, title, summary, detail, recommendation, confidence="LOW", basis="DEMO data"):
    return {
        "key": key, "category": category, "severity": severity, "title": title, "summary": summary,
        "detail": detail, "recommendation": recommendation, "confidence": confidence,
        "data_basis": basis, "advisory": True,
    }


def _available(units, now):
    avail = Counter()
    for u in units:
        exp = parse_iso(u.expires_at)
        if u.status == "AVAILABLE" and exp and exp > now:
            avail[u.product] += 1
    return avail


def generate_insights(db: Session) -> dict:
    now = utcnow()
    units = db.query(m.BloodUnit).all()
    unit_by_id = {u.id: u for u in units}
    avail = _available(units, now)

    missions = db.query(m.Mission).all()
    mission_by_id = {ms.id: ms for ms in missions}
    completed = [ms for ms in missions if ms.status == "COMPLETED" and ms.completed_at]
    mission_units = db.query(m.MissionUnit).all()

    # ---- usage history (last 14 days of completed demo deliveries) ----
    usage = Counter()
    earliest = None
    for mu in mission_units:
        ms = mission_by_id.get(mu.mission_id)
        if not ms or ms.status != "COMPLETED":
            continue
        c = parse_iso(ms.completed_at)
        if not c or c < now - timedelta(days=14):
            continue
        u = unit_by_id.get(mu.unit_id)
        if not u:
            continue
        usage[u.product] += 1
        if earliest is None or c < earliest:
            earliest = c
    span_days = max(1.0, ((now - earliest).total_seconds() / 86400.0) if earliest else 14.0)
    span_label = f"{span_days:.1f} day(s)" if earliest else "14 days"

    insights: list[dict] = []

    # ---- 1. Demand forecast ----
    fc_lines = []
    forecast7: dict[str, float] = {}
    for p in PRODUCTS:
        daily = usage[p] / span_days
        f7 = daily * 7
        forecast7[p] = f7
        fc_lines.append(f"{PRODUCT_LABELS[p]}: about {f7:.1f} units in the next 7 days")
    insights.append(_ins(
        "demand_forecast", "Demand forecasting", "info",
        "Blood demand forecast (7 days)",
        "; ".join(fc_lines) + ".",
        f"Method: average daily use of completed demo deliveries over the last {span_label} ({sum(usage.values())} units), projected over 7 days. DEMO history is short.",
        "Use only as an early signal. Validate against real issue records before planning donations.",
    ))

    # ---- 2. Shortage prediction ----
    shortage_found = False
    for p in PRODUCTS:
        a = avail.get(p, 0)
        f7 = forecast7[p]
        daily = usage[p] / span_days
        cover = (a / daily) if daily > 0 else float("inf")
        if daily > 0 and a < f7:
            shortage_found = True
            sev = "critical" if cover < 2 else ("warning" if cover < 4 else "watch")
            insights.append(_ins(
                f"shortage:{p}", "Inventory shortage prediction", sev,
                f"Possible {PRODUCT_SHORT[p]} shortage within 7 days",
                f"{a} units available, forecast need about {f7:.1f} units. Current stock covers about {cover:.1f} days at the demo usage rate.",
                f"Available stock {a} units; daily demo use {daily:.1f} units/day; cover {cover:.1f} days. Shortfall about {max(0, f7 - a):.1f} units over 7 days.",
                "Review donation sessions and inter-hospital transfer options. The blood bank decides on issuing and transfers.",
            ))
    if not shortage_found:
        insights.append(_ins(
            "shortage:none", "Inventory shortage prediction", "info",
            "No shortage predicted from current demo data",
            "Available stock covers the 7-day forecast for all products.",
            f"Available: " + ", ".join(f"{PRODUCT_SHORT[p]} {avail.get(p, 0)}" for p in PRODUCTS) + ".", "No action needed. Re-run after more demo usage data exists.",
        ))

    # ---- 3. Expiry risk ----
    expiring = []
    for u in units:
        if u.status != "AVAILABLE":
            continue
        exp = parse_iso(u.expires_at)
        if not exp:
            continue
        days_left = (exp - now).total_seconds() / 86400.0
        if days_left <= EXPIRY_WINDOW_DAYS.get(u.product, 5.0):
            expiring.append((days_left, u))
    expiring.sort(key=lambda x: x[0])
    if expiring:
        for days_left, u in expiring[:6]:
            sev = "critical" if days_left < 1 else ("warning" if days_left < 3 else "watch")
            insights.append(_ins(
                f"expiry:{u.unit_code}", "Expiry risk detection", sev,
                f"{u.unit_code} ({u.product}, {u.blood_group}) expires in {max(0.0, days_left):.1f} day(s)",
                f"Located at {u.location_name}. Expiry {u.expires_at[:16].replace('T', ' ')} UTC.",
                f"Status {u.status}; product shelf-life window for early warning is {EXPIRY_WINDOW_DAYS.get(u.product, 5.0):g} days.",
                "Consider first-expiry-first-out allocation for the next eligible request. The blood bank officer decides on issuing.",
            ))
    else:
        insights.append(_ins(
            "expiry:none", "Expiry risk detection", "info", "No units inside the expiry warning window",
            "No available unit expires inside its early-warning window.", "Checked all AVAILABLE units.", "No action needed.",
        ))

    # ---- 4. Delivery optimisation ----
    requests = db.query(m.DeliveryRequest).filter(m.DeliveryRequest.status.in_(["REQUESTED", "APPROVED"])).all()
    aircraft = db.query(m.Aircraft).all()
    hospital_by_id = {h.id: h for h in db.query(m.Hospital).all()}
    if requests:
        for r in requests:
            h = hospital_by_id.get(r.hospital_id)
            options = []
            for a in aircraft:
                if a.status == "IN_FLIGHT":
                    continue
                battery_ok = a.battery_pct >= 30
                score = a.battery_pct + (20 if battery_ok else -40) + (10 if a.status in ("STANDBY", "CHARGING") else 0)
                options.append((score, a))
            options.sort(key=lambda x: -x[0])
            if options:
                best = options[0][1]
                rec = (
                    f"Suggested aircraft {best.code} (demo battery {best.battery_pct}%, status {best.status}) for {r.ref}: "
                    f"{r.units_requested} unit(s) {PRODUCT_SHORT.get(r.product, r.product)} to {h.name if h else r.hospital_id}. "
                    + ("Can be combined with the in-flight return leg to save one sortie (advisory)." if best.status == "CHARGING" else "")
                )
                if best.battery_pct < 30:
                    rec = f"No aircraft is above the 30% dispatch reserve. Best candidate {best.code} is at {best.battery_pct}% and must charge first. Hold {r.ref}."
                insights.append(_ins(
                    f"delivery:{r.ref}", "Delivery optimisation", "watch" if best.battery_pct < 30 else "info",
                    f"Delivery suggestion for {r.ref} ({r.urgency})",
                    rec,
                    f"Hospital: {h.name if h else r.hospital_id}; map distance band: {'short' if h and h.id == 'HOSP-QECH' else 'regional'}; request created {r.created_at[:16].replace('T', ' ')} UTC.",
                    "Dispatcher reviews this suggestion. The AI does not assign, approve or launch missions.",
                ))
    else:
        insights.append(_ins("delivery:none", "Delivery optimisation", "info", "No delivery request is waiting",
                             "There are no REQUESTED or APPROVED requests to optimise.", "Checked the delivery request table.", "No action needed."))

    # ---- 5. Cold-chain anomaly detection ----
    comps = db.query(m.Compartment).all()
    for c in comps:
        status = compartment_status(c)
        readings = [r for r in db.query(m.CompartmentReading).filter(m.CompartmentReading.compartment_id == c.id).all()]
        readings.sort(key=lambda r: r.at)
        connected_temps = [r.temp_c for r in readings if r.sensor_connected and r.temp_c is not None]
        span = (max(connected_temps) - min(connected_temps)) if len(connected_temps) >= 2 else 0.0
        last_at = parse_iso(c.last_reading_at)
        stale_min = (now - last_at).total_seconds() / 60.0 if last_at else None
        if status == "SENSOR_FAULT":
            insights.append(_ins(f"cold:{c.id}", "Cold-chain anomaly detection", "critical",
                                 f"Sensor offline – {c.label} ({c.sensor_id})",
                                 f"{c.aircraft_id} {c.label}: no signal from {c.sensor_id}. Temperature is unknown. Last known {c.current_temp_c} °C.",
                                 "Sensor reports disconnected. Last reading is kept for reference only.",
                                 "Treat the payload as unmonitored. Aviation operator checks the sensor link; the blood bank decides if units remain usable."))
        elif status == "EXCURSION":
            insights.append(_ins(f"cold:{c.id}", "Cold-chain anomaly detection", "critical",
                                 f"Temperature excursion – {c.label} ({c.aircraft_id})",
                                 f"Current {c.current_temp_c} °C is outside the allowed {c.min_c:g}–{c.max_c:g} °C.",
                                 f"Last {len(connected_temps)} readings span {span:.1f} °C.",
                                 "Alert the blood bank and the receiving hospital. Quarantine affected units pending transfusion officer review."))
        elif status == "NO_DATA":
            insights.append(_ins(f"cold:{c.id}", "Cold-chain anomaly detection", "warning",
                                 f"No temperature data – {c.label}", "Sensor is connected but has no value.", "No reading stored.", "Check the sensor adapter."))
        elif span > 1.5 or (stale_min is not None and stale_min > 30):
            reason = f"readings span {span:.1f} °C" if span > 1.5 else f"last reading {stale_min:.0f} min ago"
            insights.append(_ins(f"cold:{c.id}", "Cold-chain anomaly detection", "watch",
                                 f"Watch – {c.label} ({c.aircraft_id})",
                                 f"Temperature {c.current_temp_c} °C is within {c.min_c:g}–{c.max_c:g} °C, but {reason}.",
                                 f"Trend analysis of the last {len(readings)} readings; range {span:.1f} °C.",
                                 "Monitor. Confirm telemetry freshness on the Cold-Chain Monitor page."))
        else:
            insights.append(_ins(f"cold:{c.id}", "Cold-chain anomaly detection", "info",
                                 f"Cold chain stable – {c.label} ({c.aircraft_id})",
                                 f"{c.current_temp_c} °C is within {c.min_c:g}–{c.max_c:g} °C. Sensor {c.sensor_id} connected.",
                                 f"Last {len(connected_temps)} readings stay within {span:.1f} °C of each other.",
                                 "No action needed."))

    # ---- 6. Aircraft maintenance prediction ----
    for a in aircraft:
        due = parse_iso(a.next_maintenance_due)
        overdue_days = (now - due).total_seconds() / 86400.0 if due else None
        remaining_cycles = max(0, 300 - a.cycles)
        if (overdue_days is not None and overdue_days > 0) or a.battery_pct < 25:
            sev = "warning"
            parts = []
            if overdue_days is not None and overdue_days > 0:
                parts.append(f"planned maintenance is overdue by {overdue_days:.1f} day(s)")
            if a.battery_pct < 25:
                parts.append(f"battery is at {a.battery_pct}% (below the 30% dispatch reserve)")
            insights.append(_ins(f"maintenance:{a.code}", "Aircraft maintenance prediction", sev,
                                 f"Maintenance attention – Drone {a.code}",
                                 f"Drone {a.code}: " + "; ".join(parts) + ".",
                                 f"Cycles {a.cycles} of 300 inspection interval (about {remaining_cycles} left); total flight minutes {a.total_flight_minutes}; battery {a.battery_pct}%.",
                                 "Schedule inspection / charging before the next assignment. Aviation operator approves release to service."))
        else:
            insights.append(_ins(f"maintenance:{a.code}", "Aircraft maintenance prediction", "info",
                                 f"Drone {a.code} within maintenance plan",
                                 f"Next planned maintenance {a.next_maintenance_due[:10]}; battery {a.battery_pct}%.",
                                 f"Cycles {a.cycles} of 300 (about {remaining_cycles} left); total flight minutes {a.total_flight_minutes}.",
                                 "No action needed."))

    # ---- 7. Operational analytics ----
    recent = [ms for ms in completed if (parse_iso(ms.completed_at) or now) >= now - timedelta(days=14)]
    durations = []
    on_time = 0
    for ms in recent:
        l, c = parse_iso(ms.launched_at), parse_iso(ms.completed_at)
        if l and c:
            minutes = (c - l).total_seconds() / 60.0
            durations.append(minutes)
            if minutes <= ms.eta_min + 1:
                on_time += 1
    readings = db.query(m.CompartmentReading).all()
    connected_readings = [r for r in readings if r.sensor_connected and r.temp_c is not None]
    comp_by_id = {c.id: c for c in comps}
    in_range = [r for r in connected_readings if r.compartment_id in comp_by_id and comp_by_id[r.compartment_id].min_c <= r.temp_c <= comp_by_id[r.compartment_id].max_c]
    compliance = (100.0 * len(in_range) / len(connected_readings)) if connected_readings else 0.0
    avg_min = (sum(durations) / len(durations)) if durations else 0.0
    on_time_pct = (100.0 * on_time / len(durations)) if durations else 0.0
    insights.append(_ins(
        "ops:summary", "Operational analytics", "info",
        "Operational summary (last 14 days, DEMO)",
        f"{len(recent)} completed demo missions; average delivery {avg_min:.0f} min; on-time (within ETA + 1 min) {on_time_pct:.0f}%; cold-chain readings in range {compliance:.0f}%.",
        f"Fleet: {len(aircraft)} demo aircraft; readings analysed: {len(connected_readings)} connected, {len(readings) - len(connected_readings)} without signal; delivered units: {sum(usage.values())}.",
        "For management review only. Demo numbers do not measure real performance.",
    ))

    insights.sort(key=lambda i: (SEVERITY_ORDER.get(i["severity"], 9), i["category"]))
    return {"generated_at": iso(now), "advisory_only": True, "data_basis": "DEMO data",
            "model_type": "RULE_BASED_ADVISORY", "trained_predictive_model_available": False,
            "disclaimer": DISCLAIMER, "insights": insights}
