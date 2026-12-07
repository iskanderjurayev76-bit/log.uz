"""HTTP request handler and REST API router for Iskandar TMS."""

import base64
from datetime import datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import mimetypes
from pathlib import Path
import re
import sqlite3
from typing import Any, Callable, Optional
from urllib.parse import parse_qs, urlparse
import uuid

from .auth import create_token, has_permission, hash_password, verify_password, verify_token
from .config import LOAD_STATUSES, ROLES, STATIC_DIR, UPLOAD_DIR
from .db import db_session
from .pdf_gen import generate_invoice_pdf
from .services import (
    ai_alerts,
    ai_broker_analysis,
    ai_dispatcher_assistant,
    ai_document_reader,
    ai_load_finder,
    ai_profit_calculator,
    ai_route_planner,
    calc_load_financials,
    compute_dynamic_alerts,
    create_notification,
    enrich_load,
    estimate_eta_hours,
    haversine_miles,
    parse_terms_days,
)


def _now_dt() -> str:
    return datetime.now().strftime("%Y-%m-%dT%H:%M")


def _today() -> str:
    return datetime.now().strftime("%Y-%m-%d")


def _safe_filename(name: str) -> str:
    clean = re.sub(r"[^A-Za-z0-9._-]+", "_", Path(name).name or "file.bin")
    return f"{uuid.uuid4().hex[:8]}_{clean}"


class TMSHandler(BaseHTTPRequestHandler):
    """HTTP handler serving REST API endpoints, static UI, and uploaded files."""

    db_path: Optional[Path] = None
    protocol_version = "HTTP/1.1"

    def log_message(self, format: str, *args: Any) -> None:
        # Keep server output concise
        pass

    def _send_json(self, status: int, data: Any) -> None:
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _send_bytes(
        self,
        status: int,
        data: bytes,
        content_type: str,
        filename: Optional[str] = None,
    ) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        if filename:
            self.send_header("Content-Disposition", f'inline; filename="{filename}"')
        self.end_headers()
        self.wfile.write(data)

    def _read_body(self) -> bytes:
        length = int(self.headers.get("Content-Length", "0") or 0)
        return self.rfile.read(length) if length > 0 else b""

    def _read_json(self) -> dict[str, Any]:
        raw = self._read_body()
        if not raw:
            return {}
        return json.loads(raw.decode("utf-8"))

    def _current_user(self) -> Optional[dict[str, Any]]:
        auth_header = self.headers.get("Authorization", "")
        token = ""
        if auth_header.startswith("Bearer "):
            token = auth_header[7:].strip()
        elif "Cookie" in self.headers:
            for part in self.headers["Cookie"].split(";"):
                k, _, v = part.strip().partition("=")
                if k == "tms_token":
                    token = v
                    break
        if not token:
            qs = parse_qs(urlparse(self.path).query)
            if "token" in qs:
                token = qs["token"][0]
        payload = verify_token(token)
        if not payload:
            return None
        with db_session(self.db_path) as conn:
            row = conn.execute(
                "SELECT id, username, full_name, role, phone, email, driver_id, broker_id, is_active FROM users WHERE id = ?",
                (payload["uid"],),
            ).fetchone()
            if not row or not row["is_active"]:
                return None
            return dict(row)

    def _require_auth(self, *perms: str) -> Optional[dict[str, Any]]:
        user = self._current_user()
        if not user:
            self._send_json(401, {"error": "Avtorizatsiya talab qilinadi"})
            return None
        if perms and not any(has_permission(user["role"], p) for p in perms):
            self._send_json(403, {"error": "Sizda ushbu amal uchun ruxsat yo'q"})
            return None
        return user

    # ---------- HTTP VERB DISPATCH ----------

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        qs = parse_qs(parsed.query)

        if path.startswith("/api/"):
            self._handle_api_get(path, qs)
            return
        self._serve_static(path)

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        self._handle_api_post(parsed.path, parse_qs(parsed.query))

    def do_PATCH(self) -> None:
        parsed = urlparse(self.path)
        self._handle_api_patch(parsed.path)

    def do_DELETE(self) -> None:
        parsed = urlparse(self.path)
        self._handle_api_delete(parsed.path)

    # ---------- STATIC FILES ----------

    def _serve_static(self, path: str) -> None:
        if path in ("/", "/index.html"):
            target = STATIC_DIR / "index.html"
        elif path in ("/driver", "/driver.html"):
            target = STATIC_DIR / "driver.html"
        else:
            rel = path.lstrip("/")
            target = (STATIC_DIR / rel).resolve()
            if not str(target).startswith(str(STATIC_DIR.resolve())):
                self._send_json(403, {"error": "Forbidden"})
                return

        if not target.is_file():
            self._send_json(404, {"error": "Sahifa topilmadi"})
            return

        ctype, _ = mimetypes.guess_type(str(target))
        self._send_bytes(200, target.read_bytes(), ctype or "application/octet-stream")

    # ---------- API GET ----------

    def _handle_api_get(self, path: str, qs: dict[str, list[str]]) -> None:
        if path == "/api/health":
            self._send_json(200, {"status": "ok"})
            return

        if path == "/api/me":
            user = self._require_auth()
            if user:
                self._send_json(200, {"user": user})
            return

        if path == "/api/dashboard":
            user = self._require_auth("dashboard:read")
            if not user:
                return
            with db_session(self.db_path) as conn:
                self._send_json(200, self._build_dashboard(conn, user))
            return

        if path == "/api/users":
            user = self._require_auth("users:read")
            if not user:
                return
            with db_session(self.db_path) as conn:
                rows = conn.execute(
                    "SELECT id, username, full_name, role, phone, email, driver_id, broker_id, is_active, created_at FROM users ORDER BY id"
                ).fetchall()
                self._send_json(200, {"users": [dict(r) for r in rows]})
            return

        if path == "/api/trucks":
            user = self._require_auth("fleet:read", "fleet:read_own")
            if not user:
                return
            with db_session(self.db_path) as conn:
                if user["role"] == "Driver":
                    rows = conn.execute(
                        """SELECT t.*, d.full_name AS driver_name FROM trucks t
                           LEFT JOIN drivers d ON t.driver_id = d.id
                           WHERE t.driver_id = ?""",
                        (user["driver_id"],),
                    ).fetchall()
                else:
                    rows = conn.execute(
                        """SELECT t.*, d.full_name AS driver_name FROM trucks t
                           LEFT JOIN drivers d ON t.driver_id = d.id ORDER BY t.unit_number"""
                    ).fetchall()
                trucks = []
                for r in rows:
                    item = dict(r)
                    exp_sum = conn.execute(
                        "SELECT COALESCE(SUM(amount), 0) FROM expenses WHERE truck_id = ?", (item["id"],)
                    ).fetchone()[0]
                    fuel_sum = conn.execute(
                        "SELECT COALESCE(SUM(total_cost), 0) FROM fuel_logs WHERE truck_id = ?", (item["id"],)
                    ).fetchone()[0]
                    load_rev = conn.execute(
                        "SELECT COALESCE(SUM(rate_gross), 0), COUNT(*) FROM loads WHERE truck_id = ?", (item["id"],)
                    ).fetchone()
                    item["total_fuel_cost"] = round(fuel_sum, 2)
                    item["total_other_expenses"] = round(exp_sum, 2)
                    item["total_revenue"] = round(load_rev[0], 2)
                    item["load_count"] = load_rev[1]
                    trucks.append(item)
                self._send_json(200, {"trucks": trucks})
            return

        if path == "/api/drivers":
            user = self._require_auth("drivers:read", "drivers:read_own")
            if not user:
                return
            with db_session(self.db_path) as conn:
                if user["role"] == "Driver":
                    rows = conn.execute("SELECT * FROM drivers WHERE id = ?", (user["driver_id"],)).fetchall()
                else:
                    rows = conn.execute("SELECT * FROM drivers ORDER BY full_name").fetchall()
                drivers = []
                for r in rows:
                    d = dict(r)
                    trk = conn.execute(
                        "SELECT id, unit_number, model, status FROM trucks WHERE driver_id = ?", (d["id"],)
                    ).fetchone()
                    d["truck"] = dict(trk) if trk else None
                    stats = conn.execute(
                        "SELECT COUNT(*), COALESCE(SUM(driver_pay), 0) FROM loads WHERE driver_id = ?", (d["id"],)
                    ).fetchone()
                    d["load_count"] = stats[0]
                    d["total_earnings"] = round(stats[1], 2)
                    drivers.append(d)
                self._send_json(200, {"drivers": drivers})
            return

        if path == "/api/brokers":
            user = self._require_auth("brokers:read", "brokers:read_own")
            if not user:
                return
            with db_session(self.db_path) as conn:
                if user["role"] == "Broker":
                    rows = conn.execute("SELECT * FROM brokers WHERE id = ?", (user["broker_id"],)).fetchall()
                else:
                    rows = conn.execute("SELECT * FROM brokers ORDER BY company_name").fetchall()
                brokers = []
                for r in rows:
                    b = dict(r)
                    lstats = conn.execute(
                        "SELECT COUNT(*), COALESCE(SUM(rate_gross), 0) FROM loads WHERE broker_id = ?", (b["id"],)
                    ).fetchone()
                    debt = conn.execute(
                        "SELECT COALESCE(SUM(amount - paid_amount), 0) FROM invoices WHERE broker_id = ? AND status != 'Paid'",
                        (b["id"],),
                    ).fetchone()[0]
                    terms_days = parse_terms_days(b["payment_terms"])
                    b["load_count"] = lstats[0]
                    b["total_revenue"] = round(lstats[1], 2)
                    b["outstanding_debt"] = round(debt, 2)
                    b["timeliness"] = "Vaqtida to'laydi" if b["avg_days_to_pay"] <= terms_days else "Kechiktiradi"
                    brokers.append(b)
                self._send_json(200, {"brokers": brokers})
            return

        if path == "/api/loads":
            user = self._require_auth("loads:read", "loads:read_own")
            if not user:
                return
            status_filter = qs.get("status", [None])[0]
            with db_session(self.db_path) as conn:
                sql = "SELECT * FROM loads"
                conds = []
                params: list[Any] = []
                if user["role"] == "Driver":
                    conds.append("driver_id = ?")
                    params.append(user["driver_id"])
                elif user["role"] == "Broker":
                    conds.append("broker_id = ?")
                    params.append(user["broker_id"])
                if status_filter:
                    conds.append("status = ?")
                    params.append(status_filter)
                if conds:
                    sql += " WHERE " + " AND ".join(conds)
                sql += " ORDER BY id DESC"
                rows = conn.execute(sql, params).fetchall()
                loads = [enrich_load(conn, r) for r in rows]
                self._send_json(200, {"loads": loads})
            return

        if path == "/api/expenses":
            user = self._require_auth("finance:read", "finance:driver_expense")
            if not user:
                return
            with db_session(self.db_path) as conn:
                if user["role"] == "Driver":
                    rows = conn.execute(
                        """SELECT e.*, l.load_code, t.unit_number FROM expenses e
                           LEFT JOIN loads l ON e.load_id = l.id
                           LEFT JOIN trucks t ON e.truck_id = t.id
                           WHERE e.driver_id = ? ORDER BY e.id DESC""",
                        (user["driver_id"],),
                    ).fetchall()
                else:
                    rows = conn.execute(
                        """SELECT e.*, l.load_code, t.unit_number, d.full_name AS driver_name FROM expenses e
                           LEFT JOIN loads l ON e.load_id = l.id
                           LEFT JOIN trucks t ON e.truck_id = t.id
                           LEFT JOIN drivers d ON e.driver_id = d.id
                           ORDER BY e.id DESC"""
                    ).fetchall()
                self._send_json(200, {"expenses": [dict(r) for r in rows]})
            return

        if path == "/api/fuel":
            user = self._require_auth("fuel:read")
            if not user:
                return
            with db_session(self.db_path) as conn:
                rows = conn.execute(
                    """SELECT f.*, t.unit_number, d.full_name AS driver_name, l.load_code
                       FROM fuel_logs f
                       LEFT JOIN trucks t ON f.truck_id = t.id
                       LEFT JOIN drivers d ON f.driver_id = d.id
                       LEFT JOIN loads l ON f.load_id = l.id
                       ORDER BY f.id DESC"""
                ).fetchall()
                by_state = conn.execute(
                    """SELECT state_code, COUNT(*) AS stops, ROUND(AVG(price_per_gallon), 2) AS avg_price,
                       ROUND(SUM(gallons), 1) AS total_gallons, ROUND(SUM(total_cost), 2) AS total_spent
                       FROM fuel_logs WHERE state_code != '' GROUP BY state_code ORDER BY avg_price ASC"""
                ).fetchall()
                self._send_json(200, {
                    "fuel_logs": [dict(r) for r in rows],
                    "price_comparison": [dict(r) for r in by_state],
                })
            return

        if path == "/api/documents":
            user = self._require_auth("docs:read", "docs:read_own")
            if not user:
                return
            with db_session(self.db_path) as conn:
                if user["role"] == "Driver":
                    rows = conn.execute(
                        """SELECT d.*, l.load_code FROM documents d LEFT JOIN loads l ON d.load_id = l.id
                           WHERE d.driver_id = ? OR d.load_id IN (SELECT id FROM loads WHERE driver_id = ?)
                           ORDER BY d.id DESC""",
                        (user["driver_id"], user["driver_id"]),
                    ).fetchall()
                elif user["role"] == "Broker":
                    rows = conn.execute(
                        """SELECT d.*, l.load_code FROM documents d LEFT JOIN loads l ON d.load_id = l.id
                           WHERE d.broker_id = ? OR d.load_id IN (SELECT id FROM loads WHERE broker_id = ?)
                           ORDER BY d.id DESC""",
                        (user["broker_id"], user["broker_id"]),
                    ).fetchall()
                else:
                    rows = conn.execute(
                        """SELECT d.*, l.load_code, drv.full_name AS driver_name, t.unit_number, b.company_name AS broker_name
                           FROM documents d
                           LEFT JOIN loads l ON d.load_id = l.id
                           LEFT JOIN drivers drv ON d.driver_id = drv.id
                           LEFT JOIN trucks t ON d.truck_id = t.id
                           LEFT JOIN brokers b ON d.broker_id = b.id
                           ORDER BY d.id DESC"""
                    ).fetchall()
                self._send_json(200, {"documents": [dict(r) for r in rows]})
            return

        m_doc_dl = re.match(r"^/api/documents/(\d+)/download$", path)
        if m_doc_dl:
            user = self._require_auth("docs:read", "docs:read_own")
            if not user:
                return
            doc_id = int(m_doc_dl.group(1))
            with db_session(self.db_path) as conn:
                doc = conn.execute("SELECT * FROM documents WHERE id = ?", (doc_id,)).fetchone()
                if not doc:
                    self._send_json(404, {"error": "Hujjat topilmadi"})
                    return
                if user["role"] == "Driver":
                    own = doc["driver_id"] == user["driver_id"] or (
                        doc["load_id"]
                        and conn.execute(
                            "SELECT 1 FROM loads WHERE id = ? AND driver_id = ?",
                            (doc["load_id"], user["driver_id"]),
                        ).fetchone()
                    )
                    if not own:
                        self._send_json(403, {"error": "Ruxsat yo'q"})
                        return
                elif user["role"] == "Broker":
                    own = doc["broker_id"] == user["broker_id"] or (
                        doc["load_id"]
                        and conn.execute(
                            "SELECT 1 FROM loads WHERE id = ? AND broker_id = ?",
                            (doc["load_id"], user["broker_id"]),
                        ).fetchone()
                    )
                    if not own:
                        self._send_json(403, {"error": "Ruxsat yo'q"})
                        return

                fpath = (UPLOAD_DIR / doc["file_path"]).resolve()
                if not str(fpath).startswith(str(UPLOAD_DIR.resolve())) or not fpath.is_file():
                    self._send_json(404, {"error": "Fayl diskda topilmadi"})
                    return
                self._send_bytes(200, fpath.read_bytes(), doc["mime_type"] or "application/octet-stream", doc["file_name"])
            return

        if path == "/api/invoices":
            user = self._require_auth("invoices:read", "invoices:read_own")
            if not user:
                return
            with db_session(self.db_path) as conn:
                sql = """SELECT i.*, l.load_code, l.pickup_city, l.delivery_city, l.miles,
                                b.company_name AS broker_name, b.mc_number, b.email AS broker_email, b.payment_terms
                         FROM invoices i
                         LEFT JOIN loads l ON i.load_id = l.id
                         LEFT JOIN brokers b ON i.broker_id = b.id"""
                params_inv: list[Any] = []
                if user["role"] == "Broker":
                    sql += " WHERE i.broker_id = ?"
                    params_inv.append(user["broker_id"])
                sql += " ORDER BY i.id DESC"
                rows = conn.execute(sql, params_inv).fetchall()
                self._send_json(200, {"invoices": [dict(r) for r in rows]})
            return

        m_inv_pdf = re.match(r"^/api/invoices/(\d+)/pdf$", path)
        if m_inv_pdf:
            user = self._require_auth("invoices:read", "invoices:read_own")
            if not user:
                return
            inv_id = int(m_inv_pdf.group(1))
            with db_session(self.db_path) as conn:
                inv = conn.execute(
                    """SELECT i.*, l.load_code, l.pickup_city, l.delivery_city, l.pickup_address,
                              l.delivery_address, l.miles,
                              b.company_name AS broker_name, b.mc_number, b.email AS broker_email, b.payment_terms
                       FROM invoices i
                       LEFT JOIN loads l ON i.load_id = l.id
                       LEFT JOIN brokers b ON i.broker_id = b.id
                       WHERE i.id = ?""",
                    (inv_id,),
                ).fetchone()
                if not inv:
                    self._send_json(404, {"error": "Invoice topilmadi"})
                    return
                if user["role"] == "Broker" and inv["broker_id"] != user["broker_id"]:
                    self._send_json(403, {"error": "Ruxsat yo'q"})
                    return
                pdf_bytes = generate_invoice_pdf(dict(inv))
                self._send_bytes(200, pdf_bytes, "application/pdf", f"{inv['invoice_number']}.pdf")
            return

        if path == "/api/settlements":
            user = self._require_auth("finance:read", "drivers:read_own")
            if not user:
                return
            with db_session(self.db_path) as conn:
                if user["role"] == "Driver":
                    rows = conn.execute(
                        """SELECT s.*, d.full_name AS driver_name FROM settlements s
                           JOIN drivers d ON s.driver_id = d.id
                           WHERE s.driver_id = ? ORDER BY s.id DESC""",
                        (user["driver_id"],),
                    ).fetchall()
                else:
                    rows = conn.execute(
                        """SELECT s.*, d.full_name AS driver_name FROM settlements s
                           JOIN drivers d ON s.driver_id = d.id ORDER BY s.id DESC"""
                    ).fetchall()
                self._send_json(200, {"settlements": [dict(r) for r in rows]})
            return

        if path == "/api/gps/map":
            user = self._require_auth("gps:read", "loads:read", "loads:read_own")
            if not user:
                return
            with db_session(self.db_path) as conn:
                trucks = [
                    dict(r)
                    for r in conn.execute(
                        """SELECT t.*, d.full_name AS driver_name, d.phone AS driver_phone, d.hos_hours_remaining
                           FROM trucks t LEFT JOIN drivers d ON t.driver_id = d.id"""
                    ).fetchall()
                ]
                loads = [
                    enrich_load(conn, r)
                    for r in conn.execute(
                        "SELECT * FROM loads WHERE status IN ('Booked', 'Picked Up', 'In Transit')"
                    ).fetchall()
                ]
                if user["role"] == "Driver":
                    trucks = [t for t in trucks if t["driver_id"] == user["driver_id"]]
                    loads = [l for l in loads if l["driver_id"] == user["driver_id"]]
                self._send_json(200, {"trucks": trucks, "active_loads": loads})
            return

        if path == "/api/chat":
            user = self._require_auth("chat:read")
            if not user:
                return
            driver_id = qs.get("driver_id", [None])[0]
            load_id = qs.get("load_id", [None])[0]
            with db_session(self.db_path) as conn:
                sql = "SELECT * FROM chat_messages"
                conds = []
                params_c: list[Any] = []
                if user["role"] == "Driver":
                    conds.append("driver_id = ?")
                    params_c.append(user["driver_id"])
                elif driver_id:
                    conds.append("driver_id = ?")
                    params_c.append(int(driver_id))
                if load_id:
                    conds.append("load_id = ?")
                    params_c.append(int(load_id))
                if conds:
                    sql += " WHERE " + " AND ".join(conds)
                sql += " ORDER BY id ASC LIMIT 100"
                rows = conn.execute(sql, params_c).fetchall()
                self._send_json(200, {"messages": [dict(r) for r in rows]})
            return

        if path == "/api/notifications":
            user = self._require_auth("notifications:read")
            if not user:
                return
            with db_session(self.db_path) as conn:
                alerts = compute_dynamic_alerts(conn, user["role"])
                self._send_json(200, {"notifications": alerts})
            return

        if path == "/api/ai/load-finder":
            user = self._require_auth("ai:use")
            if not user:
                return
            truck_id = int(qs.get("truck_id", ["3"])[0])
            with db_session(self.db_path) as conn:
                self._send_json(200, ai_load_finder(conn, truck_id))
            return

        if path == "/api/ai/brokers":
            user = self._require_auth("ai:use")
            if not user:
                return
            with db_session(self.db_path) as conn:
                self._send_json(200, {"brokers": ai_broker_analysis(conn)})
            return

        if path == "/api/ai/dispatcher-assistant":
            user = self._require_auth("ai:use")
            if not user:
                return
            load_id = int(qs.get("load_id", ["7"])[0])
            with db_session(self.db_path) as conn:
                self._send_json(200, ai_dispatcher_assistant(conn, load_id))
            return

        if path == "/api/ai/alerts":
            user = self._require_auth("ai:use")
            if not user:
                return
            with db_session(self.db_path) as conn:
                self._send_json(200, {"alerts": ai_alerts(conn)})
            return

        self._send_json(404, {"error": "API endpoint topilmadi"})

    # ---------- API POST ----------

    def _handle_api_post(self, path: str, qs: dict[str, list[str]]) -> None:
        if path == "/api/login":
            data = self._read_json()
            username = (data.get("username") or "").strip()
            password = data.get("password") or ""
            with db_session(self.db_path) as conn:
                row = conn.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()
                if not row or not row["is_active"] or not verify_password(password, row["password_hash"]):
                    self._send_json(401, {"error": "Login yoki parol noto'g'ri"})
                    return
                user_dict = {
                    "id": row["id"],
                    "username": row["username"],
                    "full_name": row["full_name"],
                    "role": row["role"],
                    "phone": row["phone"],
                    "email": row["email"],
                    "driver_id": row["driver_id"],
                    "broker_id": row["broker_id"],
                }
                token = create_token(user_dict)
                self._send_json(200, {"token": token, "user": user_dict})
            return

        if path == "/api/users":
            user = self._require_auth("users:write")
            if not user:
                return
            data = self._read_json()
            username = (data.get("username") or "").strip()
            password = data.get("password") or "123456"
            role = data.get("role") or "Dispatcher"
            if not username or role not in ROLES:
                self._send_json(400, {"error": "Username va to'g'ri rol kiriting"})
                return
            try:
                with db_session(self.db_path) as conn:
                    cur = conn.execute(
                        """INSERT INTO users (username, password_hash, full_name, role, phone, email, driver_id, broker_id, is_active, created_at)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)""",
                        (
                            username,
                            hash_password(password),
                            data.get("full_name") or username,
                            role,
                            data.get("phone") or "",
                            data.get("email") or "",
                            data.get("driver_id") or None,
                            data.get("broker_id") or None,
                            _now_dt(),
                        ),
                    )
                    self._send_json(201, {"id": cur.lastrowid})
            except sqlite3.IntegrityError:
                self._send_json(409, {"error": "Bunday username allaqachon mavjud"})
            return

        if path == "/api/trucks":
            user = self._require_auth("fleet:write")
            if not user:
                return
            data = self._read_json()
            if not data.get("unit_number") or not data.get("model"):
                self._send_json(400, {"error": "Truck raqami va modeli majburiy"})
                return
            try:
                with db_session(self.db_path) as conn:
                    cur = conn.execute(
                        """INSERT INTO trucks (unit_number, model, year, vin, trailer_number, trailer_type, driver_id,
                           status, condition_note, odometer, avg_mpg, next_service_date, insurance_expiry,
                           current_lat, current_lng, current_city, last_gps_at, created_at)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                        (
                            data["unit_number"].strip(),
                            data["model"].strip(),
                            int(data.get("year") or 2023),
                            data.get("vin") or "",
                            data.get("trailer_number") or "",
                            data.get("trailer_type") or "Dry Van",
                            data.get("driver_id") or None,
                            data.get("status") or "Available",
                            data.get("condition_note") or "Yaxshi holatda",
                            int(data.get("odometer") or 0),
                            float(data.get("avg_mpg") or 6.8),
                            data.get("next_service_date") or (_today()),
                            data.get("insurance_expiry") or "",
                            float(data.get("current_lat") or 41.8781),
                            float(data.get("current_lng") or -87.6298),
                            data.get("current_city") or "Chicago, IL",
                            _now_dt(),
                            _now_dt(),
                        ),
                    )
                    self._send_json(201, {"id": cur.lastrowid})
            except sqlite3.IntegrityError:
                self._send_json(409, {"error": "Bu truck raqami allaqachon ro'yxatdan o'tgan"})
            return

        if path == "/api/drivers":
            user = self._require_auth("drivers:write")
            if not user:
                return
            data = self._read_json()
            if not data.get("full_name") or not data.get("phone") or not data.get("cdl_number"):
                self._send_json(400, {"error": "Ism, telefon va CDL raqami majburiy"})
                return
            with db_session(self.db_path) as conn:
                cur = conn.execute(
                    """INSERT INTO drivers (full_name, phone, email, cdl_number, cdl_expiry, hos_status,
                       hos_hours_remaining, pay_type, pay_rate, current_lat, current_lng, current_city,
                       last_gps_at, status, created_at)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', ?)""",
                    (
                        data["full_name"].strip(),
                        data["phone"].strip(),
                        data.get("email") or "",
                        data["cdl_number"].strip(),
                        data.get("cdl_expiry") or _today(),
                        data.get("hos_status") or "Off Duty",
                        float(data.get("hos_hours_remaining") or 11.0),
                        data.get("pay_type") or "percent",
                        float(data.get("pay_rate") or 28.0),
                        float(data.get("current_lat") or 41.8781),
                        float(data.get("current_lng") or -87.6298),
                        data.get("current_city") or "Chicago, IL",
                        _now_dt(),
                        _now_dt(),
                    ),
                )
                self._send_json(201, {"id": cur.lastrowid})
            return

        if path == "/api/brokers":
            user = self._require_auth("brokers:write")
            if not user:
                return
            data = self._read_json()
            if not data.get("company_name") or not data.get("mc_number"):
                self._send_json(400, {"error": "Kompaniya nomi va MC raqami majburiy"})
                return
            with db_session(self.db_path) as conn:
                cur = conn.execute(
                    """INSERT INTO brokers (company_name, mc_number, contact_name, phone, email, payment_terms, rating, avg_days_to_pay, notes, created_at)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    (
                        data["company_name"].strip(),
                        data["mc_number"].strip(),
                        data.get("contact_name") or "",
                        data.get("phone") or "",
                        data.get("email") or "",
                        data.get("payment_terms") or "Net 30",
                        float(data.get("rating") or 4.5),
                        int(data.get("avg_days_to_pay") or 30),
                        data.get("notes") or "",
                        _now_dt(),
                    ),
                )
                self._send_json(201, {"id": cur.lastrowid})
            return

        if path == "/api/loads":
            user = self._require_auth("loads:write")
            if not user:
                return
            data = self._read_json()
            if not data.get("pickup_address") or not data.get("delivery_address"):
                self._send_json(400, {"error": "Pickup va Delivery manzillari majburiy"})
                return
            load_code = (data.get("load_code") or "").strip() or f"LD-{datetime.now().strftime('%y%m%d')}-{uuid.uuid4().hex[:4].upper()}"
            truck_id = data.get("truck_id") or None
            driver_id = data.get("driver_id") or None
            status = data.get("status") or ("Booked" if (truck_id and driver_id) else "Available")
            with db_session(self.db_path) as conn:
                try:
                    cur = conn.execute(
                        """INSERT INTO loads (
                            load_code, broker_id, truck_id, driver_id,
                            pickup_address, pickup_city, pickup_lat, pickup_lng, pickup_time,
                            delivery_address, delivery_city, delivery_lat, delivery_lng, delivery_time,
                            rate_gross, miles, deadhead_miles, driver_pay, fuel_cost, dispatch_percent,
                            broker_fee, toll_cost, repair_cost, status, accepted_by_driver, notes, created_at, updated_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)""",
                        (
                            load_code,
                            data.get("broker_id") or None,
                            truck_id,
                            driver_id,
                            data["pickup_address"].strip(),
                            data.get("pickup_city") or data["pickup_address"].split(",")[-1].strip(),
                            data.get("pickup_lat") or 41.8781,
                            data.get("pickup_lng") or -87.6298,
                            data.get("pickup_time") or _now_dt(),
                            data["delivery_address"].strip(),
                            data.get("delivery_city") or data["delivery_address"].split(",")[-1].strip(),
                            data.get("delivery_lat") or 32.7767,
                            data.get("delivery_lng") or -96.7970,
                            data.get("delivery_time") or _now_dt(),
                            float(data.get("rate_gross") or 0),
                            float(data.get("miles") or 0),
                            float(data.get("deadhead_miles") or 0),
                            float(data.get("driver_pay") or 0),
                            float(data.get("fuel_cost") or 0),
                            float(data.get("dispatch_percent") if data.get("dispatch_percent") is not None else 8.0),
                            float(data.get("broker_fee") or 0),
                            float(data.get("toll_cost") or 0),
                            float(data.get("repair_cost") or 0),
                            status,
                            data.get("notes") or "",
                            _now_dt(),
                            _now_dt(),
                        ),
                    )
                    if truck_id and status in ("Booked", "Picked Up", "In Transit"):
                        conn.execute("UPDATE trucks SET status = 'On Load' WHERE id = ?", (truck_id,))
                    row = conn.execute("SELECT * FROM loads WHERE id = ?", (cur.lastrowid,)).fetchone()
                    self._send_json(201, {"load": enrich_load(conn, row)})
                except sqlite3.IntegrityError:
                    self._send_json(409, {"error": "Bu Load ID allaqachon mavjud"})
            return

        m_assign = re.match(r"^/api/loads/(\d+)/assign$", path)
        if m_assign:
            user = self._require_auth("loads:assign")
            if not user:
                return
            load_id = int(m_assign.group(1))
            data = self._read_json()
            truck_id = data.get("truck_id")
            driver_id = data.get("driver_id")
            if not truck_id:
                self._send_json(400, {"error": "Truck tanlanishi kerak"})
                return
            with db_session(self.db_path) as conn:
                ld = conn.execute("SELECT * FROM loads WHERE id = ?", (load_id,)).fetchone()
                if not ld:
                    self._send_json(404, {"error": "Yuk topilmadi"})
                    return
                if not driver_id:
                    trk = conn.execute("SELECT driver_id FROM trucks WHERE id = ?", (truck_id,)).fetchone()
                    driver_id = trk["driver_id"] if trk else None
                # Auto-estimate driver pay if currently 0
                driver_pay = float(ld["driver_pay"] or 0)
                if driver_pay == 0 and driver_id:
                    drv = conn.execute("SELECT pay_type, pay_rate FROM drivers WHERE id = ?", (driver_id,)).fetchone()
                    if drv:
                        if drv["pay_type"] == "percent":
                            driver_pay = round(float(ld["rate_gross"]) * (float(drv["pay_rate"]) / 100.0), 2)
                        else:
                            driver_pay = round(float(ld["miles"]) * float(drv["pay_rate"]), 2)
                conn.execute(
                    """UPDATE loads SET truck_id = ?, driver_id = ?, driver_pay = ?, status = 'Booked', updated_at = ?
                       WHERE id = ?""",
                    (truck_id, driver_id, driver_pay, _now_dt(), load_id),
                )
                conn.execute("UPDATE trucks SET status = 'On Load' WHERE id = ?", (truck_id,))
                create_notification(
                    conn,
                    "load_assigned",
                    "info",
                    f"Yangi yuk biriktirildi: {ld['load_code']}",
                    f"{ld['pickup_city']} -> {ld['delivery_city']} yuki truck #{truck_id} ga biriktirildi.",
                    "Driver,Dispatcher",
                    "load",
                    load_id,
                )
                updated = conn.execute("SELECT * FROM loads WHERE id = ?", (load_id,)).fetchone()
                self._send_json(200, {"load": enrich_load(conn, updated)})
            return

        m_status = re.match(r"^/api/loads/(\d+)/status$", path)
        if m_status:
            user = self._require_auth("loads:write", "loads:driver_update")
            if not user:
                return
            load_id = int(m_status.group(1))
            data = self._read_json()
            new_status = data.get("status")
            accept_flag = data.get("accept")
            notes_append = data.get("notes")
            with db_session(self.db_path) as conn:
                ld = conn.execute("SELECT * FROM loads WHERE id = ?", (load_id,)).fetchone()
                if not ld:
                    self._send_json(404, {"error": "Yuk topilmadi"})
                    return
                if user["role"] == "Driver" and ld["driver_id"] != user["driver_id"]:
                    self._send_json(403, {"error": "Bu yuk sizga biriktirilmagan"})
                    return
                if new_status and new_status not in LOAD_STATUSES:
                    self._send_json(400, {"error": "Noto'g'ri yuk statusi"})
                    return

                target_status = new_status or ld["status"]
                accepted = 1 if accept_flag else ld["accepted_by_driver"]
                notes_val = ld["notes"]
                if notes_append:
                    notes_val = f"{notes_val}\n[{user['full_name']}]: {notes_append}".strip()

                conn.execute(
                    "UPDATE loads SET status = ?, accepted_by_driver = ?, notes = ?, updated_at = ? WHERE id = ?",
                    (target_status, accepted, notes_val, _now_dt(), load_id),
                )

                # Sync truck status on completion
                if ld["truck_id"]:
                    if target_status in ("Delivered", "Paid"):
                        other_active = conn.execute(
                            """SELECT COUNT(*) FROM loads
                               WHERE truck_id = ? AND id != ? AND status IN ('Booked', 'Picked Up', 'In Transit')""",
                            (ld["truck_id"], load_id),
                        ).fetchone()[0]
                        if other_active == 0:
                            conn.execute("UPDATE trucks SET status = 'Available' WHERE id = ?", (ld["truck_id"],))
                    elif target_status in ("Booked", "Picked Up", "In Transit"):
                        conn.execute("UPDATE trucks SET status = 'On Load' WHERE id = ?", (ld["truck_id"],))

                if new_status and new_status != ld["status"]:
                    create_notification(
                        conn,
                        "status_change",
                        "info",
                        f"Yuk statusi o'zgardi: {ld['load_code']}",
                        f"{user['full_name']} statusni '{ld['status']}' dan '{target_status}' ga o'zgartirdi.",
                        "Owner,Dispatcher,Accountant",
                        "load",
                        load_id,
                    )

                updated = conn.execute("SELECT * FROM loads WHERE id = ?", (load_id,)).fetchone()
                self._send_json(200, {"load": enrich_load(conn, updated)})
            return

        if path == "/api/expenses":
            user = self._require_auth("finance:write", "finance:driver_expense")
            if not user:
                return
            data = self._read_json()
            amount = float(data.get("amount") or 0)
            category = (data.get("category") or "Other").strip()
            load_id = data.get("load_id") or None
            truck_id = data.get("truck_id") or None
            driver_id = user["driver_id"] if user["role"] == "Driver" else (data.get("driver_id") or None)
            if amount <= 0:
                self._send_json(400, {"error": "Xarajat summasi 0 dan katta bo'lishi kerak"})
                return
            with db_session(self.db_path) as conn:
                if load_id and not truck_id:
                    ld = conn.execute("SELECT truck_id FROM loads WHERE id = ?", (load_id,)).fetchone()
                    if ld:
                        truck_id = ld["truck_id"]
                cur = conn.execute(
                    """INSERT INTO expenses (load_id, truck_id, driver_id, category, amount, description, expense_date, created_by, created_at)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    (
                        load_id,
                        truck_id,
                        driver_id,
                        category,
                        amount,
                        data.get("description") or "",
                        data.get("expense_date") or _today(),
                        user["id"],
                        _now_dt(),
                    ),
                )
                # Reflect directly in load financial fields
                if load_id:
                    col_map = {
                        "Fuel": "fuel_cost",
                        "Toll": "toll_cost",
                        "Repair": "repair_cost",
                        "Broker Fee": "broker_fee",
                    }
                    if category in col_map:
                        col = col_map[category]
                        conn.execute(f"UPDATE loads SET {col} = {col} + ? WHERE id = ?", (amount, load_id))
                self._send_json(201, {"id": cur.lastrowid})
            return

        if path == "/api/fuel":
            user = self._require_auth("fuel:write", "finance:driver_expense")
            if not user:
                return
            data = self._read_json()
            truck_id = data.get("truck_id")
            gallons = float(data.get("gallons") or 0)
            ppg = float(data.get("price_per_gallon") or 0)
            miles_driven = float(data.get("miles_driven") or 0)
            if not truck_id or gallons <= 0 or ppg <= 0:
                self._send_json(400, {"error": "Truck, gallon va narx majburiy"})
                return
            total_cost = round(gallons * ppg, 2)
            mpg = round(miles_driven / gallons, 2) if miles_driven > 0 else 0.0
            with db_session(self.db_path) as conn:
                load_id = data.get("load_id") or None
                cur = conn.execute(
                    """INSERT INTO fuel_logs (truck_id, load_id, driver_id, station_name, state_code, gallons,
                       price_per_gallon, total_cost, miles_driven, mpg, fuel_card_ref, fueled_at, created_at)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    (
                        truck_id,
                        load_id,
                        data.get("driver_id") or user.get("driver_id"),
                        data.get("station_name") or "Truck Stop",
                        (data.get("state_code") or "").upper()[:2],
                        gallons,
                        ppg,
                        total_cost,
                        miles_driven,
                        mpg,
                        data.get("fuel_card_ref") or "",
                        data.get("fueled_at") or _now_dt(),
                        _now_dt(),
                    ),
                )
                if mpg > 0:
                    conn.execute("UPDATE trucks SET avg_mpg = ? WHERE id = ?", (mpg, truck_id))
                if load_id:
                    conn.execute("UPDATE loads SET fuel_cost = fuel_cost + ? WHERE id = ?", (total_cost, load_id))
                self._send_json(201, {"id": cur.lastrowid, "total_cost": total_cost, "mpg": mpg})
            return

        if path == "/api/documents":
            user = self._require_auth("docs:write", "docs:write_own")
            if not user:
                return
            data = self._read_json()
            category = data.get("category") or "BOL"
            title = data.get("title") or f"{category} Hujjati"
            file_name = data.get("file_name") or f"{category.lower()}.txt"
            content_b64 = data.get("content_base64") or ""
            mime_type = data.get("mime_type") or "application/octet-stream"
            load_id = data.get("load_id") or None

            if content_b64:
                if "," in content_b64 and content_b64.startswith("data:"):
                    header, b64_part = content_b64.split(",", 1)
                    m_mime = re.search(r"data:([^;]+);", header)
                    if m_mime:
                        mime_type = m_mime.group(1)
                    raw_bytes = base64.b64decode(b64_part)
                else:
                    raw_bytes = base64.b64decode(content_b64)
            else:
                raw_bytes = (data.get("text_content") or f"{title} - {file_name}").encode("utf-8")
                mime_type = "text/plain"

            stored_name = _safe_filename(file_name)
            UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
            (UPLOAD_DIR / stored_name).write_bytes(raw_bytes)

            with db_session(self.db_path) as conn:
                if user["role"] == "Driver" and load_id:
                    own = conn.execute(
                        "SELECT 1 FROM loads WHERE id = ? AND driver_id = ?", (load_id, user["driver_id"])
                    ).fetchone()
                    if not own:
                        self._send_json(403, {"error": "Faqat o'z yuklaringizga hujjat yuklay olasiz"})
                        return
                cur = conn.execute(
                    """INSERT INTO documents (category, title, file_name, file_path, mime_type, load_id, driver_id, truck_id, broker_id, expiry_date, uploaded_by, created_at)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    (
                        category,
                        title,
                        file_name,
                        stored_name,
                        mime_type,
                        load_id,
                        user["driver_id"] if user["role"] == "Driver" else (data.get("driver_id") or None),
                        data.get("truck_id") or None,
                        data.get("broker_id") or None,
                        data.get("expiry_date") or None,
                        user["id"],
                        _now_dt(),
                    ),
                )
                self._send_json(201, {"id": cur.lastrowid, "file_name": file_name})
            return

        if path == "/api/invoices":
            user = self._require_auth("invoices:write")
            if not user:
                return
            data = self._read_json()
            load_id = data.get("load_id")
            if not load_id:
                self._send_json(400, {"error": "load_id majburiy"})
                return
            with db_session(self.db_path) as conn:
                ld = conn.execute(
                    """SELECT l.*, b.payment_terms FROM loads l LEFT JOIN brokers b ON l.broker_id = b.id WHERE l.id = ?""",
                    (load_id,),
                ).fetchone()
                if not ld:
                    self._send_json(404, {"error": "Yuk topilmadi"})
                    return
                existing = conn.execute("SELECT id FROM invoices WHERE load_id = ?", (load_id,)).fetchone()
                if existing:
                    self._send_json(409, {"error": "Bu yuk uchun invoice allaqachon yaratilgan"})
                    return
                terms_days = parse_terms_days(ld["payment_terms"] or "Net 30")
                issue_date = _today()
                due_date = (datetime.now() + timedelta(days=terms_days)).strftime("%Y-%m-%d")
                cnt = conn.execute("SELECT COUNT(*) FROM invoices").fetchone()[0] + 1
                inv_num = f"INV-{datetime.now().strftime('%Y')}-{cnt:03d}-{uuid.uuid4().hex[:3].upper()}"
                cur = conn.execute(
                    """INSERT INTO invoices (invoice_number, load_id, broker_id, amount, issue_date, due_date, status, notes, created_at)
                       VALUES (?, ?, ?, ?, ?, ?, 'Unpaid', ?, ?)""",
                    (inv_num, load_id, ld["broker_id"], ld["rate_gross"], issue_date, due_date, data.get("notes") or "", _now_dt()),
                )
                self._send_json(201, {"id": cur.lastrowid, "invoice_number": inv_num})
            return

        m_inv_pay = re.match(r"^/api/invoices/(\d+)/pay$", path)
        if m_inv_pay:
            user = self._require_auth("invoices:write")
            if not user:
                return
            inv_id = int(m_inv_pay.group(1))
            data = self._read_json()
            with db_session(self.db_path) as conn:
                inv = conn.execute("SELECT * FROM invoices WHERE id = ?", (inv_id,)).fetchone()
                if not inv:
                    self._send_json(404, {"error": "Invoice topilmadi"})
                    return
                paid_amount = float(data.get("paid_amount") or inv["amount"])
                conn.execute(
                    "UPDATE invoices SET status = 'Paid', paid_at = ?, paid_amount = ? WHERE id = ?",
                    (_today(), paid_amount, inv_id),
                )
                conn.execute("UPDATE loads SET status = 'Paid', updated_at = ? WHERE id = ?", (_now_dt(), inv["load_id"]))
                self._send_json(200, {"status": "Paid", "paid_amount": paid_amount})
            return

        m_inv_fact = re.match(r"^/api/invoices/(\d+)/factoring$", path)
        if m_inv_fact:
            user = self._require_auth("invoices:write")
            if not user:
                return
            inv_id = int(m_inv_fact.group(1))
            data = self._read_json()
            company = data.get("factoring_company") or "Apex Capital Factoring"
            with db_session(self.db_path) as conn:
                inv = conn.execute("SELECT * FROM invoices WHERE id = ?", (inv_id,)).fetchone()
                if not inv:
                    self._send_json(404, {"error": "Invoice topilmadi"})
                    return
                conn.execute(
                    "UPDATE invoices SET sent_to_factoring = 1, factoring_company = ?, status = 'Factored' WHERE id = ?",
                    (company, inv_id),
                )
                self._send_json(200, {"status": "Factored", "factoring_company": company})
            return

        if path == "/api/settlements":
            user = self._require_auth("finance:write")
            if not user:
                return
            data = self._read_json()
            driver_id = data.get("driver_id")
            if not driver_id:
                self._send_json(400, {"error": "driver_id majburiy"})
                return
            gross = float(data.get("gross_driver_pay") or 0)
            reimb = float(data.get("reimbursements") or 0)
            ded = float(data.get("deductions") or 0)
            net = round(gross + reimb - ded, 2)
            with db_session(self.db_path) as conn:
                cur = conn.execute(
                    """INSERT INTO settlements (driver_id, period_start, period_end, gross_driver_pay, reimbursements, deductions, net_payout, status, notes, created_at)
                       VALUES (?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?)""",
                    (
                        driver_id,
                        data.get("period_start") or _today(),
                        data.get("period_end") or _today(),
                        gross,
                        reimb,
                        ded,
                        net,
                        data.get("notes") or "",
                        _now_dt(),
                    ),
                )
                self._send_json(201, {"id": cur.lastrowid, "net_payout": net})
            return

        m_settle_pay = re.match(r"^/api/settlements/(\d+)/pay$", path)
        if m_settle_pay:
            user = self._require_auth("finance:write")
            if not user:
                return
            sid = int(m_settle_pay.group(1))
            with db_session(self.db_path) as conn:
                conn.execute("UPDATE settlements SET status = 'Paid' WHERE id = ?", (sid,))
                self._send_json(200, {"status": "Paid"})
            return

        if path == "/api/gps/update":
            user = self._require_auth("gps:write", "fleet:write")
            if not user:
                return
            data = self._read_json()
            lat = data.get("lat")
            lng = data.get("lng")
            city = data.get("city") or ""
            hos_status = data.get("hos_status")
            hos_hours = data.get("hos_hours_remaining")
            if lat is None or lng is None:
                self._send_json(400, {"error": "lat va lng koordinatalari majburiy"})
                return
            with db_session(self.db_path) as conn:
                drv_id = user["driver_id"] if user["role"] == "Driver" else data.get("driver_id")
                trk_id = data.get("truck_id")
                if drv_id:
                    conn.execute(
                        """UPDATE drivers SET current_lat = ?, current_lng = ?, current_city = ?,
                           last_gps_at = ?, hos_status = COALESCE(?, hos_status),
                           hos_hours_remaining = COALESCE(?, hos_hours_remaining)
                           WHERE id = ?""",
                        (float(lat), float(lng), city, _now_dt(), hos_status, hos_hours, drv_id),
                    )
                    conn.execute(
                        "UPDATE trucks SET current_lat = ?, current_lng = ?, current_city = ?, last_gps_at = ? WHERE driver_id = ?",
                        (float(lat), float(lng), city, _now_dt(), drv_id),
                    )
                elif trk_id:
                    conn.execute(
                        "UPDATE trucks SET current_lat = ?, current_lng = ?, current_city = ?, last_gps_at = ? WHERE id = ?",
                        (float(lat), float(lng), city, _now_dt(), trk_id),
                    )
                self._send_json(200, {"ok": True, "updated_at": _now_dt()})
            return

        if path == "/api/chat":
            user = self._require_auth("chat:write")
            if not user:
                return
            data = self._read_json()
            msg = (data.get("message") or "").strip()
            if not msg:
                self._send_json(400, {"error": "Xabar matni bo'sh bo'lishi mumkin emas"})
                return
            driver_id = user["driver_id"] if user["role"] == "Driver" else data.get("driver_id")
            load_id = data.get("load_id") or None
            with db_session(self.db_path) as conn:
                cur = conn.execute(
                    """INSERT INTO chat_messages (load_id, driver_id, sender_user_id, sender_name, sender_role, message, created_at)
                       VALUES (?, ?, ?, ?, ?, ?, ?)""",
                    (load_id, driver_id, user["id"], user["full_name"], user["role"], msg, _now_dt()),
                )
                self._send_json(201, {"id": cur.lastrowid})
            return

        m_notif_read = re.match(r"^/api/notifications/(\d+)/read$", path)
        if m_notif_read:
            user = self._require_auth("notifications:read")
            if not user:
                return
            nid = int(m_notif_read.group(1))
            with db_session(self.db_path) as conn:
                conn.execute("UPDATE notifications SET is_read = 1 WHERE id = ?", (nid,))
                self._send_json(200, {"ok": True})
            return

        if path == "/api/ai/profit":
            user = self._require_auth("ai:use")
            if not user:
                return
            data = self._read_json()
            res = ai_profit_calculator(
                rate_gross=float(data.get("rate_gross") or 0),
                miles=float(data.get("miles") or 0),
                deadhead_miles=float(data.get("deadhead_miles") or 0),
                mpg=float(data.get("mpg") or 6.8),
                fuel_price=float(data.get("fuel_price") or 3.85),
                driver_pay_pct=float(data.get("driver_pay_pct") or 28.0),
                dispatch_pct=float(data.get("dispatch_pct") or 8.0),
                toll_cost=float(data.get("toll_cost") or 0),
                broker_fee=float(data.get("broker_fee") or 0),
            )
            self._send_json(200, res)
            return

        if path == "/api/ai/route":
            user = self._require_auth("ai:use")
            if not user:
                return
            data = self._read_json()
            res = ai_route_planner(
                data.get("pickup_city") or "Chicago, IL",
                data.get("delivery_city") or "Dallas, TX",
                float(data.get("miles") or 900),
                float(data.get("mpg") or 6.8),
            )
            self._send_json(200, res)
            return

        if path == "/api/ai/document-reader":
            user = self._require_auth("ai:use")
            if not user:
                return
            data = self._read_json()
            res = ai_document_reader(data.get("text") or "")
            self._send_json(200, res)
            return

        self._send_json(404, {"error": "API endpoint topilmadi"})

    # ---------- API PATCH & DELETE ----------

    def _handle_api_patch(self, path: str) -> None:
        m_truck = re.match(r"^/api/trucks/(\d+)$", path)
        if m_truck:
            user = self._require_auth("fleet:write")
            if not user:
                return
            tid = int(m_truck.group(1))
            data = self._read_json()
            allowed = ("model", "trailer_number", "trailer_type", "driver_id", "status", "condition_note", "odometer", "avg_mpg", "next_service_date", "insurance_expiry")
            fields = {k: data[k] for k in allowed if k in data}
            if not fields:
                self._send_json(400, {"error": "Yangilash uchun maydon yo'q"})
                return
            sets = ", ".join(f"{k} = ?" for k in fields)
            with db_session(self.db_path) as conn:
                conn.execute(f"UPDATE trucks SET {sets} WHERE id = ?", (*fields.values(), tid))
                self._send_json(200, {"ok": True})
            return

        m_drv = re.match(r"^/api/drivers/(\d+)$", path)
        if m_drv:
            user = self._require_auth("drivers:write")
            if not user:
                return
            did = int(m_drv.group(1))
            data = self._read_json()
            allowed = ("full_name", "phone", "email", "cdl_number", "cdl_expiry", "hos_status", "hos_hours_remaining", "pay_type", "pay_rate", "status")
            fields = {k: data[k] for k in allowed if k in data}
            if not fields:
                self._send_json(400, {"error": "Yangilash uchun maydon yo'q"})
                return
            sets = ", ".join(f"{k} = ?" for k in fields)
            with db_session(self.db_path) as conn:
                conn.execute(f"UPDATE drivers SET {sets} WHERE id = ?", (*fields.values(), did))
                self._send_json(200, {"ok": True})
            return

        m_load = re.match(r"^/api/loads/(\d+)$", path)
        if m_load:
            user = self._require_auth("loads:write")
            if not user:
                return
            lid = int(m_load.group(1))
            data = self._read_json()
            allowed = (
                "broker_id", "truck_id", "driver_id", "pickup_address", "pickup_city", "pickup_time",
                "delivery_address", "delivery_city", "delivery_time", "rate_gross", "miles", "deadhead_miles",
                "driver_pay", "fuel_cost", "dispatch_percent", "broker_fee", "toll_cost", "repair_cost",
                "status", "notes",
            )
            fields = {k: data[k] for k in allowed if k in data}
            if not fields:
                self._send_json(400, {"error": "Yangilash uchun maydon yo'q"})
                return
            fields["updated_at"] = _now_dt()
            sets = ", ".join(f"{k} = ?" for k in fields)
            with db_session(self.db_path) as conn:
                conn.execute(f"UPDATE loads SET {sets} WHERE id = ?", (*fields.values(), lid))
                row = conn.execute("SELECT * FROM loads WHERE id = ?", (lid,)).fetchone()
                self._send_json(200, {"load": enrich_load(conn, row)})
            return

        m_usr = re.match(r"^/api/users/(\d+)$", path)
        if m_usr:
            user = self._require_auth("users:write")
            if not user:
                return
            uid = int(m_usr.group(1))
            data = self._read_json()
            fields: dict[str, Any] = {}
            for k in ("full_name", "role", "phone", "email", "is_active", "driver_id", "broker_id"):
                if k in data:
                    fields[k] = data[k]
            if data.get("password"):
                fields["password_hash"] = hash_password(data["password"])
            if not fields:
                self._send_json(400, {"error": "Yangilash uchun maydon yo'q"})
                return
            sets = ", ".join(f"{k} = ?" for k in fields)
            with db_session(self.db_path) as conn:
                conn.execute(f"UPDATE users SET {sets} WHERE id = ?", (*fields.values(), uid))
                self._send_json(200, {"ok": True})
            return

        self._send_json(404, {"error": "API endpoint topilmadi"})

    def _handle_api_delete(self, path: str) -> None:
        m_load = re.match(r"^/api/loads/(\d+)$", path)
        if m_load:
            user = self._require_auth("loads:write")
            if not user:
                return
            with db_session(self.db_path) as conn:
                conn.execute("DELETE FROM loads WHERE id = ?", (int(m_load.group(1)),))
                self._send_json(200, {"ok": True})
            return

        m_truck = re.match(r"^/api/trucks/(\d+)$", path)
        if m_truck:
            user = self._require_auth("fleet:write")
            if not user:
                return
            with db_session(self.db_path) as conn:
                conn.execute("DELETE FROM trucks WHERE id = ?", (int(m_truck.group(1)),))
                self._send_json(200, {"ok": True})
            return

        self._send_json(404, {"error": "API endpoint topilmadi"})

    # ---------- DASHBOARD BUILDER ----------

    def _build_dashboard(self, conn: sqlite3.Connection, user: dict[str, Any]) -> dict[str, Any]:
        loads = [enrich_load(conn, r) for r in conn.execute("SELECT * FROM loads").fetchall()]
        now = datetime.now()
        week_ago = now - timedelta(days=7)
        month_ago = now - timedelta(days=30)

        weekly_gross = 0.0
        weekly_net = 0.0
        monthly_gross = 0.0
        monthly_net = 0.0
        total_gross = 0.0
        total_net = 0.0
        total_miles = 0.0
        total_deadhead = 0.0

        status_counts = {s: 0 for s in LOAD_STATUSES}
        truck_profit: dict[str, dict[str, Any]] = {}
        driver_profit: dict[str, dict[str, Any]] = {}

        for ld in loads:
            st = ld["status"]
            if st in status_counts:
                status_counts[st] += 1
            total_gross += ld["gross"]
            total_net += ld["net_profit"]
            total_miles += float(ld.get("miles") or 0)
            total_deadhead += float(ld.get("deadhead_miles") or 0)

            try:
                p_dt = datetime.fromisoformat(ld["pickup_time"])
                if p_dt >= week_ago:
                    weekly_gross += ld["gross"]
                    weekly_net += ld["net_profit"]
                if p_dt >= month_ago:
                    monthly_gross += ld["gross"]
                    monthly_net += ld["net_profit"]
            except ValueError:
                pass

            if ld["truck_number"]:
                tp = truck_profit.setdefault(
                    ld["truck_number"], {"unit_number": ld["truck_number"], "gross": 0.0, "net_profit": 0.0, "loads": 0}
                )
                tp["gross"] = round(tp["gross"] + ld["gross"], 2)
                tp["net_profit"] = round(tp["net_profit"] + ld["net_profit"], 2)
                tp["loads"] += 1

            if ld["driver_name"]:
                dp = driver_profit.setdefault(
                    ld["driver_name"], {"driver_name": ld["driver_name"], "gross": 0.0, "net_profit": 0.0, "driver_pay": 0.0, "loads": 0}
                )
                dp["gross"] = round(dp["gross"] + ld["gross"], 2)
                dp["net_profit"] = round(dp["net_profit"] + ld["net_profit"], 2)
                dp["driver_pay"] = round(dp["driver_pay"] + ld["driver_pay"], 2)
                dp["loads"] += 1

        debtor_brokers = [
            dict(r)
            for r in conn.execute(
                """SELECT b.id, b.company_name, b.mc_number, b.payment_terms,
                          COUNT(i.id) AS unpaid_invoices,
                          ROUND(SUM(i.amount - i.paid_amount), 2) AS total_debt,
                          SUM(CASE WHEN i.status = 'Overdue' THEN 1 ELSE 0 END) AS overdue_count
                   FROM invoices i
                   JOIN brokers b ON i.broker_id = b.id
                   WHERE i.status != 'Paid'
                   GROUP BY b.id
                   ORDER BY total_debt DESC"""
            ).fetchall()
        ]

        trucks_summary = conn.execute(
            "SELECT status, COUNT(*) AS cnt FROM trucks GROUP BY status"
        ).fetchall()
        fleet_counts = {r["status"]: r["cnt"] for r in trucks_summary}

        alerts = compute_dynamic_alerts(conn, user["role"])

        return {
            "kpis": {
                "weekly_gross": round(weekly_gross, 2),
                "weekly_net": round(weekly_net, 2),
                "monthly_gross": round(monthly_gross, 2),
                "monthly_net": round(monthly_net, 2),
                "total_gross": round(total_gross, 2),
                "total_net": round(total_net, 2),
                "total_loads": len(loads),
                "total_miles": round(total_miles, 1),
                "empty_miles": round(total_deadhead, 1),
                "total_debt": round(sum(d["total_debt"] or 0 for d in debtor_brokers), 2),
                "alerts_count": len(alerts),
            },
            "status_counts": status_counts,
            "fleet_counts": fleet_counts,
            "profit_per_truck": sorted(truck_profit.values(), key=lambda x: x["net_profit"], reverse=True),
            "profit_per_driver": sorted(driver_profit.values(), key=lambda x: x["net_profit"], reverse=True),
            "debtor_brokers": debtor_brokers,
            "alerts_preview": alerts[:8],
        }


def run_server(host: str, port: int, db_path: Optional[Path] = None) -> ThreadingHTTPServer:
    """Create and return a configured ThreadingHTTPServer instance."""

    class ConfiguredHandler(TMSHandler):
        pass

    ConfiguredHandler.db_path = db_path
    return ThreadingHTTPServer((host, port), ConfiguredHandler)
