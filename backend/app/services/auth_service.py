from datetime import datetime, timezone
import hmac
from typing import Callable, List, Optional, Tuple
from uuid import uuid4

from fastapi import Depends, Header, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import (
    create_access_token,
    decode_access_token,
    get_permissions_for_role,
    hash_password,
    verify_password,
)
from app.db.database import get_db
from app.models.counter import Counter
from app.models.token import Token
from app.models.user import AuthSession, User
from app.schemas.auth import (
    AuthTokenResponse,
    BootstrapAdminRequest,
    RoleLiteral,
    UserCreateRequest,
    UserResponse,
    UserUpdateRequest,
)
from app.services.queue_service import get_token_by_identifier
from app.utils.time_utils import ensure_utc, utc_now

bearer_scheme = HTTPBearer(auto_error=False)


def serialize_user(user: User) -> UserResponse:
    role_val: RoleLiteral = (
        user.role
        if user.role in ("super_admin", "queue_manager", "counter_operator")
        else "counter_operator"
    )
    return UserResponse(
        id=user.id,
        username=user.username,
        full_name=user.full_name,
        email=user.email,
        role=role_val,
        assigned_counter_id=user.assigned_counter_id,
        is_active=user.is_active,
        permissions=get_permissions_for_role(role_val),
        last_login_at=user.last_login_at,
        created_at=user.created_at,
    )


def seed_bootstrap_users(db: Session) -> None:
    """
    Create optional initial role accounts strictly from environment variables.
    Never stores or reads plain-text passwords from source code or DB columns.
    """
    candidates = [
        (
            settings.SMARTQ_BOOTSTRAP_ADMIN_USER,
            settings.SMARTQ_BOOTSTRAP_ADMIN_PASSWORD,
            "SmartQ Super Administrator",
            "super_admin",
            None,
        ),
        (
            settings.SMARTQ_BOOTSTRAP_MANAGER_USER,
            settings.SMARTQ_BOOTSTRAP_MANAGER_PASSWORD,
            "Queue Operations Manager",
            "queue_manager",
            None,
        ),
        (
            settings.SMARTQ_BOOTSTRAP_OPERATOR_USER,
            settings.SMARTQ_BOOTSTRAP_OPERATOR_PASSWORD,
            "Counter Operator",
            "counter_operator",
            settings.SMARTQ_BOOTSTRAP_OPERATOR_COUNTER or None,
        ),
    ]

    created = 0
    for username_raw, password_raw, full_name, role, counter_id in candidates:
        username = (username_raw or "").strip().lower()
        password = password_raw or ""
        if not username or len(password) < 8:
            continue
        existing = db.query(User).filter(User.username == username).first()
        if existing is not None:
            continue

        valid_counter_id = None
        if counter_id:
            cnt = db.query(Counter).filter(Counter.id == counter_id).first()
            if cnt is not None:
                valid_counter_id = cnt.id

        db.add(
            User(
                id=f"usr-{uuid4().hex[:8]}",
                username=username,
                full_name=full_name,
                role=role,
                assigned_counter_id=valid_counter_id,
                password_hash=hash_password(password),
                is_active=True,
            )
        )
        created += 1

    if created:
        db.commit()


def bootstrap_initial_super_admin(
    db: Session, payload: BootstrapAdminRequest
) -> Tuple[User, str, datetime]:
    """Allow creating the very first Super Admin when zero users exist."""
    total_users = db.query(User).count()
    if total_users > 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="System already initialized. Please sign in or ask a Super Admin to add users.",
        )

    user = User(
        id=f"usr-{uuid4().hex[:8]}",
        username=payload.username,
        full_name=payload.full_name,
        email=payload.email,
        role="super_admin",
        assigned_counter_id=None,
        password_hash=hash_password(payload.password),
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token, exp = create_session_for_user(db, user)
    return user, token, exp


def authenticate_user(db: Session, username: str, password: str) -> User:
    """Verify username, active status, and constant-time password hash."""
    user = db.query(User).filter(User.username == username.strip().lower()).first()
    if user is None or not verify_password(password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account has been deactivated. Contact a Super Admin.",
        )
    return user


def create_session_for_user(db: Session, user: User) -> Tuple[str, datetime]:
    """Persist an AuthSession row and mint a signed HS256 Bearer JWT."""
    session_id = uuid4().hex
    jwt_token, expires_at = create_access_token(
        user_id=user.id,
        username=user.username,
        role=user.role,
        session_id=session_id,
        assigned_counter_id=user.assigned_counter_id,
    )
    now = utc_now()
    user.last_login_at = now
    db.add(
        AuthSession(
            id=session_id,
            user_id=user.id,
            expires_at=expires_at,
            revoked_at=None,
            created_at=now,
        )
    )
    db.commit()
    db.refresh(user)
    return jwt_token, expires_at


def revoke_session_by_token(db: Session, raw_token: str) -> bool:
    payload = decode_access_token(raw_token)
    if payload is None:
        return False
    session_row = (
        db.query(AuthSession).filter(AuthSession.id == payload["jti"]).first()
    )
    if session_row is None or session_row.revoked_at is not None:
        return False
    session_row.revoked_at = utc_now()
    db.commit()
    return True


def list_staff_users(db: Session) -> List[UserResponse]:
    users = db.query(User).order_by(User.created_at.asc()).all()
    return [serialize_user(u) for u in users]


def create_staff_user(db: Session, payload: UserCreateRequest) -> UserResponse:
    existing = db.query(User).filter(User.username == payload.username).first()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Username '{payload.username}' already exists.",
        )

    assigned_counter_id = payload.assigned_counter_id
    if payload.role == "counter_operator":
        if not assigned_counter_id:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Counter Operator role requires an assigned_counter_id.",
            )
        counter = db.query(Counter).filter(Counter.id == assigned_counter_id).first()
        if counter is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Assigned counter '{assigned_counter_id}' not found.",
            )
    else:
        assigned_counter_id = None

    user = User(
        id=f"usr-{uuid4().hex[:8]}",
        username=payload.username,
        full_name=payload.full_name,
        email=payload.email,
        role=payload.role,
        assigned_counter_id=assigned_counter_id,
        password_hash=hash_password(payload.password),
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return serialize_user(user)


def update_staff_user(
    db: Session, target_user_id: str, payload: UserUpdateRequest, acting_user: User
) -> UserResponse:
    user = db.query(User).filter(User.id == target_user_id).first()
    if user is None:
        raise HTTPException(status_code=404, detail="User not found.")

    if payload.is_active is False and user.id == acting_user.id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You cannot deactivate your own active Super Admin account.",
        )

    if payload.role is not None and payload.role != "super_admin" and user.id == acting_user.id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You cannot downgrade your own Super Admin role.",
        )

    if payload.full_name is not None:
        user.full_name = payload.full_name.strip()
    if payload.email is not None:
        user.email = payload.email.strip() or None
    if payload.role is not None:
        user.role = payload.role
    if payload.assigned_counter_id is not None:
        if user.role == "counter_operator":
            cnt = db.query(Counter).filter(Counter.id == payload.assigned_counter_id).first()
            if cnt is None:
                raise HTTPException(status_code=404, detail="Assigned counter not found.")
            user.assigned_counter_id = cnt.id
        else:
            user.assigned_counter_id = None
    elif user.role != "counter_operator":
        user.assigned_counter_id = None

    if payload.is_active is not None:
        user.is_active = payload.is_active
        if not user.is_active:
            # Immediately revoke active sessions on deactivation
            active_sessions = (
                db.query(AuthSession)
                .filter(AuthSession.user_id == user.id, AuthSession.revoked_at.is_(None))
                .all()
            )
            now = utc_now()
            for s in active_sessions:
                s.revoked_at = now

    if payload.new_password:
        user.password_hash = hash_password(payload.new_password)

    db.commit()
    db.refresh(user)
    return serialize_user(user)


def delete_staff_user(db: Session, target_user_id: str, acting_user: User) -> None:
    if target_user_id == acting_user.id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You cannot delete your own account.",
        )
    user = db.query(User).filter(User.id == target_user_id).first()
    if user is None:
        raise HTTPException(status_code=404, detail="User not found.")
    if user.role == "super_admin":
        remaining_admins = (
            db.query(User)
            .filter(User.role == "super_admin", User.is_active.is_(True), User.id != user.id)
            .count()
        )
        if remaining_admins == 0:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Cannot delete the last active Super Admin.",
            )
    db.delete(user)
    db.commit()


def _resolve_user_from_credentials(
    credentials: Optional[HTTPAuthorizationCredentials], db: Session
) -> User:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Provide a valid Bearer token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    payload = decode_access_token(credentials.credentials)
    if payload is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    session_row = (
        db.query(AuthSession).filter(AuthSession.id == payload["jti"]).first()
    )
    now = utc_now()
    if (
        session_row is None
        or session_row.revoked_at is not None
        or ensure_utc(session_row.expires_at) <= now
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session has expired or been logged out.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user = db.query(User).filter(User.id == payload["sub"]).first()
    if user is None or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authenticated user is inactive or missing.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Strict FastAPI dependency validating signed JWT + unrevoked SQLite session."""
    return _resolve_user_from_credentials(credentials, db)


def require_roles(*allowed_roles: RoleLiteral) -> Callable[..., User]:
    """Dependency enforcing role-based access control on protected routes."""

    def _guard(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    f"Access denied for role '{current_user.role}'. "
                    f"Required role: {', '.join(allowed_roles)}."
                ),
            )
        return current_user

    return _guard


def assert_counter_access(db: Session, current_user: User, counter_id: str) -> Counter:
    """Allow Super Admin / Queue Manager on any counter, or Counter Operator on assigned counter only."""
    counter = db.query(Counter).filter(Counter.id == counter_id).first()
    if counter is None:
        raise HTTPException(status_code=404, detail=f"Counter '{counter_id}' not found.")

    if current_user.role in ("super_admin", "queue_manager"):
        return counter

    if current_user.role == "counter_operator":
        if current_user.assigned_counter_id != counter.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    f"Counter Operator '{current_user.username}' is only authorized for "
                    f"assigned counter '{current_user.assigned_counter_id}', not '{counter.id}'."
                ),
            )
        return counter

    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions.")


def assert_token_operation_access(
    db: Session, current_user: User, token_identifier: str
) -> Token:
    """
    Allow Super Admin / Queue Manager on any token, or Counter Operator only on tokens
    assigned to their counter.
    """
    token = get_token_by_identifier(db, token_identifier)
    if current_user.role in ("super_admin", "queue_manager"):
        return token

    if current_user.role == "counter_operator":
        if (
            not current_user.assigned_counter_id
            or token.counter_id != current_user.assigned_counter_id
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    f"Counter Operator can only update tokens actively assigned to "
                    f"counter '{current_user.assigned_counter_id}'."
                ),
            )
        return token

    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions.")


def require_iot_ingest_or_admin(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    x_api_key: Optional[str] = Header(default=None, alias="X-API-Key"),
    db: Session = Depends(get_db),
) -> None:
    """Authorize hardware telemetry either via configured X-API-Key or Super Admin JWT."""
    if (
        settings.IOT_INGEST_API_KEY
        and x_api_key
        and hmac.compare_digest(x_api_key, settings.IOT_INGEST_API_KEY)
    ):
        return None

    user = _resolve_user_from_credentials(credentials, db)
    if user.role != "super_admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Super Admin or authorized IoT hardware API keys may ingest telemetry.",
        )
    return None
