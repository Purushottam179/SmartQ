import base64
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import json
import secrets
from typing import Any, Dict, List, Optional

from app.core.config import settings


PBKDF2_ITERATIONS = 310_000
PBKDF2_SCHEME = "pbkdf2_sha256"

ROLE_PERMISSIONS: Dict[str, List[str]] = {
    "super_admin": [
        "system:full_access",
        "users:manage",
        "venues:configure",
        "queues:manage",
        "visitors:manage",
        "counters:manage",
        "optimization:apply",
        "analytics:view",
        "ml:retrain",
        "iot:control",
    ],
    "queue_manager": [
        "queues:manage",
        "visitors:manage",
        "counters:manage",
        "optimization:apply",
        "analytics:view",
        "ml:predict",
        "iot:view",
    ],
    "counter_operator": [
        "counter:assigned_operate",
        "tokens:assigned_call",
        "tokens:assigned_update",
        "queues:view",
    ],
}


def get_permissions_for_role(role: str) -> List[str]:
    return list(ROLE_PERMISSIONS.get(role, []))


def validate_password_strength(password: str) -> str:
    """Enforce strong password rules (min 8 chars, contains letter and digit)."""
    if len(password) < 8:
        raise ValueError("Password must be at least 8 characters long.")
    if len(password) > 128:
        raise ValueError("Password must not exceed 128 characters.")
    if not any(ch.isalpha() for ch in password) or not any(ch.isdigit() for ch in password):
        raise ValueError("Password must contain at least one letter and one digit.")
    return password


def hash_password(plain_password: str) -> str:
    """Hash password with salted PBKDF2-HMAC-SHA256. Never returns plain text."""
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        plain_password.encode("utf-8"),
        salt,
        PBKDF2_ITERATIONS,
    )
    return f"{PBKDF2_SCHEME}${PBKDF2_ITERATIONS}${salt.hex()}${digest.hex()}"


def verify_password(plain_password: str, stored_hash: str) -> bool:
    """Constant-time verification against PBKDF2-HMAC-SHA256 digest."""
    if not plain_password or not stored_hash:
        return False
    try:
        scheme, iter_str, salt_hex, expected_hex = stored_hash.split("$", 3)
        if scheme != PBKDF2_SCHEME:
            return False
        iterations = int(iter_str)
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(expected_hex)
    except (ValueError, TypeError):
        return False

    derived = hashlib.pbkdf2_hmac(
        "sha256",
        plain_password.encode("utf-8"),
        salt,
        iterations,
    )
    return hmac.compare_digest(derived, expected)


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(segment: str) -> bytes:
    padding = "=" * (-len(segment) % 4)
    return base64.urlsafe_b64decode((segment + padding).encode("ascii"))


def create_access_token(
    *,
    user_id: str,
    username: str,
    role: str,
    session_id: str,
    assigned_counter_id: Optional[str] = None,
    expires_delta: Optional[timedelta] = None,
) -> tuple[str, datetime]:
    """Create HMAC-SHA256 signed JWT tied to a revocable AuthSession ID."""
    now = datetime.now(timezone.utc)
    expire_at = now + (
        expires_delta or timedelta(minutes=settings.AUTH_TOKEN_EXPIRE_MINUTES)
    )

    header = {"alg": "HS256", "typ": "JWT"}
    payload: Dict[str, Any] = {
        "sub": user_id,
        "username": username,
        "role": role,
        "assigned_counter_id": assigned_counter_id,
        "jti": session_id,
        "iat": int(now.timestamp()),
        "exp": int(expire_at.timestamp()),
    }

    header_b64 = _b64url_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    payload_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")

    sig = hmac.new(
        settings.AUTH_SECRET_KEY.encode("utf-8"),
        signing_input,
        hashlib.sha256,
    ).digest()
    token = f"{header_b64}.{payload_b64}.{_b64url_encode(sig)}"
    return token, expire_at


def decode_access_token(token: str) -> Optional[Dict[str, Any]]:
    """Verify HS256 JWT signature, structure, and expiration."""
    try:
        parts = token.split(".")
        if len(parts) != 3:
            return None
        header_b64, payload_b64, sig_b64 = parts

        header = json.loads(_b64url_decode(header_b64).decode("utf-8"))
        if header.get("alg") != "HS256" or header.get("typ") != "JWT":
            return None

        signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
        expected_sig = hmac.new(
            settings.AUTH_SECRET_KEY.encode("utf-8"),
            signing_input,
            hashlib.sha256,
        ).digest()
        provided_sig = _b64url_decode(sig_b64)

        if not hmac.compare_digest(expected_sig, provided_sig):
            return None

        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
        exp = payload.get("exp")
        if not isinstance(exp, int) or datetime.now(timezone.utc).timestamp() >= exp:
            return None
        if not payload.get("sub") or not payload.get("jti") or not payload.get("role"):
            return None
        return payload
    except Exception:
        return None
