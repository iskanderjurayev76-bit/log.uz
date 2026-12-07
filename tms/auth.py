"""Authentication, password hashing, signed tokens, and RBAC helpers."""

import base64
import hashlib
import hmac
import json
import os
import time
from typing import Any, Optional

from .config import SECRET_KEY


def hash_password(password: str, salt: Optional[bytes] = None) -> str:
    """Hash a password using PBKDF2-HMAC-SHA256."""
    if salt is None:
        salt = os.urandom(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 100_000)
    return f"{salt.hex()}:{dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a plaintext password against a stored salt:digest hash."""
    try:
        salt_hex, dk_hex = stored_hash.split(":", 1)
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(dk_hex)
    except (ValueError, TypeError):
        return False
    actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 100_000)
    return hmac.compare_digest(actual, expected)


def create_token(user: dict[str, Any], ttl_seconds: int = 86400 * 7) -> str:
    """Create a signed HMAC-SHA256 session token."""
    payload = {
        "uid": user["id"],
        "username": user["username"],
        "role": user["role"],
        "driver_id": user.get("driver_id"),
        "broker_id": user.get("broker_id"),
        "exp": int(time.time()) + ttl_seconds,
    }
    raw = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    b64 = base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")
    sig = hmac.new(SECRET_KEY, b64.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{b64}.{sig}"


def verify_token(token: str) -> Optional[dict[str, Any]]:
    """Validate token signature and expiration, returning payload or None."""
    if not token or "." not in token:
        return None
    try:
        b64, sig = token.split(".", 1)
        expected_sig = hmac.new(SECRET_KEY, b64.encode("ascii"), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, expected_sig):
            return None
        padded = b64 + "=" * (-len(b64) % 4)
        payload = json.loads(base64.urlsafe_b64decode(padded).decode("utf-8"))
        if payload.get("exp", 0) < int(time.time()):
            return None
        return payload
    except Exception:
        return None


ROLE_PERMISSIONS: dict[str, set[str]] = {
    "Owner": {
        "dashboard:read",
        "users:read", "users:write",
        "fleet:read", "fleet:write",
        "drivers:read", "drivers:write",
        "loads:read", "loads:write", "loads:assign",
        "gps:read", "gps:write",
        "finance:read", "finance:write",
        "invoices:read", "invoices:write",
        "docs:read", "docs:write",
        "brokers:read", "brokers:write",
        "fuel:read", "fuel:write",
        "notifications:read",
        "chat:read", "chat:write",
        "ai:use",
    },
    "Admin": {
        "dashboard:read",
        "users:read", "users:write",
        "fleet:read", "fleet:write",
        "drivers:read", "drivers:write",
        "loads:read", "loads:write", "loads:assign",
        "gps:read", "gps:write",
        "finance:read",
        "invoices:read",
        "docs:read", "docs:write",
        "brokers:read", "brokers:write",
        "fuel:read", "fuel:write",
        "notifications:read",
        "chat:read", "chat:write",
        "ai:use",
    },
    "Dispatcher": {
        "dashboard:read",
        "fleet:read", "fleet:write",
        "drivers:read",
        "loads:read", "loads:write", "loads:assign",
        "gps:read",
        "docs:read", "docs:write",
        "brokers:read", "brokers:write",
        "fuel:read",
        "notifications:read",
        "chat:read", "chat:write",
        "ai:use",
    },
    "Accountant": {
        "dashboard:read",
        "fleet:read",
        "drivers:read",
        "loads:read",
        "finance:read", "finance:write",
        "invoices:read", "invoices:write",
        "docs:read", "docs:write",
        "brokers:read", "brokers:write",
        "fuel:read", "fuel:write",
        "notifications:read",
        "ai:use",
    },
    "Driver": {
        "loads:read_own", "loads:driver_update",
        "fleet:read_own",
        "drivers:read_own",
        "gps:write",
        "finance:driver_expense",
        "docs:read_own", "docs:write_own",
        "notifications:read",
        "chat:read", "chat:write",
    },
    "Broker": {
        "loads:read_own",
        "invoices:read_own",
        "docs:read_own",
        "brokers:read_own",
        "notifications:read",
    },
}


def has_permission(role: str, perm: str) -> bool:
    """Return True if the role grants the given permission."""
    return perm in ROLE_PERMISSIONS.get(role, set())
