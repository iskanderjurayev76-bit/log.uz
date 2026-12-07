"""Application configuration and filesystem paths."""

from pathlib import Path
import os

BASE_DIR = Path(__file__).resolve().parent.parent
DB_PATH = Path(os.environ.get("TMS_DB_PATH", BASE_DIR / "tms.db"))
UPLOAD_DIR = Path(os.environ.get("TMS_UPLOAD_DIR", BASE_DIR / "uploads"))
STATIC_DIR = BASE_DIR / "static"

SECRET_KEY = os.environ.get("TMS_SECRET_KEY", "iskandar-tms-local-dev-secret-2026").encode("utf-8")
DEFAULT_HOST = os.environ.get("HOST", "127.0.0.1")
DEFAULT_PORT = int(os.environ.get("PORT", "8000"))

ROLES = ("Owner", "Admin", "Dispatcher", "Accountant", "Driver", "Broker")

LOAD_STATUSES = (
    "Available",
    "Booked",
    "Picked Up",
    "In Transit",
    "Delivered",
    "Paid",
)

TRUCK_STATUSES = ("Available", "On Load", "Maintenance")
PAYMENT_TERMS = ("Net 15", "Net 30", "Net 45")
DOC_CATEGORIES = ("RC", "BOL", "POD", "Invoice", "Driver", "Truck", "Insurance", "W-9", "Contract")
