from typing import List

from fastapi import APIRouter, Depends, HTTPException, Response, status
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.models.user import User
from app.schemas.auth import (
    AuthTokenResponse,
    BootstrapAdminRequest,
    BootstrapStatusResponse,
    LoginRequest,
    LogoutResponse,
    UserCreateRequest,
    UserResponse,
    UserUpdateRequest,
)
from app.services.auth_service import (
    authenticate_user,
    bearer_scheme,
    bootstrap_initial_super_admin,
    create_session_for_user,
    create_staff_user,
    delete_staff_user,
    get_current_user,
    list_staff_users,
    require_roles,
    revoke_session_by_token,
    serialize_user,
    update_staff_user,
)

router = APIRouter(prefix="/auth", tags=["Authentication & RBAC"])


@router.get("/bootstrap-status", response_model=BootstrapStatusResponse)
def get_bootstrap_status(db: Session = Depends(get_db)) -> BootstrapStatusResponse:
    """Check whether initial Super Admin setup is still required."""
    total = db.query(User).count()
    return BootstrapStatusResponse(needs_bootstrap=(total == 0), total_users=total)


@router.post(
    "/bootstrap",
    response_model=AuthTokenResponse,
    status_code=status.HTTP_201_CREATED,
)
def bootstrap_super_admin(
    payload: BootstrapAdminRequest, db: Session = Depends(get_db)
) -> AuthTokenResponse:
    """Create the very first Super Admin user when no staff accounts exist yet."""
    user, jwt_token, exp = bootstrap_initial_super_admin(db, payload)
    return AuthTokenResponse(
        access_token=jwt_token,
        expires_at=exp,
        user=serialize_user(user),
    )


@router.post("/login", response_model=AuthTokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> AuthTokenResponse:
    """Authenticate credentials against salted PBKDF2 password hash and issue session JWT."""
    user = authenticate_user(db, payload.username, payload.password)
    jwt_token, exp = create_session_for_user(db, user)
    return AuthTokenResponse(
        access_token=jwt_token,
        expires_at=exp,
        user=serialize_user(user),
    )


@router.post("/logout", response_model=LogoutResponse)
def logout(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> LogoutResponse:
    """Immediately revoke the active Bearer token session server-side."""
    if credentials is None:
        raise HTTPException(status_code=401, detail="Missing session token.")
    revoke_session_by_token(db, credentials.credentials)
    return LogoutResponse(
        logged_out=True,
        message=f"User '{current_user.username}' logged out and session revoked.",
    )


@router.get("/me", response_model=UserResponse)
def read_current_profile(current_user: User = Depends(get_current_user)) -> UserResponse:
    """Return the authenticated user's profile and derived RBAC permissions."""
    return serialize_user(current_user)


@router.get("/users", response_model=List[UserResponse])
def list_users(
    _admin: User = Depends(require_roles("super_admin")),
    db: Session = Depends(get_db),
) -> List[UserResponse]:
    """Super Admin only: list all staff users (never exposes password hashes)."""
    return list_staff_users(db)


@router.post(
    "/users",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_user(
    payload: UserCreateRequest,
    _admin: User = Depends(require_roles("super_admin")),
    db: Session = Depends(get_db),
) -> UserResponse:
    """Super Admin only: create a Super Admin, Queue Manager, or Counter Operator account."""
    return create_staff_user(db, payload)


@router.patch("/users/{user_id}", response_model=UserResponse)
def update_user(
    user_id: str,
    payload: UserUpdateRequest,
    acting_admin: User = Depends(require_roles("super_admin")),
    db: Session = Depends(get_db),
) -> UserResponse:
    """Super Admin only: update user role, assigned counter, active status, or password."""
    return update_staff_user(db, user_id, payload, acting_user=acting_admin)


@router.delete("/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(
    user_id: str,
    acting_admin: User = Depends(require_roles("super_admin")),
    db: Session = Depends(get_db),
) -> Response:
    """Super Admin only: delete a user account."""
    delete_staff_user(db, user_id, acting_user=acting_admin)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
