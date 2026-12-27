from datetime import datetime
import re
from typing import List, Literal, Optional

from pydantic import BaseModel, Field, field_validator

from app.core.security import validate_password_strength


RoleLiteral = Literal["super_admin", "queue_manager", "counter_operator"]
USERNAME_RE = re.compile(r"^[a-zA-Z0-9_.-]{3,64}$")


class LoginRequest(BaseModel):
    username: str = Field(min_length=3, max_length=64)
    password: str = Field(min_length=1, max_length=128)

    @field_validator("username")
    @classmethod
    def normalize_username(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if not USERNAME_RE.match(cleaned):
            raise ValueError(
                "Username must be 3-64 chars containing letters, numbers, '.', '_', or '-'."
            )
        return cleaned


class BootstrapAdminRequest(BaseModel):
    username: str = Field(default="admin", min_length=3, max_length=64)
    full_name: str = Field(min_length=2, max_length=120)
    email: Optional[str] = Field(default=None, max_length=160)
    password: str = Field(min_length=8, max_length=128)

    @field_validator("username")
    @classmethod
    def validate_username(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if not USERNAME_RE.match(cleaned):
            raise ValueError(
                "Username must be 3-64 chars containing letters, numbers, '.', '_', or '-'."
            )
        return cleaned

    @field_validator("full_name")
    @classmethod
    def validate_full_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Full name must be at least 2 characters.")
        return cleaned

    @field_validator("password")
    @classmethod
    def check_password_strength(cls, value: str) -> str:
        return validate_password_strength(value)


class UserCreateRequest(BaseModel):
    username: str = Field(min_length=3, max_length=64)
    full_name: str = Field(min_length=2, max_length=120)
    email: Optional[str] = Field(default=None, max_length=160)
    role: RoleLiteral
    assigned_counter_id: Optional[str] = Field(default=None, max_length=64)
    password: str = Field(min_length=8, max_length=128)

    @field_validator("username")
    @classmethod
    def validate_username(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if not USERNAME_RE.match(cleaned):
            raise ValueError(
                "Username must be 3-64 chars containing letters, numbers, '.', '_', or '-'."
            )
        return cleaned

    @field_validator("full_name")
    @classmethod
    def validate_full_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Full name must be at least 2 characters.")
        return cleaned

    @field_validator("password")
    @classmethod
    def check_password_strength(cls, value: str) -> str:
        return validate_password_strength(value)


class UserUpdateRequest(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    email: Optional[str] = Field(default=None, max_length=160)
    role: Optional[RoleLiteral] = None
    assigned_counter_id: Optional[str] = Field(default=None, max_length=64)
    is_active: Optional[bool] = None
    new_password: Optional[str] = Field(default=None, min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def check_new_password_strength(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        return validate_password_strength(value)


class UserResponse(BaseModel):
    id: str
    username: str
    full_name: str
    email: Optional[str] = None
    role: RoleLiteral
    assigned_counter_id: Optional[str] = None
    is_active: bool
    permissions: List[str]
    last_login_at: Optional[datetime] = None
    created_at: datetime


class AuthTokenResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_at: datetime
    user: UserResponse


class LogoutResponse(BaseModel):
    logged_out: bool
    message: str


class BootstrapStatusResponse(BaseModel):
    needs_bootstrap: bool
    total_users: int
