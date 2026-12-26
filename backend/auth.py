import hashlib
import hmac
import re
import secrets
import threading
import time
from datetime import datetime, timedelta, timezone
from typing import Optional

from bson import ObjectId
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pymongo.errors import DuplicateKeyError
from pydantic import BaseModel

try:
    from backend.database import sessions_collection, users_collection
except ImportError:
    from database import sessions_collection, users_collection

SESSION_TTL_DAYS = 7
SESSION_CACHE_TTL_SECONDS = 30.0
SESSION_CACHE_MAX_SIZE = 512
EMAIL_REGEX = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

bearer_scheme = HTTPBearer(auto_error=False)
_session_cache_lock = threading.Lock()
_session_cache: dict[str, tuple["UserOut", datetime, float]] = {}


class SignupRequest(BaseModel):
    name: str
    email: str
    password: str


class LoginRequest(BaseModel):
    email: str
    password: str


class UserOut(BaseModel):
    id: str
    name: str
    email: str


def init_auth_db() -> None:
    """Create the indexes required by MongoDB authentication collections."""
    users_collection.create_index("email", unique=True)
    sessions_collection.create_index("token_hash", unique=True)
    sessions_collection.create_index("expires_at", expireAfterSeconds=0)


def _hash_password(password: str, salt: Optional[str] = None) -> str:
    salt_hex = salt or secrets.token_hex(16)
    digest = hashlib.scrypt(
        password.encode("utf-8"),
        salt=bytes.fromhex(salt_hex),
        n=16384,
        r=8,
        p=1,
    ).hex()
    return f"{salt_hex}:{digest}"


def _verify_password(password: str, stored_hash: str) -> bool:
    try:
        salt_hex, expected_digest = stored_hash.split(":", 1)
    except ValueError:
        return False

    candidate = _hash_password(password, salt=salt_hex)
    _, candidate_digest = candidate.split(":", 1)
    return hmac.compare_digest(candidate_digest, expected_digest)


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _create_session(user_id: ObjectId) -> str:
    raw_token = secrets.token_urlsafe(32)
    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(days=SESSION_TTL_DAYS)
    sessions_collection.insert_one(
        {
            "token_hash": _hash_token(raw_token),
            "user_id": user_id,
            "expires_at": expires_at,
            "created_at": now,
        }
    )
    return raw_token


def signup_user(payload: SignupRequest) -> dict:
    name = payload.name.strip()
    email = payload.email.strip().lower()
    password = payload.password

    if len(name) < 2:
        raise HTTPException(status_code=400, detail="Name must be at least 2 characters.")
    if not EMAIL_REGEX.match(email):
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")
    if len(password) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters.")

    password_hash = _hash_password(password)
    now = datetime.now(timezone.utc)
    try:
        result = users_collection.insert_one(
            {
                "name": name,
                "email": email,
                "password_hash": password_hash,
                "created_at": now,
            }
        )
    except DuplicateKeyError:
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    user_id = result.inserted_id
    token = _create_session(user_id)

    return {
        "token": token,
        "user": {"id": str(user_id), "name": name, "email": email},
    }


def login_user(payload: LoginRequest) -> dict:
    email = payload.email.strip().lower()
    password = payload.password

    if not email or not password:
        raise HTTPException(status_code=400, detail="Email and password are required.")

    row = users_collection.find_one({"email": email})
    if not row or not _verify_password(password, row["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    token = _create_session(row["_id"])

    return {
        "token": token,
        "user": {"id": str(row["_id"]), "name": row["name"], "email": row["email"]},
    }


def revoke_session(token: str) -> None:
    token_hash = _hash_token(token)
    with _session_cache_lock:
        _session_cache.pop(token_hash, None)
    sessions_collection.delete_one({"token_hash": token_hash})


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
) -> UserOut:
    if not credentials or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )

    token_hash = _hash_token(credentials.credentials)
    now = datetime.now(timezone.utc)
    now_mono = time.monotonic()

    with _session_cache_lock:
        cached = _session_cache.get(token_hash)
        if cached is not None:
            cached_user, cached_expires_at, cached_until = cached
            if cached_expires_at > now and cached_until > now_mono:
                return cached_user
            _session_cache.pop(token_hash, None)

    session = sessions_collection.find_one({"token_hash": token_hash})
    if not session:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired or invalid. Please log in again.",
        )

    expires_at = session["expires_at"]
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at <= now:
        sessions_collection.delete_one({"_id": session["_id"]})
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired. Please log in again.",
        )

    user = users_collection.find_one({"_id": session["user_id"]})
    if not user:
        sessions_collection.delete_one({"_id": session["_id"]})
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired or invalid. Please log in again.",
        )

    user_out = UserOut(id=str(user["_id"]), name=user["name"], email=user["email"])
    with _session_cache_lock:
        if len(_session_cache) >= SESSION_CACHE_MAX_SIZE:
            _session_cache.clear()
        _session_cache[token_hash] = (
            user_out,
            expires_at,
            now_mono + SESSION_CACHE_TTL_SECONDS,
        )
    return user_out
