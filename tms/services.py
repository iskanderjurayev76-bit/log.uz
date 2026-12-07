"""Domain services: financial calculations, GPS/ETA, notifications, and AI modules."""

from datetime import datetime, timedelta
import math
import re
import sqlite3
from typing import Any, Optional


def calc_load_financials(row: dict[str, Any]) -> dict[str, float]:
    """Calculate dispatch fee, total expenses, and net profit for a load."""
    gross = float(row.get("rate_gross") or 0.0)
    driver_pay = float(row.get("driver_pay") or 0.0)
    fuel_cost = float(row.get("fuel_cost") or 0.0)
    dispatch_pct = float(row.get("dispatch_percent") or 0.0)
    dispatch_fee = round(gross * (dispatch_pct / 100.0), 2)
    broker_fee = float(row.get("broker_fee") or 0.0)
    toll_cost = float(row.get("toll_cost") or 0.0)
    repair_cost = float(row.get("repair_cost") or 0.0)

    total_expenses = round(
        driver_pay + fuel_cost + dispatch_fee + broker_fee + toll_cost + repair_cost, 2
    )
    net_profit = round(gross - total_expenses, 2)
    miles = float(row.get("miles") or 0.0)
    rpm = round(gross / miles, 2) if miles > 0 else 0.0
    margin_pct = round((net_profit / gross) * 100.0, 1) if gross > 0 else 0.0

    return {
        "gross": round(gross, 2),
        "driver_pay": round(driver_pay, 2),
        "fuel_cost": round(fuel_cost, 2),
        "dispatch_fee": dispatch_fee,
        "broker_fee": round(broker_fee, 2),
        "toll_cost": round(toll_cost, 2),
        "repair_cost": round(repair_cost, 2),
        "total_expenses": total_expenses,
        "net_profit": net_profit,
        "rate_per_mile": rpm,
        "margin_pct": margin_pct,
    }


def haversine_miles(
    lat1: Optional[float], lng1: Optional[float], lat2: Optional[float], lng2: Optional[float]
) -> Optional[float]:
    """Calculate great-circle distance in miles between two coordinates."""
    if None in (lat1, lng1, lat2, lng2):
        return None
    r_miles = 3958.8
    p1, p2 = math.radians(float(lat1)), math.radians(float(lat2))
    dp = math.radians(float(lat2) - float(lat1))
    dl = math.radians(float(lng2) - float(lng1))
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(2 * r_miles * math.atan2(math.sqrt(a), math.sqrt(1 - a)), 1)


def estimate_eta_hours(distance_miles: Optional[float], avg_speed_mph: float = 55.0) -> Optional[float]:
    """Estimate travel time in hours given remaining miles."""
    if distance_miles is None or avg_speed_mph <= 0:
        return None
    return round(distance_miles / avg_speed_mph, 1)


def parse_terms_days(terms: str) -> int:
    """Extract numeric net days from payment terms such as 'Net 30'."""
    m = re.search(r"(\d+)", terms or "")
    return int(m.group(1)) if m else 30


def enrich_load(conn: sqlite3.Connection, load_row: sqlite3.Row) -> dict[str, Any]:
    """Attach broker/truck/driver info, financials, docs count, and GPS ETA to a load."""
    d = dict(load_row)
    d.update(calc_load_financials(d))

    if d.get("broker_id"):
        b = conn.execute(
            "SELECT company_name, mc_number, phone, email, payment_terms, rating FROM brokers WHERE id = ?",
            (d["broker_id"],),
        ).fetchone()
        d["broker_name"] = b["company_name"] if b else ""
        d["broker_mc"] = b["mc_number"] if b else ""
        d["broker_terms"] = b["payment_terms"] if b else ""
    else:
        d["broker_name"] = ""
        d["broker_mc"] = ""
        d["broker_terms"] = ""

    if d.get("truck_id"):
        t = conn.execute(
            "SELECT unit_number, model, current_lat, current_lng, current_city FROM trucks WHERE id = ?",
            (d["truck_id"],),
        ).fetchone()
        d["truck_number"] = t["unit_number"] if t else ""
        d["truck_model"] = t["model"] if t else ""
        t_lat = t["current_lat"] if t else None
        t_lng = t["current_lng"] if t else None
        d["truck_city"] = t["current_city"] if t else ""
    else:
        d["truck_number"] = ""
        d["truck_model"] = ""
        t_lat, t_lng = None, None
        d["truck_city"] = ""

    if d.get("driver_id"):
        drv = conn.execute(
            "SELECT full_name, phone, hos_hours_remaining FROM drivers WHERE id = ?",
            (d["driver_id"],),
        ).fetchone()
        d["driver_name"] = drv["full_name"] if drv else ""
        d["driver_phone"] = drv["phone"] if drv else ""
        d["driver_hos"] = drv["hos_hours_remaining"] if drv else None
    else:
        d["driver_name"] = ""
        d["driver_phone"] = ""
        d["driver_hos"] = None

    docs = conn.execute(
        "SELECT id, category, title, file_name FROM documents WHERE load_id = ?", (d["id"],)
    ).fetchall()
    d["documents"] = [dict(x) for x in docs]
    d["doc_categories"] = sorted({x["category"] for x in docs})

    dist_pickup = haversine_miles(t_lat, t_lng, d.get("pickup_lat"), d.get("pickup_lng"))
    dist_delivery = haversine_miles(t_lat, t_lng, d.get("delivery_lat"), d.get("delivery_lng"))
    d["distance_to_pickup_miles"] = dist_pickup
    d["distance_to_delivery_miles"] = dist_delivery
    d["eta_to_delivery_hours"] = estimate_eta_hours(dist_delivery)
    return d


def create_notification(
    conn: sqlite3.Connection,
    notif_type: str,
    severity: str,
    title: str,
    message: str,
    target_roles: str = "Owner,Dispatcher",
    related_entity: str = "",
    related_id: Optional[int] = None,
) -> None:
    """Persist an event-triggered notification."""
    conn.execute(
        """INSERT INTO notifications (notif_type, severity, title, message, target_roles, related_entity, related_id, is_read, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)""",
        (
            notif_type,
            severity,
            title,
            message,
            target_roles,
            related_entity,
            related_id,
            datetime.now().strftime("%Y-%m-%dT%H:%M"),
        ),
    )


def compute_dynamic_alerts(conn: sqlite3.Connection, role: str) -> list[dict[str, Any]]:
    """Compute real-time rule-based alerts from DB state plus unread stored events."""
    now = datetime.now()
    alerts: list[dict[str, Any]] = []

    # 1. Delivery delays
    active_loads = conn.execute(
        """SELECT id, load_code, delivery_time, delivery_city, status
           FROM loads WHERE status IN ('Booked', 'Picked Up', 'In Transit')"""
    ).fetchall()
    for ld in active_loads:
        try:
            dt = datetime.fromisoformat(ld["delivery_time"])
            if dt < now:
                alerts.append({
                    "id": f"dyn-delay-{ld['id']}",
                    "notif_type": "delivery_delay",
                    "severity": "danger",
                    "title": f"Delivery kechikmoqda: {ld['load_code']}",
                    "message": f"{ld['delivery_city']} manziliga belgilangan vaqt ({ld['delivery_time'].replace('T', ' ')}) o'tib ketdi.",
                    "related_entity": "load",
                    "related_id": ld["id"],
                    "is_dynamic": True,
                })
        except ValueError:
            pass

    # 2. Missing documents (Delivered without POD or In Transit without RC/BOL)
    doc_loads = conn.execute(
        "SELECT id, load_code, status FROM loads WHERE status IN ('Picked Up', 'In Transit', 'Delivered')"
    ).fetchall()
    for ld in doc_loads:
        cats = {
            r["category"]
            for r in conn.execute("SELECT category FROM documents WHERE load_id = ?", (ld["id"],)).fetchall()
        }
        if ld["status"] == "Delivered" and "POD" not in cats:
            alerts.append({
                "id": f"dyn-pod-{ld['id']}",
                "notif_type": "missing_document",
                "severity": "warning",
                "title": f"POD hujjati yetishmayapti: {ld['load_code']}",
                "message": "Yuk Delivered holatida, lekin Proof of Delivery (POD) hali yuklanmagan.",
                "related_entity": "load",
                "related_id": ld["id"],
                "is_dynamic": True,
            })
        elif ld["status"] in ("Picked Up", "In Transit") and "RC" not in cats:
            alerts.append({
                "id": f"dyn-rc-{ld['id']}",
                "notif_type": "missing_document",
                "severity": "warning",
                "title": f"Rate Confirmation (RC) yo'q: {ld['load_code']}",
                "message": "Faol yuk uchun RC hujjati biriktirilmagan.",
                "related_entity": "load",
                "related_id": ld["id"],
                "is_dynamic": True,
            })

    # 3. Broker payment due / overdue
    invs = conn.execute(
        """SELECT i.id, i.invoice_number, i.due_date, i.amount, i.status, b.company_name
           FROM invoices i LEFT JOIN brokers b ON i.broker_id = b.id
           WHERE i.status != 'Paid'"""
    ).fetchall()
    for inv in invs:
        try:
            due = datetime.strptime(inv["due_date"], "%Y-%m-%d")
            days_left = (due.date() - now.date()).days
            if days_left < 0:
                alerts.append({
                    "id": f"dyn-inv-{inv['id']}",
                    "notif_type": "payment_overdue",
                    "severity": "danger",
                    "title": f"Broker to'lovi kechikdi: {inv['invoice_number']}",
                    "message": f"{inv['company_name'] or 'Broker'} (${inv['amount']:,.2f}) muddati {abs(days_left)} kun o'tgan.",
                    "related_entity": "invoice",
                    "related_id": inv["id"],
                    "is_dynamic": True,
                })
            elif days_left <= 3:
                alerts.append({
                    "id": f"dyn-invdue-{inv['id']}",
                    "notif_type": "payment_due",
                    "severity": "warning",
                    "title": f"To'lov muddati yaqin: {inv['invoice_number']}",
                    "message": f"{inv['company_name'] or 'Broker'} (${inv['amount']:,.2f}) {days_left} kunda to'lanishi kerak.",
                    "related_entity": "invoice",
                    "related_id": inv["id"],
                    "is_dynamic": True,
                })
        except ValueError:
            pass

    # 4. Truck service due & Insurance expiring
    trucks = conn.execute("SELECT id, unit_number, next_service_date, insurance_expiry FROM trucks").fetchall()
    for t in trucks:
        if t["next_service_date"]:
            try:
                sdate = datetime.strptime(t["next_service_date"], "%Y-%m-%d").date()
                diff = (sdate - now.date()).days
                if diff <= 10:
                    alerts.append({
                        "id": f"dyn-srv-{t['id']}",
                        "notif_type": "service_due",
                        "severity": "danger" if diff < 0 else "warning",
                        "title": f"Truck servis muddati: {t['unit_number']}",
                        "message": (
                            f"Servis muddati {abs(diff)} kun o'tib ketgan!"
                            if diff < 0
                            else f"Navbatdagi servisga {diff} kun qoldi ({t['next_service_date']})."
                        ),
                        "related_entity": "truck",
                        "related_id": t["id"],
                        "is_dynamic": True,
                    })
            except ValueError:
                pass
        if t["insurance_expiry"]:
            try:
                idate = datetime.strptime(t["insurance_expiry"], "%Y-%m-%d").date()
                diff = (idate - now.date()).days
                if diff <= 30:
                    alerts.append({
                        "id": f"dyn-ins-{t['id']}",
                        "notif_type": "insurance_expiry",
                        "severity": "danger" if diff < 0 else "warning",
                        "title": f"Sug'urta (Insurance) muddati: {t['unit_number']}",
                        "message": f"Sug'urta tugashiga {diff} kun qoldi ({t['insurance_expiry']}).",
                        "related_entity": "truck",
                        "related_id": t["id"],
                        "is_dynamic": True,
                    })
            except ValueError:
                pass

    # 5. CDL expiring
    drivers = conn.execute("SELECT id, full_name, cdl_expiry FROM drivers").fetchall()
    for drv in drivers:
        try:
            cdate = datetime.strptime(drv["cdl_expiry"], "%Y-%m-%d").date()
            diff = (cdate - now.date()).days
            if diff <= 30:
                alerts.append({
                    "id": f"dyn-cdl-{drv['id']}",
                    "notif_type": "cdl_expiry",
                    "severity": "danger" if diff < 0 else "warning",
                    "title": f"CDL muddati tugashiga yaqin: {drv['full_name']}",
                    "message": f"CDL amal qilish muddati ({drv['cdl_expiry']}) ga {diff} kun qoldi.",
                    "related_entity": "driver",
                    "related_id": drv["id"],
                    "is_dynamic": True,
                })
        except ValueError:
            pass

    # 6. Stored event notifications (e.g., status changes)
    stored = conn.execute(
        "SELECT * FROM notifications ORDER BY id DESC LIMIT 20"
    ).fetchall()
    for n in stored:
        roles = [r.strip() for r in (n["target_roles"] or "").split(",")]
        if role in ("Owner", "Admin") or role in roles:
            item = dict(n)
            item["is_dynamic"] = False
            alerts.append(item)

    return alerts


# ---------------- AI DECISION ENGINE ----------------

def ai_profit_calculator(
    rate_gross: float,
    miles: float,
    deadhead_miles: float = 0.0,
    mpg: float = 6.8,
    fuel_price: float = 3.85,
    driver_pay_pct: float = 28.0,
    dispatch_pct: float = 8.0,
    toll_cost: float = 0.0,
    broker_fee: float = 0.0,
) -> dict[str, Any]:
    """AI Profit Calculator: estimate net profit before booking a load."""
    total_miles = max(1.0, float(miles) + float(deadhead_miles))
    est_fuel_gallons = round(total_miles / max(1.0, float(mpg)), 1)
    est_fuel_cost = round(est_fuel_gallons * float(fuel_price), 2)
    est_driver_pay = round(float(rate_gross) * (float(driver_pay_pct) / 100.0), 2)
    est_dispatch = round(float(rate_gross) * (float(dispatch_pct) / 100.0), 2)
    est_toll = float(toll_cost) if toll_cost > 0 else round(float(miles) * 0.06, 2)
    total_cost = round(est_fuel_cost + est_driver_pay + est_dispatch + est_toll + float(broker_fee), 2)
    est_net = round(float(rate_gross) - total_cost, 2)
    rpm = round(float(rate_gross) / total_miles, 2)
    margin = round((est_net / float(rate_gross)) * 100.0, 1) if rate_gross > 0 else 0.0

    verdict = "Foydali (Tavsiya etiladi)"
    risk = "low"
    if est_net <= 0 or margin < 12:
        verdict = "Zararli yoki juda kam foydali (Rad etish tavsiya etiladi)"
        risk = "high"
    elif margin < 22 or rpm < 2.1:
        verdict = "O'rtacha foyda (Ehtiyotkorlik bilan ko'rib chiqing)"
        risk = "medium"

    return {
        "rate_gross": round(float(rate_gross), 2),
        "total_miles": round(total_miles, 1),
        "est_fuel_gallons": est_fuel_gallons,
        "est_fuel_cost": est_fuel_cost,
        "est_driver_pay": est_driver_pay,
        "est_dispatch_fee": est_dispatch,
        "est_toll_cost": est_toll,
        "est_total_expenses": total_cost,
        "est_net_profit": est_net,
        "effective_rpm": rpm,
        "margin_pct": margin,
        "verdict": verdict,
        "risk_level": risk,
    }


def ai_load_finder(conn: sqlite3.Connection, truck_id: int) -> dict[str, Any]:
    """Recommend available loads best matched to a truck's GPS location and MPG."""
    truck = conn.execute("SELECT * FROM trucks WHERE id = ?", (truck_id,)).fetchone()
    if not truck:
        return {"truck": None, "recommendations": []}

    avail_loads = conn.execute(
        """SELECT l.*, b.company_name AS broker_name, b.rating AS broker_rating, b.avg_days_to_pay
           FROM loads l LEFT JOIN brokers b ON l.broker_id = b.id
           WHERE l.status = 'Available'"""
    ).fetchall()

    recs = []
    for ld in avail_loads:
        deadhead = haversine_miles(
            truck["current_lat"], truck["current_lng"], ld["pickup_lat"], ld["pickup_lng"]
        )
        deadhead_val = deadhead if deadhead is not None else float(ld["deadhead_miles"] or 25.0)
        profit_est = ai_profit_calculator(
            rate_gross=ld["rate_gross"],
            miles=ld["miles"],
            deadhead_miles=deadhead_val,
            mpg=truck["avg_mpg"] or 6.8,
        )
        # Score combines net profit, low deadhead, and broker rating
        broker_rating = float(ld["broker_rating"] or 4.0)
        score = round(
            (profit_est["est_net_profit"] / 25.0)
            + (broker_rating * 6.0)
            - (deadhead_val * 0.15),
            1,
        )
        recs.append({
            "load_id": ld["id"],
            "load_code": ld["load_code"],
            "route": f"{ld['pickup_city']} -> {ld['delivery_city']}",
            "broker_name": ld["broker_name"] or "",
            "broker_rating": broker_rating,
            "rate_gross": ld["rate_gross"],
            "miles": ld["miles"],
            "deadhead_miles": deadhead_val,
            "est_net_profit": profit_est["est_net_profit"],
            "margin_pct": profit_est["margin_pct"],
            "match_score": score,
            "verdict": profit_est["verdict"],
        })

    recs.sort(key=lambda x: x["match_score"], reverse=True)
    return {
        "truck": {
            "id": truck["id"],
            "unit_number": truck["unit_number"],
            "current_city": truck["current_city"],
            "status": truck["status"],
        },
        "recommendations": recs,
    }


def ai_route_planner(pickup_city: str, delivery_city: str, miles: float, mpg: float = 6.8) -> dict[str, Any]:
    """Compare route strategies (Fastest Interstate vs Fuel-Optimized Corridor)."""
    m = max(10.0, float(miles))
    avg_fuel = 3.85
    fast_miles = round(m, 1)
    eco_miles = round(m * 1.03, 1)
    fast_fuel = round((fast_miles / mpg) * avg_fuel, 2)
    eco_fuel = round((eco_miles / (mpg * 1.05)) * (avg_fuel - 0.16), 2)
    fast_tolls = round(m * 0.07, 2)
    eco_tolls = round(m * 0.02, 2)

    options = [
        {
            "name": "Asosiy Interstate (Tezkor yo'nalish)",
            "miles": fast_miles,
            "est_hours": round(fast_miles / 58.0, 1),
            "est_fuel_cost": fast_fuel,
            "est_tolls": fast_tolls,
            "total_route_cost": round(fast_fuel + fast_tolls, 2),
            "recommended": (fast_fuel + fast_tolls) <= (eco_fuel + eco_tolls),
        },
        {
            "name": "Tejamkor Yo'nalish (Arzon zapravkalar & kam toll)",
            "miles": eco_miles,
            "est_hours": round(eco_miles / 54.0, 1),
            "est_fuel_cost": eco_fuel,
            "est_tolls": eco_tolls,
            "total_route_cost": round(eco_fuel + eco_tolls, 2),
            "recommended": (eco_fuel + eco_tolls) < (fast_fuel + fast_tolls),
        },
    ]
    return {
        "origin": pickup_city,
        "destination": delivery_city,
        "options": options,
    }


def ai_broker_analysis(conn: sqlite3.Connection) -> list[dict[str, Any]]:
    """Analyze each broker's payment reliability, invoice history, and risk."""
    brokers = conn.execute("SELECT * FROM brokers ORDER BY rating DESC").fetchall()
    result = []
    for b in brokers:
        loads_cnt = conn.execute(
            "SELECT COUNT(*), COALESCE(SUM(rate_gross), 0) FROM loads WHERE broker_id = ?", (b["id"],)
        ).fetchone()
        overdue_cnt = conn.execute(
            "SELECT COUNT(*), COALESCE(SUM(amount), 0) FROM invoices WHERE broker_id = ? AND status = 'Overdue'",
            (b["id"],),
        ).fetchone()[0]
        terms_days = parse_terms_days(b["payment_terms"])
        delay_delta = int(b["avg_days_to_pay"]) - terms_days
        if overdue_cnt > 0 or delay_delta > 4:
            reliability = "Past ishonchlilik (Kechiktiradi)"
            risk = "high"
        elif delay_delta > 0:
            reliability = "O'rtacha (Biroz kechikishi mumkin)"
            risk = "medium"
        else:
            reliability = "Yuqori ishonchlilik (Vaqtida to'laydi)"
            risk = "low"

        result.append({
            "broker_id": b["id"],
            "company_name": b["company_name"],
            "mc_number": b["mc_number"],
            "payment_terms": b["payment_terms"],
            "avg_days_to_pay": b["avg_days_to_pay"],
            "rating": b["rating"],
            "total_loads": loads_cnt[0],
            "total_volume": round(loads_cnt[1], 2),
            "overdue_invoices": overdue_cnt,
            "reliability_label": reliability,
            "risk_level": risk,
        })
    return result


def ai_document_reader(raw_text: str) -> dict[str, Any]:
    """Extract structured load fields from pasted RC/BOL document text."""
    text = raw_text or ""
    load_match = re.search(r"(?:Load\s*(?:ID|#)?\s*[:#-]?\s*)([A-Z0-9-]{4,20})", text, re.I)
    mc_match = re.search(r"(MC[-\s]?\d{5,8})", text, re.I)
    rate_match = re.search(r"\$\s*([\d,]+(?:\.\d{1,2})?)", text)
    miles_match = re.search(r"(\d{2,5})\s*(?:miles?|mi\b)", text, re.I)
    pickup_match = re.search(r"(?:Pickup|Origin|From)\s*[:\-]\s*(.+)", text, re.I)
    delivery_match = re.search(r"(?:Delivery|Dest(?:ination)?|To)\s*[:\-]\s*(.+)", text, re.I)
    broker_match = re.search(r"(?:Broker|Carrier|Company)\s*[:\-]\s*(.+)", text, re.I)

    rate_val = float(rate_match.group(1).replace(",", "")) if rate_match else 0.0
    miles_val = float(miles_match.group(1)) if miles_match else 0.0

    return {
        "load_code": load_match.group(1).strip() if load_match else "",
        "broker_name": broker_match.group(1).strip() if broker_match else "",
        "mc_number": mc_match.group(1).upper().replace(" ", "-") if mc_match else "",
        "pickup_address": pickup_match.group(1).strip() if pickup_match else "",
        "delivery_address": delivery_match.group(1).strip() if delivery_match else "",
        "rate_gross": rate_val,
        "miles": miles_val,
        "confidence": "high" if (rate_val > 0 and (pickup_match or delivery_match)) else "partial",
    }


def ai_dispatcher_assistant(conn: sqlite3.Connection, load_id: int) -> dict[str, Any]:
    """Recommend best Truck + Driver pairs for a specific load based on proximity, HOS, and profit."""
    ld = conn.execute("SELECT * FROM loads WHERE id = ?", (load_id,)).fetchone()
    if not ld:
        return {"load": None, "matches": []}

    trucks = conn.execute(
        """SELECT t.*, d.full_name AS driver_name, d.hos_hours_remaining, d.hos_status, d.pay_type, d.pay_rate
           FROM trucks t LEFT JOIN drivers d ON t.driver_id = d.id
           WHERE t.status != 'Maintenance'"""
    ).fetchall()

    matches = []
    for t in trucks:
        deadhead = haversine_miles(t["current_lat"], t["current_lng"], ld["pickup_lat"], ld["pickup_lng"])
        deadhead_val = deadhead if deadhead is not None else 50.0
        hos = float(t["hos_hours_remaining"] or 0.0)
        est_drive_hours = round((float(ld["miles"] or 0) + deadhead_val) / 55.0, 1)
        hos_ok = hos >= min(est_drive_hours, 4.0)
        status_bonus = 25.0 if t["status"] == "Available" else -15.0
        score = round(status_bonus + (hos * 2.5) - (deadhead_val * 0.12), 1)
        matches.append({
            "truck_id": t["id"],
            "unit_number": t["unit_number"],
            "truck_status": t["status"],
            "driver_id": t["driver_id"],
            "driver_name": t["driver_name"] or "Haydovchi biriktirilmagan",
            "hos_hours_remaining": hos,
            "hos_sufficient": hos_ok,
            "deadhead_miles": deadhead_val,
            "match_score": score,
            "reason": (
                f"{t['current_city'] or 'Noma lum'} dan {deadhead_val} mi, "
                f"HOS: {hos} soat, Holati: {t['status']}"
            ),
        })

    matches.sort(key=lambda x: x["match_score"], reverse=True)
    return {
        "load": {"id": ld["id"], "load_code": ld["load_code"], "route": f"{ld['pickup_city']} -> {ld['delivery_city']}"},
        "matches": matches,
    }


def ai_alerts(conn: sqlite3.Connection) -> list[dict[str, Any]]:
    """Flag unprofitable, high-deadhead, or risky-broker loads."""
    loads = conn.execute(
        """SELECT l.*, b.company_name AS broker_name, b.rating AS broker_rating, b.avg_days_to_pay, b.payment_terms
           FROM loads l LEFT JOIN brokers b ON l.broker_id = b.id
           WHERE l.status IN ('Available', 'Booked', 'Picked Up', 'In Transit')"""
    ).fetchall()
    flags: list[dict[str, Any]] = []
    for ld in loads:
        d = dict(ld)
        if d["status"] == "Available":
            est = ai_profit_calculator(d["rate_gross"], d["miles"], d["deadhead_miles"])
            net = est["est_net_profit"]
            margin = est["margin_pct"]
            rpm = est["effective_rpm"]
        else:
            fin = calc_load_financials(d)
            net = fin["net_profit"]
            margin = fin["margin_pct"]
            rpm = fin["rate_per_mile"]

        reasons = []
        if net < 350 or margin < 15:
            reasons.append(f"Kam foyda (Taxminiy sof foyda: ${net:,.2f}, {margin}%)")
        if rpm > 0 and rpm < 2.2:
            reasons.append(f"Past RPM (${rpm:.2f}/mile)")
        if float(d.get("deadhead_miles") or 0) > 120:
            reasons.append(f"Katta deadhead ({d['deadhead_miles']} mile)")
        if d.get("broker_rating") is not None and float(d["broker_rating"]) < 4.0:
            reasons.append(f"Riskli broker: {d['broker_name']} (Reyting {d['broker_rating']}, o'rtacha {d['avg_days_to_pay']} kun)")

        if reasons:
            flags.append({
                "load_id": d["id"],
                "load_code": d["load_code"],
                "route": f"{d['pickup_city']} -> {d['delivery_city']}",
                "status": d["status"],
                "severity": "danger" if len(reasons) >= 2 or net <= 0 else "warning",
                "reasons": reasons,
            })
    return flags
