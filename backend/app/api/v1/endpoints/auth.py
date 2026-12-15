from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import bearer_scheme, get_current_user
from app.core.config import get_settings
from app.core.rate_limit import auth_rate_limit
from app.db.session import get_db
from app.models.user import User
from app.schemas.auth import (
    LoginRequest,
    RegisterRequest,
    TokenResponse,
    UserResponse,
    UserUpdateRequest,
)
from app.services.auth_service import (
    AuthService,
    clear_refresh_cookie,
    set_refresh_cookie,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post(
    "/register",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(auth_rate_limit("register"))],
)
async def register(
    payload: RegisterRequest,
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> TokenResponse:
    """Create a new user account, initial workspace, and HttpOnly refresh session."""
    token_response, raw_refresh = await AuthService(db).register(payload)
    set_refresh_cookie(response, raw_refresh)
    return token_response


@router.post(
    "/login",
    response_model=TokenResponse,
    dependencies=[Depends(auth_rate_limit("login"))],
)
async def login(
    payload: LoginRequest,
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> TokenResponse:
    """Authenticate an existing user and issue access + HttpOnly refresh tokens."""
    token_response, raw_refresh = await AuthService(db).login(payload)
    set_refresh_cookie(response, raw_refresh)
    return token_response


@router.post(
    "/refresh",
    response_model=TokenResponse,
    dependencies=[Depends(auth_rate_limit("refresh"))],
)
async def refresh_session(
    request: Request,
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> TokenResponse:
    """Rotate the HttpOnly refresh cookie and return a new short-lived access token."""
    settings = get_settings()
    raw_refresh = request.cookies.get(settings.REFRESH_COOKIE_NAME)
    try:
        token_response, next_raw_refresh = await AuthService(db).refresh_session(
            raw_refresh
        )
    except HTTPException:
        clear_refresh_cookie(response)
        raise
    set_refresh_cookie(response, next_raw_refresh)
    return token_response


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    """Revoke refresh token, blacklist current access token jti, and clear cookie."""
    settings = get_settings()
    raw_refresh = request.cookies.get(settings.REFRESH_COOKIE_NAME)
    bearer_token = credentials.credentials if credentials else None
    await AuthService(db).logout(
        raw_refresh_token=raw_refresh,
        bearer_access_token=bearer_token,
    )
    out = Response(status_code=status.HTTP_204_NO_CONTENT)
    clear_refresh_cookie(out)
    return out


@router.get("/me", response_model=UserResponse)
async def read_current_user(
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> UserResponse:
    """Return the currently authenticated user's profile and workspaces."""
    return await AuthService(db).build_user_response(current_user)


@router.patch("/me", response_model=UserResponse)
async def update_current_user(
    payload: UserUpdateRequest,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> UserResponse:
    """Update the currently authenticated user's profile."""
    return await AuthService(db).update_profile(current_user, payload)
