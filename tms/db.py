"""SQLite database schema, connection management, and realistic seed data."""

from contextlib import contextmanager
from datetime import datetime, timedelta
from pathlib import Path
import sqlite3
from typing import Iterator, Optional

from .auth import hash_password
from .config import DB_PATH, UPLOAD_DIR


SCHEMA_SQL = """
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL,
    phone TEXT DEFAULT '',
    email TEXT DEFAULT '',
    driver_id INTEGER,
    broker_id INTEGER,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS brokers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    company_name TEXT NOT NULL,
    mc_number TEXT NOT NULL,
    contact_name TEXT DEFAULT '',
    phone TEXT DEFAULT '',
    email TEXT DEFAULT '',
    payment_terms TEXT NOT NULL DEFAULT 'Net 30',
    rating REAL NOT NULL DEFAULT 4.5,
    avg_days_to_pay INTEGER NOT NULL DEFAULT 28,
    notes TEXT DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS drivers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT DEFAULT '',
    cdl_number TEXT NOT NULL,
    cdl_expiry TEXT NOT NULL,
    hos_status TEXT NOT NULL DEFAULT 'Off Duty',
    hos_hours_remaining REAL NOT NULL DEFAULT 11.0,
    pay_type TEXT NOT NULL DEFAULT 'percent',
    pay_rate REAL NOT NULL DEFAULT 28.0,
    current_lat REAL,
    current_lng REAL,
    current_city TEXT DEFAULT '',
    last_gps_at TEXT,
    status TEXT NOT NULL DEFAULT 'Active',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS trucks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    unit_number TEXT NOT NULL UNIQUE,
    model TEXT NOT NULL,
    year INTEGER NOT NULL DEFAULT 2022,
    vin TEXT DEFAULT '',
    trailer_number TEXT DEFAULT '',
    trailer_type TEXT DEFAULT 'Dry Van',
    driver_id INTEGER REFERENCES drivers(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'Available',
    condition_note TEXT DEFAULT 'Yaxshi holatda',
    odometer INTEGER NOT NULL DEFAULT 0,
    avg_mpg REAL NOT NULL DEFAULT 6.8,
    next_service_date TEXT,
    insurance_expiry TEXT,
    current_lat REAL,
    current_lng REAL,
    current_city TEXT DEFAULT '',
    last_gps_at TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS loads (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    load_code TEXT NOT NULL UNIQUE,
    broker_id INTEGER REFERENCES brokers(id) ON DELETE SET NULL,
    truck_id INTEGER REFERENCES trucks(id) ON DELETE SET NULL,
    driver_id INTEGER REFERENCES drivers(id) ON DELETE SET NULL,
    pickup_address TEXT NOT NULL,
    pickup_city TEXT DEFAULT '',
    pickup_lat REAL,
    pickup_lng REAL,
    pickup_time TEXT NOT NULL,
    delivery_address TEXT NOT NULL,
    delivery_city TEXT DEFAULT '',
    delivery_lat REAL,
    delivery_lng REAL,
    delivery_time TEXT NOT NULL,
    rate_gross REAL NOT NULL DEFAULT 0,
    miles REAL NOT NULL DEFAULT 0,
    deadhead_miles REAL NOT NULL DEFAULT 0,
    driver_pay REAL NOT NULL DEFAULT 0,
    fuel_cost REAL NOT NULL DEFAULT 0,
    dispatch_percent REAL NOT NULL DEFAULT 8.0,
    broker_fee REAL NOT NULL DEFAULT 0,
    toll_cost REAL NOT NULL DEFAULT 0,
    repair_cost REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'Available',
    accepted_by_driver INTEGER NOT NULL DEFAULT 0,
    notes TEXT DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS expenses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    load_id INTEGER REFERENCES loads(id) ON DELETE CASCADE,
    truck_id INTEGER REFERENCES trucks(id) ON DELETE CASCADE,
    driver_id INTEGER REFERENCES drivers(id) ON DELETE SET NULL,
    category TEXT NOT NULL,
    amount REAL NOT NULL,
    description TEXT DEFAULT '',
    expense_date TEXT NOT NULL,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS fuel_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    truck_id INTEGER NOT NULL REFERENCES trucks(id) ON DELETE CASCADE,
    load_id INTEGER REFERENCES loads(id) ON DELETE SET NULL,
    driver_id INTEGER REFERENCES drivers(id) ON DELETE SET NULL,
    station_name TEXT NOT NULL,
    state_code TEXT DEFAULT '',
    gallons REAL NOT NULL,
    price_per_gallon REAL NOT NULL,
    total_cost REAL NOT NULL,
    miles_driven REAL NOT NULL DEFAULT 0,
    mpg REAL NOT NULL DEFAULT 0,
    fuel_card_ref TEXT DEFAULT '',
    fueled_at TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS documents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    file_name TEXT NOT NULL,
    file_path TEXT NOT NULL,
    mime_type TEXT DEFAULT 'application/octet-stream',
    load_id INTEGER REFERENCES loads(id) ON DELETE CASCADE,
    driver_id INTEGER REFERENCES drivers(id) ON DELETE CASCADE,
    truck_id INTEGER REFERENCES trucks(id) ON DELETE CASCADE,
    broker_id INTEGER REFERENCES brokers(id) ON DELETE CASCADE,
    expiry_date TEXT,
    uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS invoices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    invoice_number TEXT NOT NULL UNIQUE,
    load_id INTEGER NOT NULL UNIQUE REFERENCES loads(id) ON DELETE CASCADE,
    broker_id INTEGER REFERENCES brokers(id) ON DELETE SET NULL,
    amount REAL NOT NULL,
    issue_date TEXT NOT NULL,
    due_date TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Unpaid',
    factoring_company TEXT DEFAULT '',
    sent_to_factoring INTEGER NOT NULL DEFAULT 0,
    paid_at TEXT,
    paid_amount REAL NOT NULL DEFAULT 0,
    notes TEXT DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settlements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    driver_id INTEGER NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
    period_start TEXT NOT NULL,
    period_end TEXT NOT NULL,
    gross_driver_pay REAL NOT NULL DEFAULT 0,
    reimbursements REAL NOT NULL DEFAULT 0,
    deductions REAL NOT NULL DEFAULT 0,
    net_payout REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'Pending',
    notes TEXT DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS chat_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    load_id INTEGER REFERENCES loads(id) ON DELETE CASCADE,
    driver_id INTEGER REFERENCES drivers(id) ON DELETE CASCADE,
    sender_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    sender_name TEXT NOT NULL,
    sender_role TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    notif_type TEXT NOT NULL,
    severity TEXT NOT NULL DEFAULT 'info',
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    target_roles TEXT NOT NULL DEFAULT 'Owner,Dispatcher',
    related_entity TEXT DEFAULT '',
    related_id INTEGER,
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);
"""


def get_connection(db_path: Optional[Path] = None) -> sqlite3.Connection:
    """Create a SQLite connection configured with row factory and foreign keys."""
    target = Path(db_path or DB_PATH)
    target.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(target), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


@contextmanager
def db_session(db_path: Optional[Path] = None) -> Iterator[sqlite3.Connection]:
    """Context manager that commits or rolls back automatically."""
    conn = get_connection(db_path)
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db(db_path: Optional[Path] = None, seed: bool = True) -> None:
    """Initialize database schema and seed demo data when empty."""
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    with db_session(db_path) as conn:
        conn.executescript(SCHEMA_SQL)
        if seed:
            count = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
            if count == 0:
                _seed_data(conn)


def _seed_data(conn: sqlite3.Connection) -> None:
    now = datetime.now()
    fmt_dt = lambda d: d.strftime("%Y-%m-%dT%H:%M")
    fmt_d = lambda d: d.strftime("%Y-%m-%d")

    # 1. Brokers
    brokers = [
        ("TQL Logistics", "MC-322572", "Mike Ross", "+1 (800) 580-3101", "ap@tql.com", "Net 30", 4.7, 26, "Vaqtida to'laydi"),
        ("CH Robinson", "MC-128117", "Sarah Jenkins", "+1 (800) 323-7587", "billing@chrobinson.com", "Net 15", 4.9, 14, "Eng tezkor to'lovchi broker"),
        ("Landstar System", "MC-218829", "David Cole", "+1 (800) 872-9400", "loads@landstar.com", "Net 30", 4.3, 33, "Ba'zan hujjat tasdiqlash cho'ziladi"),
        ("Coyote Freight", "MC-561190", "Elena Cruz", "+1 (877) 626-9683", "payables@coyote.com", "Net 45", 3.6, 51, "To'lovni kechiktirish holatlari bor"),
    ]
    for b in brokers:
        conn.execute(
            """INSERT INTO brokers (company_name, mc_number, contact_name, phone, email, payment_terms, rating, avg_days_to_pay, notes, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (*b, fmt_dt(now)),
        )

    # 2. Drivers
    drivers = [
        ("Sardor Alimov", "+1 (312) 555-0142", "sardor@iskandartms.uz", "CDL-IL-884210", fmt_d(now + timedelta(days=180)), "Driving", 6.5, "percent", 28.0, 41.5868, -93.6250, "Des Moines, IA", fmt_dt(now - timedelta(minutes=12)), "Active"),
        ("Jasur Karimov", "+1 (312) 555-0188", "jasur@iskandartms.uz", "CDL-IL-773901", fmt_d(now + timedelta(days=14)), "On Duty", 9.0, "percent", 30.0, 39.7684, -86.1581, "Indianapolis, IN", fmt_dt(now - timedelta(minutes=5)), "Active"),
        ("Bobur Toshmatov", "+1 (630) 555-0194", "bobur@iskandartms.uz", "CDL-IL-662019", fmt_d(now + timedelta(days=240)), "Off Duty", 11.0, "per_mile", 0.68, 32.7767, -96.7970, "Dallas, TX", fmt_dt(now - timedelta(hours=1)), "Active"),
        ("Otabek Nurmatov", "+1 (773) 555-0115", "otabek@iskandartms.uz", "CDL-IL-550112", fmt_d(now + timedelta(days=95)), "Driving", 4.2, "percent", 27.0, 33.7490, -84.3880, "Atlanta, GA", fmt_dt(now - timedelta(minutes=8)), "Active"),
    ]
    for d in drivers:
        conn.execute(
            """INSERT INTO drivers (full_name, phone, email, cdl_number, cdl_expiry, hos_status, hos_hours_remaining, pay_type, pay_rate, current_lat, current_lng, current_city, last_gps_at, status, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (*d, fmt_dt(now)),
        )

    # 3. Trucks
    trucks = [
        ("TRK-101", "Freightliner Cascadia", 2023, "1FUJHHDR5PLAA101", "TRL-501", "Dry Van", 1, "On Load", "A'lo holatda", 142300, 7.1, fmt_d(now + timedelta(days=45)), fmt_d(now + timedelta(days=120)), 41.5868, -93.6250, "Des Moines, IA", fmt_dt(now - timedelta(minutes=12))),
        ("TRK-102", "Volvo VNL 860", 2022, "4V4NC9EH3NN202", "TRL-502", "Reefer", 2, "On Load", "Servis yaqinlashmoqda", 198400, 6.7, fmt_d(now + timedelta(days=6)), fmt_d(now + timedelta(days=20)), 39.7684, -86.1581, "Indianapolis, IN", fmt_dt(now - timedelta(minutes=5))),
        ("TRK-103", "Kenworth T680", 2024, "1XKYD49X9RJ303", "TRL-503", "Dry Van", 3, "Available", "Yukka tayyor", 86100, 7.4, fmt_d(now + timedelta(days=60)), fmt_d(now + timedelta(days=200)), 32.7767, -96.7970, "Dallas, TX", fmt_dt(now - timedelta(hours=1))),
        ("TRK-104", "Peterbilt 579", 2021, "1XPBD49X0MD404", "TRL-504", "Flatbed", 4, "On Load", "Shinalar tekshirilgan", 245000, 6.3, fmt_d(now + timedelta(days=30)), fmt_d(now + timedelta(days=90)), 33.7490, -84.3880, "Atlanta, GA", fmt_dt(now - timedelta(minutes=8))),
        ("TRK-105", "Freightliner Cascadia", 2020, "1FUJHHDR1LL505", "TRL-505", "Dry Van", None, "Maintenance", "Tormoz tizimi servisda", 312000, 6.4, fmt_d(now - timedelta(days=1)), fmt_d(now + timedelta(days=110)), 41.8781, -87.6298, "Chicago, IL", fmt_dt(now - timedelta(hours=6))),
    ]
    for t in trucks:
        conn.execute(
            """INSERT INTO trucks (unit_number, model, year, vin, trailer_number, trailer_type, driver_id, status, condition_note, odometer, avg_mpg, next_service_date, insurance_expiry, current_lat, current_lng, current_city, last_gps_at, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (*t, fmt_dt(now)),
        )

    # 4. Users (all 6 roles)
    default_pw = hash_password("123456")
    users = [
        ("owner", default_pw, "Iskandar Rahimov (Rahbar)", "Owner", "+1 (312) 555-0100", "owner@iskandartms.uz", None, None),
        ("admin", default_pw, "Azizbek Tursunov (Admin)", "Admin", "+1 (312) 555-0101", "admin@iskandartms.uz", None, None),
        ("dispatch", default_pw, "Dilshod Murodov (Dispetcher)", "Dispatcher", "+1 (312) 555-0102", "dispatch@iskandartms.uz", None, None),
        ("accountant", default_pw, "Malika Sobirova (Buxgalter)", "Accountant", "+1 (312) 555-0103", "finance@iskandartms.uz", None, None),
        ("driver1", default_pw, "Sardor Alimov", "Driver", "+1 (312) 555-0142", "sardor@iskandartms.uz", 1, None),
        ("driver2", default_pw, "Jasur Karimov", "Driver", "+1 (312) 555-0188", "jasur@iskandartms.uz", 2, None),
        ("driver3", default_pw, "Bobur Toshmatov", "Driver", "+1 (630) 555-0194", "bobur@iskandartms.uz", 3, None),
        ("broker1", default_pw, "TQL Representative", "Broker", "+1 (800) 580-3101", "ap@tql.com", None, 1),
    ]
    for u in users:
        conn.execute(
            """INSERT INTO users (username, password_hash, full_name, role, phone, email, driver_id, broker_id, is_active, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)""",
            (*u, fmt_dt(now)),
        )

    # 5. Loads across all 6 statuses
    loads = [
        # Paid
        ("LD-2026-1001", 2, 1, 1, "1200 W Fulton Market, Chicago, IL", "Chicago, IL", 41.8868, -87.6570, fmt_dt(now - timedelta(days=18)), "400 N Akard St, Dallas, TX", "Dallas, TX", 32.7831, -96.8002, fmt_dt(now - timedelta(days=16)), 3250.0, 965.0, 40.0, 910.0, 520.0, 8.0, 0.0, 45.0, 0.0, "Paid", 1, "O'z vaqtida yetkazildi, to'lov olindi"),
        # Delivered (POD bor, invoice yaratilgan, muddati o'tgan)
        ("LD-2026-1002", 4, 2, 2, "2100 Peachtree Rd, Atlanta, GA", "Atlanta, GA", 33.8105, -84.3910, fmt_dt(now - timedelta(days=12)), "900 Brickell Ave, Miami, FL", "Miami, FL", 25.7647, -80.1918, fmt_dt(now - timedelta(days=10)), 2450.0, 662.0, 25.0, 735.0, 380.0, 8.0, 0.0, 60.0, 120.0, "Delivered", 1, "Reefer 36F haroratda yetkazildi"),
        # Delivered (POD yetishmayapti!)
        ("LD-2026-1003", 1, 3, 3, "500 Commerce St, Nashville, TN", "Nashville, TN", 36.1627, -86.7816, fmt_dt(now - timedelta(days=3)), "1000 Main St, Dallas, TX", "Dallas, TX", 32.7801, -96.8024, fmt_dt(now - timedelta(days=1)), 2100.0, 665.0, 30.0, 452.2, 340.0, 8.0, 0.0, 25.0, 0.0, "Delivered", 1, "Yuk tushirildi, POD kutilmoqda"),
        # In Transit
        ("LD-2026-1004", 1, 1, 1, "400 S Canal St, Chicago, IL", "Chicago, IL", 41.8765, -87.6395, fmt_dt(now - timedelta(hours=14)), "1600 Broadway, Denver, CO", "Denver, CO", 39.7420, -104.9873, fmt_dt(now + timedelta(hours=10)), 3400.0, 1005.0, 18.0, 952.0, 540.0, 8.0, 0.0, 55.0, 0.0, "In Transit", 1, "Des Moines yaqinidan o'tmoqda"),
        # Picked Up (kechikish xavfi bilan demo)
        ("LD-2026-1005", 3, 4, 4, "300 Peachtree St, Atlanta, GA", "Atlanta, GA", 33.7629, -84.3879, fmt_dt(now - timedelta(days=2)), "700 E Pratt St, Baltimore, MD", "Baltimore, MD", 39.2864, -76.6054, fmt_dt(now - timedelta(hours=2)), 2600.0, 680.0, 22.0, 702.0, 390.0, 8.0, 50.0, 85.0, 0.0, "Picked Up", 1, "Trafik sababli biroz kechikish bor"),
        # Booked
        ("LD-2026-1006", 2, 2, 2, "100 Monument Cir, Indianapolis, IN", "Indianapolis, IN", 39.7684, -86.1581, fmt_dt(now + timedelta(hours=4)), "500 Nicollet Mall, Minneapolis, MN", "Minneapolis, MN", 44.9778, -93.2650, fmt_dt(now + timedelta(days=1, hours=6)), 2150.0, 592.0, 12.0, 645.0, 320.0, 8.0, 0.0, 30.0, 0.0, "Booked", 0, "Driver tasdiqlashi kutilmoqda"),
        # Available
        ("LD-2026-1007", 2, None, None, "1500 Lamar St, Dallas, TX", "Dallas, TX", 32.7767, -96.7970, fmt_dt(now + timedelta(hours=8)), "800 Travis St, Houston, TX", "Houston, TX", 29.7604, -95.3698, fmt_dt(now + timedelta(hours=18)), 1180.0, 240.0, 10.0, 0.0, 0.0, 8.0, 0.0, 0.0, 0.0, "Available", 0, "Dallasdagi bo'sh truck uchun qulay yuk"),
        ("LD-2026-1008", 4, None, None, "2001 Ross Ave, Dallas, TX", "Dallas, TX", 32.7850, -96.7960, fmt_dt(now + timedelta(hours=10)), "1100 Main St, Kansas City, MO", "Kansas City, MO", 39.0997, -94.5786, fmt_dt(now + timedelta(days=1, hours=12)), 1620.0, 550.0, 15.0, 0.0, 0.0, 8.0, 0.0, 0.0, 0.0, "Available", 0, "Coyote yuk — to'lov intizomi tekshirilsin"),
    ]
    for ld in loads:
        conn.execute(
            """INSERT INTO loads (
                load_code, broker_id, truck_id, driver_id,
                pickup_address, pickup_city, pickup_lat, pickup_lng, pickup_time,
                delivery_address, delivery_city, delivery_lat, delivery_lng, delivery_time,
                rate_gross, miles, deadhead_miles, driver_pay, fuel_cost, dispatch_percent,
                broker_fee, toll_cost, repair_cost, status, accepted_by_driver, notes, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (*ld, fmt_dt(now - timedelta(days=1)), fmt_dt(now)),
        )

    # 6. Fuel logs
    fuel_logs = [
        (1, 1, 1, "Love's Travel Stop #412", "MO", 132.0, 3.89, 513.48, 950.0, 7.20, "EFS-8821", fmt_dt(now - timedelta(days=17))),
        (1, 4, 1, "Pilot Flying J #209", "IA", 125.0, 3.84, 480.00, 880.0, 7.04, "EFS-8822", fmt_dt(now - timedelta(hours=8))),
        (2, 2, 2, "TA Travel Center #105", "FL", 98.0, 3.95, 387.10, 650.0, 6.63, "COMDATA-109", fmt_dt(now - timedelta(days=11))),
        (3, 3, 3, "Love's Travel Stop #301", "AR", 91.0, 3.72, 338.52, 675.0, 7.42, "EFS-8840", fmt_dt(now - timedelta(days=2))),
        (4, 5, 4, "Pilot Flying J #518", "NC", 104.0, 3.92, 407.68, 660.0, 6.35, "COMDATA-214", fmt_dt(now - timedelta(days=1))),
    ]
    for fl in fuel_logs:
        conn.execute(
            """INSERT INTO fuel_logs (truck_id, load_id, driver_id, station_name, state_code, gallons, price_per_gallon, total_cost, miles_driven, mpg, fuel_card_ref, fueled_at, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (*fl, fmt_dt(now)),
        )

    # 7. Invoices
    invoices = [
        ("INV-2026-001", 1, 2, 3250.0, fmt_d(now - timedelta(days=16)), fmt_d(now - timedelta(days=1)), "Paid", "", 0, fmt_d(now - timedelta(days=3)), 3250.0, "CH Robinson o'z vaqtida to'ladi"),
        ("INV-2026-002", 2, 4, 2450.0, fmt_d(now - timedelta(days=10)), fmt_d(now - timedelta(days=2)), "Overdue", "", 0, None, 0.0, "Coyote to'lov muddati o'tib ketdi"),
    ]
    for inv in invoices:
        conn.execute(
            """INSERT INTO invoices (invoice_number, load_id, broker_id, amount, issue_date, due_date, status, factoring_company, sent_to_factoring, paid_at, paid_amount, notes, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (*inv, fmt_dt(now)),
        )

    # 8. Sample Document files on disk + records
    sample_docs = [
        ("RC", "RC - LD-2026-1001", "rc_1001.txt", 1, None, None, 2, None, "Rate Confirmation LD-2026-1001 | CH Robinson | MC-128117 | Chicago, IL -> Dallas, TX | $3250 | 965 miles"),
        ("BOL", "BOL - LD-2026-1001", "bol_1001.txt", 1, 1, 1, 2, None, "Bill of Lading LD-2026-1001 | Signed by Shipper"),
        ("POD", "POD - LD-2026-1001", "pod_1001.txt", 1, 1, 1, 2, None, "Proof of Delivery LD-2026-1001 | Received in good condition"),
        ("RC", "RC - LD-2026-1002", "rc_1002.txt", 2, None, None, 4, None, "Rate Confirmation LD-2026-1002 | Coyote Freight | MC-561190 | Atlanta, GA -> Miami, FL | $2450 | 662 miles"),
        ("POD", "POD - LD-2026-1002", "pod_1002.txt", 2, 2, 2, 4, None, "Proof of Delivery LD-2026-1002 | Signed at Miami warehouse"),
        ("RC", "RC - LD-2026-1004", "rc_1004.txt", 4, None, None, 1, None, "Rate Confirmation LD-2026-1004 | TQL Logistics | MC-322572 | Chicago, IL -> Denver, CO | $3400 | 1005 miles"),
        ("Insurance", "Kompaniya Sug'urta Polisi", "insurance_2026.txt", None, None, 2, None, fmt_d(now + timedelta(days=20)), "Cargo & Liability Insurance Policy #INS-99812"),
        ("W-9", "Iskandar TMS W-9 Shakli", "w9_iskandar.txt", None, None, None, None, None, "IRS Form W-9 - Iskandar Logistics LLC"),
        ("Contract", "TQL Broker-Carrier Contract", "contract_tql.txt", None, None, None, 1, None, "Master Broker-Carrier Agreement with TQL Logistics"),
    ]
    for cat, title, fname, ld_id, drv_id, trk_id, brk_id, exp, content in sample_docs:
        fpath = UPLOAD_DIR / fname
        fpath.write_text(content, encoding="utf-8")
        conn.execute(
            """INSERT INTO documents (category, title, file_name, file_path, mime_type, load_id, driver_id, truck_id, broker_id, expiry_date, uploaded_by, created_at)
               VALUES (?, ?, ?, ?, 'text/plain', ?, ?, ?, ?, ?, 1, ?)""",
            (cat, title, fname, fname, ld_id, drv_id, trk_id, brk_id, exp, fmt_dt(now)),
        )

    # 9. Driver Settlements
    conn.execute(
        """INSERT INTO settlements (driver_id, period_start, period_end, gross_driver_pay, reimbursements, deductions, net_payout, status, notes, created_at)
           VALUES (1, ?, ?, 1862.0, 45.0, 0.0, 1907.0, 'Paid', 'LD-2026-1001 va avans hisobi', ?)""",
        (fmt_d(now - timedelta(days=21)), fmt_d(now - timedelta(days=7)), fmt_dt(now - timedelta(days=5))),
    )
    conn.execute(
        """INSERT INTO settlements (driver_id, period_start, period_end, gross_driver_pay, reimbursements, deductions, net_payout, status, notes, created_at)
           VALUES (2, ?, ?, 735.0, 60.0, 0.0, 795.0, 'Pending', 'LD-2026-1002 bo''yicha to''lov kutilmoqda', ?)""",
        (fmt_d(now - timedelta(days=14)), fmt_d(now), fmt_dt(now)),
    )

    # 10. Chat messages
    chats = [
        (4, 1, 3, "Dilshod Murodov (Dispetcher)", "Dispatcher", "Sardor aka, Des Moines dan o'tgach ob-havoni tekshiring, Denverda qor bo'lishi mumkin.", fmt_dt(now - timedelta(hours=2))),
        (4, 1, 5, "Sardor Alimov", "Driver", "Tushundim, hammasi joyida. Taxminan 10 soatda yetib boraman.", fmt_dt(now - timedelta(hours=1, minutes=40))),
        (6, 2, 3, "Dilshod Murodov (Dispetcher)", "Dispatcher", "Jasur, Indianapolis yukini mobil ilovada Accept qilib yuboring.", fmt_dt(now - timedelta(minutes=25))),
    ]
    for c in chats:
        conn.execute(
            """INSERT INTO chat_messages (load_id, driver_id, sender_user_id, sender_name, sender_role, message, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?)""",
            c,
        )
