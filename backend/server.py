import asyncio
from datetime import datetime, timedelta, timezone
import hashlib
import json
import logging
import os
from pathlib import Path
import re
import secrets
import time
from typing import Any, Dict, List, Optional
import uuid
from urllib.parse import parse_qs, urlencode, urlparse

from dotenv import load_dotenv
from fastapi import APIRouter, Depends, FastAPI, Header, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from motor.motor_asyncio import AsyncIOMotorClient
from passlib.context import CryptContext
from pydantic import BaseModel, EmailStr, Field
from pymongo import ASCENDING, DESCENDING
from pymongo.errors import DuplicateKeyError
import requests
import resend
from starlette.middleware.cors import CORSMiddleware


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ["DB_NAME"]]

JWT_SECRET = os.environ["JWT_SECRET"]
JWT_ALGORITHM = "HS256"
TOKEN_EXPIRY_DAYS = 7

APPLE_TEAM_ID = os.environ.get("APPLE_TEAM_ID")
APPLE_KEY_ID = os.environ.get("APPLE_KEY_ID")
APPLE_PRIVATE_KEY = os.environ.get("APPLE_PRIVATE_KEY")
APPLE_STOREFRONT = os.environ.get("APPLE_STOREFRONT")
RESEND_API_KEY = os.environ.get("RESEND_API_KEY")
SENDER_EMAIL = os.environ.get("SENDER_EMAIL")
RESET_PASSWORD_BASE_URL = os.environ.get("RESET_PASSWORD_BASE_URL")

RESET_TOKEN_EXPIRY_MINUTES = 30

SPOTIFY_CLIENT_ID = os.environ.get("SPOTIFY_CLIENT_ID")
SPOTIFY_CLIENT_SECRET = os.environ.get("SPOTIFY_CLIENT_SECRET")
SPOTIFY_REDIRECT_URI = os.environ.get("SPOTIFY_REDIRECT_URI")
SPOTIFY_SCOPE = os.environ.get("SPOTIFY_SCOPE", "")

apple_token_cache: Dict[str, Any] = {"token": None, "expires_at": 0}
itunes_album_cache: Dict[str, Dict[str, Any]] = {}
itunes_cache_lock = asyncio.Lock()
spotify_app_token_cache: Dict[str, Any] = {"access_token": None, "expires_at": 0}

ITUNES_CACHE_TTL_SECONDS = 15 * 60
ITUNES_RETRY_ATTEMPTS = 2
ITUNES_RETRY_BASE_DELAY_SECONDS = 0.25

security = HTTPBearer()
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

app = FastAPI(title="BumpIt API")
api_router = APIRouter(prefix="/api")


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def sanitize_page_size(limit: int, *, default: int = 20, max_limit: int = 50) -> int:
    if limit <= 0:
        return default
    return min(limit, max_limit)


def sanitize_offset(offset: int) -> int:
    return max(offset, 0)


def trending_window_threshold(window: str) -> Optional[str]:
    normalized = window.strip().lower()
    now = datetime.now(timezone.utc)
    if normalized in {"all", "all-time", "all_time"}:
        return None
    if normalized == "24h":
        return (now - timedelta(hours=24)).isoformat()
    if normalized == "7d":
        return (now - timedelta(days=7)).isoformat()
    raise HTTPException(status_code=400, detail="Invalid trending window. Use 24h, 7d, or all")


def itunes_payload_cache_key(payload: Any) -> str:
    normalized_queries = [query.model_dump(mode="json") for query in payload.queries]
    serialized = json.dumps(normalized_queries, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(serialized.encode("utf-8")).hexdigest()


async def get_cached_itunes_album_artwork(cache_key: str) -> Optional[List[str]]:
    async with itunes_cache_lock:
        record = itunes_album_cache.get(cache_key)
        if not record:
            return None

        if record.get("expires_at", 0) <= time.time():
            itunes_album_cache.pop(cache_key, None)
            return None

        return record.get("artwork_urls", [])


async def set_cached_itunes_album_artwork(cache_key: str, artwork_urls: List[str]) -> None:
    async with itunes_cache_lock:
        if len(itunes_album_cache) >= 512:
            expired_keys = [
                key for key, value in itunes_album_cache.items()
                if value.get("expires_at", 0) <= time.time()
            ]
            for key in expired_keys:
                itunes_album_cache.pop(key, None)

            if len(itunes_album_cache) >= 512:
                itunes_album_cache.clear()

        itunes_album_cache[cache_key] = {
            "artwork_urls": artwork_urls,
            "expires_at": time.time() + ITUNES_CACHE_TTL_SECONDS,
        }


async def itunes_request_json(endpoint: str, params: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    for attempt in range(ITUNES_RETRY_ATTEMPTS + 1):
        try:
            response = await asyncio.to_thread(
                requests.get,
                endpoint,
                params=params,
                timeout=10,
            )
        except requests.RequestException:
            if attempt < ITUNES_RETRY_ATTEMPTS:
                await asyncio.sleep(ITUNES_RETRY_BASE_DELAY_SECONDS * (2 ** attempt))
                continue
            return None

        if response.status_code in {429, 500, 502, 503, 504} and attempt < ITUNES_RETRY_ATTEMPTS:
            await asyncio.sleep(ITUNES_RETRY_BASE_DELAY_SECONDS * (2 ** attempt))
            continue

        if not response.ok:
            return None

        try:
            return response.json()
        except ValueError:
            return None

    return None


def create_access_token(user_id: str) -> str:
    expires_at = datetime.now(timezone.utc) + timedelta(days=TOKEN_EXPIRY_DAYS)
    payload = {"sub": user_id, "exp": expires_at}
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    return pwd_context.verify(plain_password, password_hash)


def normalize_email(email: str) -> str:
    return email.strip().lower()


def normalize_username(username: str) -> str:
    return username.strip()


def spotify_track_id(song_url: str) -> Optional[str]:
    patterns = [
        r"(?:open\.)?spotify\.com/track/([A-Za-z0-9]+)",
        r"spotify:track:([A-Za-z0-9]+)",
    ]
    for pattern in patterns:
        match = re.search(pattern, song_url)
        if match:
            return match.group(1)
    return None


def apple_track_id(song_url: str) -> Optional[str]:
    parsed = urlparse(song_url)
    query = parse_qs(parsed.query)
    if query.get("i"):
        return query["i"][0]
    song_match = re.search(r"/song/[^/]+/(\d+)", song_url)
    if song_match:
        return song_match.group(1)
    return None


def apple_embed_url(source_url: str) -> str:
    parsed = urlparse(source_url)
    query_part = f"?{parsed.query}" if parsed.query else ""
    return f"https://embed.music.apple.com{parsed.path}{query_part}"


def safe_avatar(username: str) -> str:
    _ = username
    return ""


def hash_reset_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def resend_configured() -> bool:
    return bool(RESEND_API_KEY and SENDER_EMAIL and RESET_PASSWORD_BASE_URL)


async def send_password_reset_email(recipient_email: str, reset_link: str) -> None:
    if not resend_configured():
        raise HTTPException(status_code=503, detail="Password reset email service is not configured")

    resend.api_key = RESEND_API_KEY
    html = f"""
    <div style=\"background:#020202;padding:24px;color:#fafafa;font-family:Arial,sans-serif;\">
      <h2 style=\"margin:0 0 12px 0;\">Reset your BumpIt password</h2>
      <p style=\"margin:0 0 16px 0;line-height:1.5;\">We received a request to reset your password. This link is valid for 30 minutes.</p>
      <a href=\"{reset_link}\" style=\"display:inline-block;background:#7c3aed;color:#ffffff;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:700;\">Reset password</a>
      <p style=\"margin:16px 0 0 0;line-height:1.5;color:#a1a1aa;\">If you did not request this, you can safely ignore this email.</p>
    </div>
    """

    params = {
        "from": SENDER_EMAIL,
        "to": [recipient_email],
        "subject": "Reset your BumpIt password",
        "html": html,
    }
    try:
        await asyncio.to_thread(resend.Emails.send, params)
    except Exception as exc:  # noqa: BLE001
        logger.exception("Failed to send password reset email")
        raise HTTPException(status_code=502, detail="Failed to send password reset email") from exc


def apple_configured() -> bool:
    return bool(APPLE_TEAM_ID and APPLE_KEY_ID and APPLE_PRIVATE_KEY and APPLE_STOREFRONT)


def spotify_search_configured() -> bool:
    return bool(SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET)


def spotify_oauth_configured() -> bool:
    return bool(SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET and SPOTIFY_REDIRECT_URI)


async def get_spotify_app_access_token() -> str:
    if not spotify_search_configured():
        raise HTTPException(status_code=503, detail="Spotify search is currently unavailable. Please try again shortly.")

    now = int(time.time())
    cached_token = spotify_app_token_cache.get("access_token")
    cached_expiry = int(spotify_app_token_cache.get("expires_at") or 0)
    if cached_token and cached_expiry > now + 30:
        return cached_token

    try:
        response = await asyncio.to_thread(
            requests.post,
            "https://accounts.spotify.com/api/token",
            data={"grant_type": "client_credentials"},
            auth=(SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET),
            timeout=10,
        )
    except requests.RequestException as exc:
        raise HTTPException(status_code=502, detail="Spotify search is currently unavailable. Please try again shortly.") from exc

    if not response.ok:
        raise HTTPException(
            status_code=response.status_code,
            detail=spotify_error_detail(response, "Spotify search is currently unavailable. Please try again shortly."),
        )

    payload = response.json()
    access_token = payload.get("access_token")
    expires_in = int(payload.get("expires_in") or 3600)
    if not access_token:
        raise HTTPException(status_code=502, detail="Spotify search is currently unavailable. Please try again shortly.")

    spotify_app_token_cache["access_token"] = access_token
    spotify_app_token_cache["expires_at"] = now + expires_in
    return access_token


def get_apple_private_key() -> str:
    if not APPLE_PRIVATE_KEY:
        raise HTTPException(status_code=400, detail="Apple Music is not configured")
    return APPLE_PRIVATE_KEY.replace("\\n", "\n")


def build_spotify_auth_url(state: str) -> str:
    if not spotify_oauth_configured():
        raise HTTPException(status_code=400, detail="Spotify integration is not configured yet")

    params = {
        "response_type": "code",
        "client_id": SPOTIFY_CLIENT_ID,
        "redirect_uri": SPOTIFY_REDIRECT_URI,
        "state": state,
        "show_dialog": "true",
    }
    if SPOTIFY_SCOPE.strip():
        params["scope"] = SPOTIFY_SCOPE.strip()

    query = urlencode(params)
    return f"https://accounts.spotify.com/authorize?{query}"


async def spotify_token_request(payload: Dict[str, str]) -> Dict[str, Any]:
    if not spotify_oauth_configured():
        raise HTTPException(status_code=400, detail="Spotify integration is not configured yet")

    try:
        response = await asyncio.to_thread(
            requests.post,
            "https://accounts.spotify.com/api/token",
            data=payload,
            auth=(SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET),
            timeout=10,
        )
    except requests.RequestException as exc:
        raise HTTPException(status_code=502, detail="Spotify token request failed") from exc

    if not response.ok:
        detail = "Spotify token request failed"
        try:
            detail = response.json().get("error_description") or response.json().get("error") or detail
        except ValueError:
            if response.text:
                detail = response.text[:300]
        raise HTTPException(status_code=response.status_code, detail=detail)

    token_payload = response.json()
    return {
        "access_token": token_payload.get("access_token"),
        "refresh_token": token_payload.get("refresh_token"),
        "expires_in": token_payload.get("expires_in", 3600),
        "token_type": token_payload.get("token_type", "Bearer"),
    }


def get_apple_developer_token() -> str:
    if not apple_configured():
        raise HTTPException(status_code=400, detail="Apple Music integration is not configured yet")

    now = int(time.time())
    if apple_token_cache["token"] and apple_token_cache["expires_at"] > now + 60:
        return apple_token_cache["token"]

    payload = {
        "iss": APPLE_TEAM_ID,
        "iat": now,
        "exp": now + 3600,
    }
    headers = {
        "kid": APPLE_KEY_ID,
        "alg": "ES256",
    }
    token = jwt.encode(payload, get_apple_private_key(), algorithm="ES256", headers=headers)
    apple_token_cache["token"] = token
    apple_token_cache["expires_at"] = payload["exp"]
    return token


class RegisterInput(BaseModel):
    username: str = Field(min_length=2, max_length=40)
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)


class LoginInput(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)


class ForgotPasswordInput(BaseModel):
    email: EmailStr


class ResetPasswordInput(BaseModel):
    token: str = Field(min_length=20, max_length=300)
    new_password: str = Field(min_length=6, max_length=128)


class MessageResponse(BaseModel):
    message: str


class AvatarUpdateInput(BaseModel):
    avatar_url: str = Field(default="", max_length=2_000_000)


class SongPostCreate(BaseModel):
    song_url: str = Field(min_length=8, max_length=400)
    caption: str = Field(default="", max_length=280)


class PickerPostCreate(BaseModel):
    platform: str = Field(min_length=3, max_length=40)
    track_id: str = Field(min_length=1, max_length=120)
    song_url: str = Field(min_length=8, max_length=500)
    track_title: str = Field(min_length=1, max_length=200)
    artist_name: str = Field(min_length=1, max_length=200)
    album_name: Optional[str] = Field(default=None, max_length=200)
    artwork_url: Optional[str] = Field(default=None, max_length=700)
    preview_url: Optional[str] = Field(default=None, max_length=700)
    embed_url: Optional[str] = Field(default=None, max_length=700)
    caption: str = Field(default="", max_length=280)


class PickerVibeTrackCreate(BaseModel):
    platform: str = Field(min_length=3, max_length=40)
    track_id: str = Field(min_length=1, max_length=120)
    song_url: str = Field(min_length=8, max_length=500)
    track_title: str = Field(min_length=1, max_length=200)
    artist_name: str = Field(min_length=1, max_length=200)
    album_name: Optional[str] = Field(default=None, max_length=200)
    artwork_url: Optional[str] = Field(default=None, max_length=700)
    preview_url: Optional[str] = Field(default=None, max_length=700)
    embed_url: Optional[str] = Field(default=None, max_length=700)


class PickerVibeCreate(BaseModel):
    tracks: List[PickerVibeTrackCreate] = Field(min_length=1, max_length=5)
    caption: str = Field(default="", max_length=280)


class AppleConfigResponse(BaseModel):
    configured: bool
    storefront: Optional[str] = None


class AppleDeveloperTokenResponse(BaseModel):
    developer_token: str
    storefront: str


class AppleSearchTrack(BaseModel):
    id: str
    platform: str
    track_id: str
    song_url: str
    track_title: str
    artist_name: str
    album_name: Optional[str] = None
    artwork_url: Optional[str] = None
    preview_url: Optional[str] = None
    embed_url: Optional[str] = None


class ItunesAlbumQuery(BaseModel):
    term: str = Field(min_length=1, max_length=200)
    exact_album_name: Optional[str] = Field(default=None, max_length=200)
    exact_artist_name: Optional[str] = Field(default=None, max_length=200)
    collection_id: Optional[int] = Field(default=None, ge=1)


class ItunesAlbumsRequest(BaseModel):
    queries: List[ItunesAlbumQuery] = Field(min_length=1, max_length=30)


class ItunesAlbumsResponse(BaseModel):
    artwork_urls: List[str]


class SpotifyConfigResponse(BaseModel):
    configured: bool
    client_id: Optional[str] = None
    redirect_uri: Optional[str] = None


class SpotifyAuthUrlResponse(BaseModel):
    auth_url: str
    state: str


class SpotifyTokenInput(BaseModel):
    code: str = Field(min_length=5, max_length=800)


class SpotifyRefreshInput(BaseModel):
    refresh_token: str = Field(min_length=5, max_length=1000)


class SpotifyTokenResponse(BaseModel):
    access_token: str
    refresh_token: Optional[str] = None
    expires_in: int
    token_type: str


class SpotifyNowPlayingResponse(BaseModel):
    has_track: bool
    is_playing: bool = False
    track: Optional[AppleSearchTrack] = None
    message: Optional[str] = None


class AuthorSummary(BaseModel):
    id: str
    username: str
    avatar_url: str


class UserPublic(BaseModel):
    id: str
    username: str
    email: EmailStr
    bio: str
    avatar_url: str
    created_at: str


class AuthResponse(BaseModel):
    token: str
    user: UserPublic


class UserStats(BaseModel):
    followers: int
    following: int
    posts: int


class CurrentUserResponse(BaseModel):
    user: UserPublic
    stats: UserStats


class PostResponse(BaseModel):
    id: str
    author_id: str
    author: AuthorSummary
    song_url: str
    caption: str
    platform: str
    track_id: str
    track_title: str
    artist_name: str
    album_name: Optional[str] = None
    artwork_url: Optional[str] = None
    preview_url: Optional[str] = None
    embed_url: Optional[str] = None
    created_at: str
    bump_count: int
    has_bumped: bool
    friend_bumpers: List[str] = Field(default_factory=list)
    post_type: str = "single"
    tracks: List[AppleSearchTrack] = Field(default_factory=list)


class TrendingTrackResponse(BaseModel):
    post_id: str
    track_title: str
    artist_name: str
    artwork_url: Optional[str] = None
    bump_count: int
    platform: str
    song_url: str
    author: AuthorSummary


class FollowUserResponse(BaseModel):
    id: str
    username: str
    bio: str
    avatar_url: str
    follower_count: int
    is_following: bool


class FollowActionResponse(BaseModel):
    following_user_id: str
    status: str


class BumpResponse(BaseModel):
    post_id: str
    bump_count: int
    has_bumped: bool
    message: str


class ProfileResponse(BaseModel):
    user: UserPublic
    stats: UserStats
    is_following: bool
    posts: List[PostResponse]


class PaginatedPostsResponse(BaseModel):
    items: List[PostResponse]
    next_offset: Optional[int] = None
    has_more: bool


class PaginatedUsersResponse(BaseModel):
    items: List[FollowUserResponse]
    next_offset: Optional[int] = None
    has_more: bool


class PaginatedTrendingTracksResponse(BaseModel):
    items: List[TrendingTrackResponse]
    next_offset: Optional[int] = None
    has_more: bool


@app.on_event("startup")
async def setup_indexes() -> None:
    await db.users.create_index([("email", ASCENDING)], unique=True)
    await db.users.create_index([("username_key", ASCENDING)], unique=True)
    await db.follows.create_index([("follower_id", ASCENDING), ("following_id", ASCENDING)], unique=True)
    await db.bumps.create_index([("user_id", ASCENDING), ("post_id", ASCENDING)], unique=True)
    await db.posts.create_index([("created_at", DESCENDING)])
    await db.password_resets.create_index([("token_hash", ASCENDING)], unique=True)
    await db.password_resets.create_index([("user_id", ASCENDING), ("created_at", DESCENDING)])


@app.on_event("shutdown")
async def shutdown_db_client() -> None:
    client.close()


async def get_user_stats(user_id: str) -> UserStats:
    follower_count = await db.follows.count_documents({"following_id": user_id})
    following_count = await db.follows.count_documents({"follower_id": user_id})
    post_count = await db.posts.count_documents({"author_id": user_id})
    return UserStats(followers=follower_count, following=following_count, posts=post_count)


async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
) -> UserPublic:
    token = credentials.credentials
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        user_id = payload.get("sub")
        if not user_id:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")
    except JWTError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token") from exc

    user_doc = await db.users.find_one(
        {"id": user_id},
        {"_id": 0, "password_hash": 0, "username_key": 0},
    )
    if not user_doc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")
    return UserPublic(**user_doc)


async def fetch_song_metadata(song_url: str) -> Dict[str, Optional[str]]:
    if "spotify.com" in song_url:
        track_id = spotify_track_id(song_url)
        if not track_id:
            raise HTTPException(status_code=400, detail="Please provide a valid Spotify track link")

        canonical_url = f"https://open.spotify.com/track/{track_id}"
        title = "Spotify Track"
        artist_name = "Unknown Artist"
        artwork_url = None
        try:
            response = await asyncio.to_thread(
                requests.get,
                "https://open.spotify.com/oembed",
                params={"url": canonical_url},
                timeout=8,
            )
            if response.ok:
                payload = response.json()
                title = payload.get("title") or title
                artist_name = payload.get("author_name") or artist_name
                artwork_url = payload.get("thumbnail_url")
        except requests.RequestException:
            pass

        return {
            "song_url": canonical_url,
            "platform": "spotify",
            "track_id": track_id,
            "track_title": title,
            "artist_name": artist_name,
            "album_name": None,
            "artwork_url": artwork_url,
            "preview_url": None,
            "embed_url": f"https://open.spotify.com/embed/track/{track_id}?utm_source=generator&theme=0&locale=en-US",
        }

    if "music.apple.com" in song_url:
        track_id = apple_track_id(song_url)
        if not track_id:
            raise HTTPException(
                status_code=400,
                detail="Please share an Apple Music song link that contains a track id",
            )

        track_title = "Apple Music Track"
        artist_name = "Unknown Artist"
        album_name = None
        artwork_url = None
        preview_url = None
        canonical_url = song_url
        try:
            response = await asyncio.to_thread(
                requests.get,
                "https://itunes.apple.com/lookup",
                params={"id": track_id},
                timeout=8,
            )
            if response.ok:
                payload = response.json()
                if payload.get("results"):
                    song = payload["results"][0]
                    track_title = song.get("trackName") or track_title
                    artist_name = song.get("artistName") or artist_name
                    album_name = song.get("collectionName")
                    artwork_url = song.get("artworkUrl100")
                    preview_url = song.get("previewUrl")
                    canonical_url = song.get("trackViewUrl") or canonical_url
        except requests.RequestException:
            pass

        return {
            "song_url": canonical_url,
            "platform": "apple_music",
            "track_id": track_id,
            "track_title": track_title,
            "artist_name": artist_name,
            "album_name": album_name,
            "artwork_url": artwork_url,
            "preview_url": preview_url,
            "embed_url": apple_embed_url(canonical_url),
        }

    raise HTTPException(status_code=400, detail="Only Spotify and Apple Music links are supported")


async def build_post_responses(posts: List[Dict], viewer_user_id: str) -> List[PostResponse]:
    if not posts:
        return []

    author_ids = sorted({post["author_id"] for post in posts})
    authors = await db.users.find(
        {"id": {"$in": author_ids}},
        {"_id": 0, "id": 1, "username": 1, "avatar_url": 1},
    ).to_list(200)
    author_map = {author["id"]: author for author in authors}

    post_ids = [post["id"] for post in posts]
    bump_docs = await db.bumps.find(
        {"post_id": {"$in": post_ids}},
        {"_id": 0, "post_id": 1, "user_id": 1, "created_at": 1},
    ).sort("created_at", DESCENDING).to_list(1000)

    followed_docs = await db.follows.find(
        {"follower_id": viewer_user_id},
        {"_id": 0, "following_id": 1},
    ).to_list(500)
    followed_user_ids = {doc["following_id"] for doc in followed_docs}

    friend_bumper_user_ids = sorted({
        bump["user_id"]
        for bump in bump_docs
        if bump["user_id"] in followed_user_ids
    })
    friend_user_map: Dict[str, str] = {}
    if friend_bumper_user_ids:
        friend_users = await db.users.find(
            {"id": {"$in": friend_bumper_user_ids}},
            {"_id": 0, "id": 1, "username": 1},
        ).to_list(500)
        friend_user_map = {user["id"]: user["username"] for user in friend_users}

    bump_counter: Dict[str, int] = {}
    bumped_by_viewer: set[str] = set()
    friend_bumpers_by_post: Dict[str, List[str]] = {}
    for bump in bump_docs:
        bump_post_id = bump["post_id"]
        bump_user_id = bump["user_id"]
        bump_counter[bump_post_id] = bump_counter.get(bump_post_id, 0) + 1
        if bump_user_id == viewer_user_id:
            bumped_by_viewer.add(bump_post_id)

        if bump_user_id in followed_user_ids:
            username = friend_user_map.get(bump_user_id)
            if username:
                current = friend_bumpers_by_post.setdefault(bump_post_id, [])
                if username not in current and len(current) < 3:
                    current.append(username)

    response: List[PostResponse] = []

    def metadata_to_track(metadata: Dict[str, Optional[str]]) -> AppleSearchTrack:
        track_id = metadata.get("track_id") or ""
        return AppleSearchTrack(
            id=track_id,
            platform=metadata.get("platform") or "spotify",
            track_id=track_id,
            song_url=metadata.get("song_url") or "",
            track_title=metadata.get("track_title") or "Untitled Track",
            artist_name=metadata.get("artist_name") or "Unknown Artist",
            album_name=metadata.get("album_name"),
            artwork_url=metadata.get("artwork_url"),
            preview_url=metadata.get("preview_url"),
            embed_url=metadata.get("embed_url"),
        )

    for post in posts:
        author = author_map.get(
            post["author_id"],
            {"id": post["author_id"], "username": "Unknown", "avatar_url": safe_avatar("Unknown")},
        )

        raw_tracks = post.get("tracks") or []
        tracks: List[AppleSearchTrack] = []
        for raw_track in raw_tracks:
            if isinstance(raw_track, dict):
                tracks.append(metadata_to_track(raw_track))

        if not tracks:
            tracks = [
                metadata_to_track(
                    {
                        "platform": post.get("platform"),
                        "track_id": post.get("track_id"),
                        "song_url": post.get("song_url"),
                        "track_title": post.get("track_title"),
                        "artist_name": post.get("artist_name"),
                        "album_name": post.get("album_name"),
                        "artwork_url": post.get("artwork_url"),
                        "preview_url": post.get("preview_url"),
                        "embed_url": post.get("embed_url"),
                    }
                )
            ]

        post_type = post.get("post_type") or ("vibe" if len(tracks) > 1 else "single")
        lead_track = tracks[0]

        response.append(
            PostResponse(
                id=post["id"],
                author_id=post["author_id"],
                author=AuthorSummary(**author),
                song_url=lead_track.song_url,
                caption=post.get("caption", ""),
                platform=lead_track.platform,
                track_id=lead_track.track_id,
                track_title=lead_track.track_title,
                artist_name=lead_track.artist_name,
                album_name=lead_track.album_name,
                artwork_url=lead_track.artwork_url,
                preview_url=lead_track.preview_url,
                embed_url=lead_track.embed_url,
                created_at=post["created_at"],
                bump_count=bump_counter.get(post["id"], 0),
                has_bumped=post["id"] in bumped_by_viewer,
                friend_bumpers=friend_bumpers_by_post.get(post["id"], []),
                post_type=post_type,
                tracks=tracks,
            )
        )

    return response


async def build_discover_user_responses(users: List[Dict[str, Any]], viewer_user_id: str) -> List[FollowUserResponse]:
    if not users:
        return []

    user_ids = [user["id"] for user in users]
    following_docs = await db.follows.find(
        {"follower_id": viewer_user_id, "following_id": {"$in": user_ids}},
        {"_id": 0, "following_id": 1},
    ).to_list(2000)
    following_ids = {doc["following_id"] for doc in following_docs}

    follower_count_docs = await db.follows.aggregate(
        [
            {"$match": {"following_id": {"$in": user_ids}}},
            {"$group": {"_id": "$following_id", "count": {"$sum": 1}}},
        ]
    ).to_list(2000)
    follower_count_map = {entry["_id"]: entry["count"] for entry in follower_count_docs}

    return [
        FollowUserResponse(
            id=user["id"],
            username=user["username"],
            bio=user.get("bio", ""),
            avatar_url=user.get("avatar_url", safe_avatar(user["username"])),
            follower_count=follower_count_map.get(user["id"], 0),
            is_following=user["id"] in following_ids,
        )
        for user in users
    ]


def normalize_picker_track(track: PickerVibeTrackCreate) -> Dict[str, Optional[str]]:
    platform = track.platform.strip().lower()
    if platform not in {"spotify", "apple_music"}:
        raise HTTPException(status_code=400, detail="Unsupported music platform")

    metadata = {
        "song_url": track.song_url.strip(),
        "platform": platform,
        "track_id": track.track_id.strip(),
        "track_title": track.track_title.strip(),
        "artist_name": track.artist_name.strip(),
        "album_name": track.album_name.strip() if track.album_name else None,
        "artwork_url": track.artwork_url.strip() if track.artwork_url else None,
        "preview_url": track.preview_url.strip() if track.preview_url else None,
        "embed_url": track.embed_url.strip() if track.embed_url else None,
    }

    if not metadata["embed_url"] and platform == "apple_music":
        metadata["embed_url"] = apple_embed_url(metadata["song_url"])

    if not metadata["embed_url"] and platform == "spotify":
        metadata["embed_url"] = (
            f"https://open.spotify.com/embed/track/{metadata['track_id']}?utm_source=generator&theme=0&locale=en-US"
        )

    return metadata


def create_post_document(
    author_id: str,
    metadata: Dict[str, Optional[str]],
    caption: str,
    *,
    post_type: str = "single",
    tracks: Optional[List[Dict[str, Optional[str]]]] = None,
) -> Dict[str, Optional[str]]:
    normalized_tracks = tracks or [metadata]
    return {
        "id": str(uuid.uuid4()),
        "author_id": author_id,
        "song_url": metadata["song_url"],
        "caption": caption.strip(),
        "platform": metadata["platform"],
        "track_id": metadata["track_id"],
        "track_title": metadata["track_title"],
        "artist_name": metadata["artist_name"],
        "album_name": metadata.get("album_name"),
        "artwork_url": metadata.get("artwork_url"),
        "preview_url": metadata.get("preview_url"),
        "embed_url": metadata.get("embed_url"),
        "created_at": now_iso(),
        "post_type": post_type,
        "tracks": normalized_tracks,
    }


def spotify_error_detail(response: requests.Response, fallback: str) -> str:
    detail = fallback
    try:
        payload = response.json()
        detail = payload.get("error", {}).get("message") or payload.get("error_description") or payload.get("error") or fallback
    except ValueError:
        if response.text:
            detail = response.text[:300]
    return detail


def spotify_item_to_track(item: Dict[str, Any]) -> Optional[AppleSearchTrack]:
    track_id = item.get("id")
    if not track_id:
        return None

    artists = item.get("artists", [])
    artist_name = ", ".join(artist.get("name", "") for artist in artists if artist.get("name")) or "Unknown Artist"
    images = item.get("album", {}).get("images", [])
    artwork_url = images[0].get("url") if images else None
    song_url = item.get("external_urls", {}).get("spotify") or f"https://open.spotify.com/track/{track_id}"

    return AppleSearchTrack(
        id=track_id,
        platform="spotify",
        track_id=track_id,
        song_url=song_url,
        track_title=item.get("name", "Spotify Track"),
        artist_name=artist_name,
        album_name=item.get("album", {}).get("name"),
        artwork_url=artwork_url,
        preview_url=item.get("preview_url"),
        embed_url=f"https://open.spotify.com/embed/track/{track_id}?utm_source=generator&theme=0&locale=en-US",
    )


async def itunes_album_artwork(query: ItunesAlbumQuery) -> Optional[str]:
    if query.collection_id:
        endpoint = "https://itunes.apple.com/lookup"
        params = {"id": query.collection_id, "entity": "album", "country": "us"}
    else:
        endpoint = "https://itunes.apple.com/search"
        params = {
            "term": query.term,
            "entity": "album",
            "limit": 12 if query.exact_album_name else 1,
            "country": "us",
        }

    payload = await itunes_request_json(endpoint, params)
    if not payload:
        return None

    results = payload.get("results", [])
    if not results:
        return None

    selected = results[0]
    if query.exact_album_name:
        album_name = query.exact_album_name.strip().lower()
        artist_name = (query.exact_artist_name or "").strip().lower()

        def _matches(item: Dict[str, Any]) -> bool:
            item_album_name = (item.get("collectionName") or "").strip().lower()
            item_artist_name = (item.get("artistName") or "").strip().lower()
            album_match = item_album_name == album_name
            artist_match = item_artist_name == artist_name if artist_name else True
            return album_match and artist_match

        selected = next((item for item in results if _matches(item)), selected)

    artwork_url = selected.get("artworkUrl100")
    if not artwork_url:
        return None

    return artwork_url.replace("100x100", "600x600")


@api_router.get("/")
async def root() -> Dict[str, str]:
    return {"message": "BumpIt API is running"}


@api_router.post("/integrations/itunes/albums", response_model=ItunesAlbumsResponse)
async def get_itunes_albums(payload: ItunesAlbumsRequest) -> ItunesAlbumsResponse:
    cache_key = itunes_payload_cache_key(payload)
    cached_urls = await get_cached_itunes_album_artwork(cache_key)
    if cached_urls is not None:
        return ItunesAlbumsResponse(artwork_urls=cached_urls)

    artwork_tasks = [itunes_album_artwork(query) for query in payload.queries]
    artwork_results = await asyncio.gather(*artwork_tasks)
    cleaned = [url for url in artwork_results if url]
    await set_cached_itunes_album_artwork(cache_key, cleaned)
    return ItunesAlbumsResponse(artwork_urls=cleaned)


@api_router.post("/auth/register", response_model=AuthResponse)
async def register(payload: RegisterInput) -> AuthResponse:
    username = normalize_username(payload.username)
    email = normalize_email(payload.email)
    username_key = username.lower()

    existing_email = await db.users.find_one({"email": email}, {"_id": 0, "id": 1})
    if existing_email:
        raise HTTPException(status_code=400, detail="Email is already registered")

    existing_username = await db.users.find_one({"username_key": username_key}, {"_id": 0, "id": 1})
    if existing_username:
        raise HTTPException(status_code=400, detail="Username is already taken")

    user_id = str(uuid.uuid4())
    created_at = now_iso()
    user_doc = {
        "id": user_id,
        "username": username,
        "username_key": username_key,
        "email": email,
        "password_hash": hash_password(payload.password),
        "bio": "Sharing tracks on BumpIt",
        "avatar_url": safe_avatar(username),
        "created_at": created_at,
    }

    try:
        await db.users.insert_one(user_doc.copy())
    except DuplicateKeyError as exc:
        raise HTTPException(status_code=400, detail="User already exists") from exc

    public_user = UserPublic(
        id=user_doc["id"],
        username=user_doc["username"],
        email=user_doc["email"],
        bio=user_doc["bio"],
        avatar_url=user_doc["avatar_url"],
        created_at=user_doc["created_at"],
    )
    token = create_access_token(user_id)
    return AuthResponse(token=token, user=public_user)


@api_router.post("/auth/login", response_model=AuthResponse)
async def login(payload: LoginInput) -> AuthResponse:
    email = normalize_email(payload.email)
    user_doc = await db.users.find_one({"email": email}, {"_id": 0})
    if not user_doc:
        raise HTTPException(status_code=401, detail="Invalid email or password")

    if not verify_password(payload.password, user_doc["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid email or password")

    token = create_access_token(user_doc["id"])
    public_user = UserPublic(
        id=user_doc["id"],
        username=user_doc["username"],
        email=user_doc["email"],
        bio=user_doc["bio"],
        avatar_url=user_doc["avatar_url"],
        created_at=user_doc["created_at"],
    )
    return AuthResponse(token=token, user=public_user)


@api_router.get("/auth/me", response_model=CurrentUserResponse)
async def get_me(current_user: UserPublic = Depends(get_current_user)) -> CurrentUserResponse:
    stats = await get_user_stats(current_user.id)
    return CurrentUserResponse(user=current_user, stats=stats)


@api_router.post("/auth/forgot-password", response_model=MessageResponse)
async def forgot_password(payload: ForgotPasswordInput) -> MessageResponse:
    email = normalize_email(payload.email)

    if not resend_configured():
        raise HTTPException(status_code=503, detail="Password reset email is not configured yet")

    user_doc = await db.users.find_one({"email": email}, {"_id": 0, "id": 1, "email": 1})
    if not user_doc:
        return MessageResponse(message="If an account exists for this email, a reset link has been sent")

    await db.password_resets.update_many(
        {"user_id": user_doc["id"], "used_at": None},
        {"$set": {"used_at": now_iso()}},
    )

    raw_token = secrets.token_urlsafe(48)
    token_hash = hash_reset_token(raw_token)
    expires_at = (datetime.now(timezone.utc) + timedelta(minutes=RESET_TOKEN_EXPIRY_MINUTES)).isoformat()

    reset_doc = {
        "id": str(uuid.uuid4()),
        "user_id": user_doc["id"],
        "token_hash": token_hash,
        "created_at": now_iso(),
        "expires_at": expires_at,
        "used_at": None,
    }
    await db.password_resets.insert_one(reset_doc.copy())

    reset_link = f"{RESET_PASSWORD_BASE_URL.rstrip('/')}/auth?mode=reset&token={raw_token}"
    await send_password_reset_email(user_doc["email"], reset_link)

    return MessageResponse(message="If an account exists for this email, a reset link has been sent")


@api_router.post("/auth/reset-password", response_model=MessageResponse)
async def reset_password(payload: ResetPasswordInput) -> MessageResponse:
    token_hash = hash_reset_token(payload.token)
    reset_doc = await db.password_resets.find_one({"token_hash": token_hash}, {"_id": 0})

    if not reset_doc:
        raise HTTPException(status_code=400, detail="Invalid reset token")

    if reset_doc.get("used_at"):
        raise HTTPException(status_code=400, detail="This reset link has already been used")

    expires_at = datetime.fromisoformat(reset_doc["expires_at"])
    if expires_at < datetime.now(timezone.utc):
        raise HTTPException(status_code=400, detail="Reset link has expired")

    user_doc = await db.users.find_one({"id": reset_doc["user_id"]}, {"_id": 0, "id": 1})
    if not user_doc:
        raise HTTPException(status_code=404, detail="User not found")

    await db.users.update_one(
        {"id": user_doc["id"]},
        {"$set": {"password_hash": hash_password(payload.new_password)}},
    )
    await db.password_resets.update_one(
        {"id": reset_doc["id"]},
        {"$set": {"used_at": now_iso()}},
    )

    return MessageResponse(message="Password has been reset successfully")


@api_router.patch("/profile/me/avatar", response_model=UserPublic)
async def update_my_avatar(
    payload: AvatarUpdateInput,
    current_user: UserPublic = Depends(get_current_user),
) -> UserPublic:
    avatar_url = payload.avatar_url.strip()

    if avatar_url:
        valid_prefixes = ("data:image/", "https://", "http://")
        if not avatar_url.startswith(valid_prefixes):
            raise HTTPException(status_code=400, detail="Avatar must be an image data URL or https/http URL")

    await db.users.update_one(
        {"id": current_user.id},
        {"$set": {"avatar_url": avatar_url}},
    )

    updated_user = await db.users.find_one(
        {"id": current_user.id},
        {"_id": 0, "password_hash": 0, "username_key": 0},
    )
    if not updated_user:
        raise HTTPException(status_code=404, detail="User not found")

    return UserPublic(**updated_user)


@api_router.get("/integrations/apple/config", response_model=AppleConfigResponse)
async def get_apple_config(current_user: UserPublic = Depends(get_current_user)) -> AppleConfigResponse:
    _ = current_user
    return AppleConfigResponse(configured=apple_configured(), storefront=APPLE_STOREFRONT)


@api_router.get("/integrations/apple/developer-token", response_model=AppleDeveloperTokenResponse)
async def apple_developer_token(current_user: UserPublic = Depends(get_current_user)) -> AppleDeveloperTokenResponse:
    _ = current_user
    return AppleDeveloperTokenResponse(
        developer_token=get_apple_developer_token(),
        storefront=APPLE_STOREFRONT,
    )


@api_router.get("/integrations/apple/search", response_model=List[AppleSearchTrack])
async def apple_search_tracks(
    q: str,
    limit: int = 12,
    current_user: UserPublic = Depends(get_current_user),
) -> List[AppleSearchTrack]:
    _ = current_user
    query = q.strip()
    if not query:
        return []

    token = get_apple_developer_token()
    safe_limit = max(1, min(limit, 10))

    try:
        response = await asyncio.to_thread(
            requests.get,
            f"https://api.music.apple.com/v1/catalog/{APPLE_STOREFRONT}/search",
            params={"term": query, "types": "songs", "limit": safe_limit},
            headers={"Authorization": f"Bearer {token}"},
            timeout=10,
        )
    except requests.RequestException as exc:
        raise HTTPException(status_code=502, detail="Apple Music request failed") from exc

    if not response.ok:
        detail = "Apple Music search failed"
        try:
            error_payload = response.json()
            errors = error_payload.get("errors", [])
            if errors and errors[0].get("detail"):
                detail = errors[0]["detail"]
        except ValueError:
            if response.text:
                detail = response.text[:300]
        raise HTTPException(status_code=response.status_code, detail=detail)

    payload = response.json()
    raw_tracks = payload.get("results", {}).get("songs", {}).get("data", [])
    results: List[AppleSearchTrack] = []

    for item in raw_tracks:
        attributes = item.get("attributes", {})
        song_url = attributes.get("url") or ""
        if not song_url:
            continue

        artwork_template = attributes.get("artwork", {}).get("url")
        artwork_url = None
        if artwork_template:
            artwork_url = artwork_template.replace("{w}", "512").replace("{h}", "512")

        previews = attributes.get("previews", [])
        preview_url = previews[0]["url"] if previews and previews[0].get("url") else None

        results.append(
            AppleSearchTrack(
                id=item.get("id", ""),
                platform="apple_music",
                track_id=item.get("id", ""),
                song_url=song_url,
                track_title=attributes.get("name", "Apple Music Track"),
                artist_name=attributes.get("artistName", "Unknown Artist"),
                album_name=attributes.get("albumName"),
                artwork_url=artwork_url,
                preview_url=preview_url,
                embed_url=apple_embed_url(song_url),
            )
        )

    return results


@api_router.get("/integrations/spotify/config", response_model=SpotifyConfigResponse)
async def get_spotify_config(current_user: UserPublic = Depends(get_current_user)) -> SpotifyConfigResponse:
    _ = current_user
    return SpotifyConfigResponse(
        configured=spotify_search_configured(),
        client_id=SPOTIFY_CLIENT_ID if spotify_search_configured() else None,
        redirect_uri=SPOTIFY_REDIRECT_URI if spotify_oauth_configured() else None,
    )


@api_router.get("/integrations/spotify/auth-url", response_model=SpotifyAuthUrlResponse)
async def spotify_auth_url(
    state: Optional[str] = None,
    current_user: UserPublic = Depends(get_current_user),
) -> SpotifyAuthUrlResponse:
    _ = current_user
    final_state = (state or secrets.token_urlsafe(24)).strip()
    return SpotifyAuthUrlResponse(auth_url=build_spotify_auth_url(final_state), state=final_state)


@api_router.post("/integrations/spotify/token", response_model=SpotifyTokenResponse)
async def spotify_exchange_token(
    payload: SpotifyTokenInput,
    current_user: UserPublic = Depends(get_current_user),
) -> SpotifyTokenResponse:
    _ = current_user
    token = await spotify_token_request(
        {
            "grant_type": "authorization_code",
            "code": payload.code,
            "redirect_uri": SPOTIFY_REDIRECT_URI,
        }
    )
    return SpotifyTokenResponse(**token)


@api_router.post("/integrations/spotify/refresh", response_model=SpotifyTokenResponse)
async def spotify_refresh_token(
    payload: SpotifyRefreshInput,
    current_user: UserPublic = Depends(get_current_user),
) -> SpotifyTokenResponse:
    _ = current_user
    token = await spotify_token_request(
        {
            "grant_type": "refresh_token",
            "refresh_token": payload.refresh_token,
        }
    )
    if not token.get("refresh_token"):
        token["refresh_token"] = payload.refresh_token
    return SpotifyTokenResponse(**token)


@api_router.get("/integrations/spotify/now-playing", response_model=SpotifyNowPlayingResponse)
async def spotify_now_playing(
    spotify_access_token: str = Header(default="", alias="X-Spotify-Access-Token"),
    current_user: UserPublic = Depends(get_current_user),
) -> SpotifyNowPlayingResponse:
    _ = current_user
    token = spotify_access_token.strip()
    if not token:
        raise HTTPException(status_code=400, detail="Spotify access token is missing")

    try:
        response = await asyncio.to_thread(
            requests.get,
            "https://api.spotify.com/v1/me/player/currently-playing",
            headers={"Authorization": f"Bearer {token}"},
            timeout=10,
        )
    except requests.RequestException as exc:
        raise HTTPException(status_code=502, detail="Spotify now-playing request failed") from exc

    if response.status_code == 204:
        return SpotifyNowPlayingResponse(has_track=False, is_playing=False, message="No track currently playing")
    if response.status_code == 401:
        raise HTTPException(status_code=401, detail="Spotify session expired")
    if response.status_code == 403:
        raise HTTPException(
            status_code=403,
            detail="Spotify token missing currently-playing scope. Reconnect Spotify.",
        )
    if not response.ok:
        raise HTTPException(
            status_code=response.status_code,
            detail=spotify_error_detail(response, "Spotify now-playing request failed"),
        )

    payload = response.json()
    track = spotify_item_to_track(payload.get("item") or {})
    if not track:
        return SpotifyNowPlayingResponse(has_track=False, is_playing=False, message="No track currently playing")

    return SpotifyNowPlayingResponse(
        has_track=True,
        is_playing=bool(payload.get("is_playing")),
        track=track,
        message=None,
    )


@api_router.get("/integrations/spotify/search", response_model=List[AppleSearchTrack])
async def spotify_search_tracks(
    q: str,
    limit: int = 12,
    current_user: UserPublic = Depends(get_current_user),
) -> List[AppleSearchTrack]:
    _ = current_user
    query = q.strip()
    if not query:
        return []

    spotify_access_token = await get_spotify_app_access_token()

    safe_limit = max(1, min(limit, 10))
    try:
        response = await asyncio.to_thread(
            requests.get,
            "https://api.spotify.com/v1/search",
            params={"q": query, "type": "track", "limit": safe_limit},
            headers={"Authorization": f"Bearer {spotify_access_token}"},
            timeout=10,
        )
    except requests.RequestException as exc:
        raise HTTPException(status_code=502, detail="Spotify search failed") from exc

    if response.status_code == 401:
        raise HTTPException(status_code=401, detail="Spotify session expired")
    if not response.ok:
        raise HTTPException(
            status_code=response.status_code,
            detail=spotify_error_detail(response, "Spotify search failed"),
        )

    payload = response.json()
    raw_tracks = payload.get("tracks", {}).get("items", [])
    tracks = [spotify_item_to_track(item) for item in raw_tracks]
    return [track for track in tracks if track]


@api_router.post("/posts/from-picker", response_model=PostResponse)
async def create_post_from_picker(
    payload: PickerPostCreate,
    current_user: UserPublic = Depends(get_current_user),
) -> PostResponse:
    metadata = normalize_picker_track(
        PickerVibeTrackCreate(
            platform=payload.platform,
            track_id=payload.track_id,
            song_url=payload.song_url,
            track_title=payload.track_title,
            artist_name=payload.artist_name,
            album_name=payload.album_name,
            artwork_url=payload.artwork_url,
            preview_url=payload.preview_url,
            embed_url=payload.embed_url,
        )
    )

    post_doc = create_post_document(current_user.id, metadata, payload.caption, post_type="single", tracks=[metadata])
    await db.posts.insert_one(post_doc.copy())
    enriched = await build_post_responses([post_doc], current_user.id)
    return enriched[0]


@api_router.post("/posts/vibe/from-picker", response_model=PostResponse)
async def create_vibe_from_picker(
    payload: PickerVibeCreate,
    current_user: UserPublic = Depends(get_current_user),
) -> PostResponse:
    normalized_tracks = [normalize_picker_track(track) for track in payload.tracks]

    if any(track["platform"] != "spotify" for track in normalized_tracks):
        raise HTTPException(status_code=400, detail="Vibe songs currently support Spotify only")

    if len(normalized_tracks) > 5:
        raise HTTPException(status_code=400, detail="Vibe can include up to 5 songs")

    lead_track = normalized_tracks[0]
    post_doc = create_post_document(
        current_user.id,
        lead_track,
        payload.caption,
        post_type="vibe",
        tracks=normalized_tracks,
    )
    await db.posts.insert_one(post_doc.copy())
    enriched = await build_post_responses([post_doc], current_user.id)
    return enriched[0]


@api_router.post("/posts", response_model=PostResponse)
async def create_post(payload: SongPostCreate, current_user: UserPublic = Depends(get_current_user)) -> PostResponse:
    metadata = await fetch_song_metadata(payload.song_url.strip())
    post_doc = create_post_document(current_user.id, metadata, payload.caption, post_type="single", tracks=[metadata])
    await db.posts.insert_one(post_doc.copy())
    enriched = await build_post_responses([post_doc], current_user.id)
    return enriched[0]


@api_router.get("/feed", response_model=List[PostResponse])
async def get_feed(
    limit: int = 50,
    current_user: UserPublic = Depends(get_current_user),
) -> List[PostResponse]:
    follow_docs = await db.follows.find(
        {"follower_id": current_user.id},
        {"_id": 0, "following_id": 1},
    ).to_list(500)
    author_ids = [current_user.id, *[doc["following_id"] for doc in follow_docs]]

    posts = await db.posts.find(
        {"author_id": {"$in": author_ids}},
        {"_id": 0},
    ).sort("created_at", DESCENDING).limit(limit).to_list(limit)
    return await build_post_responses(posts, current_user.id)


@api_router.get("/feed/paginated", response_model=PaginatedPostsResponse)
async def get_feed_paginated(
    limit: int = 20,
    offset: int = 0,
    current_user: UserPublic = Depends(get_current_user),
) -> PaginatedPostsResponse:
    safe_limit = sanitize_page_size(limit, default=20, max_limit=50)
    safe_offset = sanitize_offset(offset)

    follow_docs = await db.follows.find(
        {"follower_id": current_user.id},
        {"_id": 0, "following_id": 1},
    ).to_list(2000)
    author_ids = [current_user.id, *[doc["following_id"] for doc in follow_docs]]

    raw_posts = await db.posts.find(
        {"author_id": {"$in": author_ids}},
        {"_id": 0},
    ).sort("created_at", DESCENDING).skip(safe_offset).limit(safe_limit + 1).to_list(safe_limit + 1)

    has_more = len(raw_posts) > safe_limit
    page_posts = raw_posts[:safe_limit]
    items = await build_post_responses(page_posts, current_user.id)

    return PaginatedPostsResponse(
        items=items,
        has_more=has_more,
        next_offset=safe_offset + safe_limit if has_more else None,
    )


@api_router.get("/users/discover", response_model=List[FollowUserResponse])
async def discover_users(
    q: str = "",
    current_user: UserPublic = Depends(get_current_user),
) -> List[FollowUserResponse]:
    lookup = {"id": {"$ne": current_user.id}}
    if q.strip():
        lookup["$or"] = [
            {"username": {"$regex": q.strip(), "$options": "i"}},
            {"bio": {"$regex": q.strip(), "$options": "i"}},
        ]

    users = await db.users.find(
        lookup,
        {"_id": 0, "password_hash": 0, "username_key": 0, "email": 0},
    ).sort("username_key", ASCENDING).limit(30).to_list(30)
    return await build_discover_user_responses(users, current_user.id)


@api_router.get("/users/discover/paginated", response_model=PaginatedUsersResponse)
async def discover_users_paginated(
    q: str = "",
    limit: int = 20,
    offset: int = 0,
    current_user: UserPublic = Depends(get_current_user),
) -> PaginatedUsersResponse:
    safe_limit = sanitize_page_size(limit, default=20, max_limit=50)
    safe_offset = sanitize_offset(offset)

    lookup: Dict[str, Any] = {"id": {"$ne": current_user.id}}
    if q.strip():
        lookup["$or"] = [
            {"username": {"$regex": q.strip(), "$options": "i"}},
            {"bio": {"$regex": q.strip(), "$options": "i"}},
        ]

    users = await db.users.find(
        lookup,
        {"_id": 0, "password_hash": 0, "username_key": 0, "email": 0},
    ).sort("username_key", ASCENDING).skip(safe_offset).limit(safe_limit + 1).to_list(safe_limit + 1)

    has_more = len(users) > safe_limit
    page_users = users[:safe_limit]
    items = await build_discover_user_responses(page_users, current_user.id)

    return PaginatedUsersResponse(
        items=items,
        has_more=has_more,
        next_offset=safe_offset + safe_limit if has_more else None,
    )


@api_router.get("/discover/trending-tracks", response_model=List[TrendingTrackResponse])
async def discover_trending_tracks(
    limit: int = 12,
    window: str = "all",
    current_user: UserPublic = Depends(get_current_user),
) -> List[TrendingTrackResponse]:
    _ = current_user
    safe_limit = max(1, min(limit, 30))
    threshold = trending_window_threshold(window)

    match_stage: Dict[str, Any] = {}
    if threshold:
        match_stage = {"created_at": {"$gte": threshold}}

    pipeline: List[Dict[str, Any]] = []
    if match_stage:
        pipeline.append({"$match": match_stage})
    pipeline.extend(
        [
            {"$group": {"_id": "$post_id", "bump_count": {"$sum": 1}}},
            {"$sort": {"bump_count": -1}},
            {"$limit": safe_limit},
        ]
    )

    bump_groups = await db.bumps.aggregate(pipeline).to_list(safe_limit)

    if not bump_groups:
        return []

    post_ids = [entry.get("_id") for entry in bump_groups if entry.get("_id")]
    posts = await db.posts.find(
        {"id": {"$in": post_ids}},
        {
            "_id": 0,
            "id": 1,
            "track_title": 1,
            "artist_name": 1,
            "artwork_url": 1,
            "platform": 1,
            "song_url": 1,
            "author_id": 1,
        },
    ).to_list(len(post_ids))
    post_map = {post["id"]: post for post in posts}

    author_ids = sorted({post["author_id"] for post in posts})
    authors = await db.users.find(
        {"id": {"$in": author_ids}},
        {"_id": 0, "id": 1, "username": 1, "avatar_url": 1},
    ).to_list(len(author_ids) or 1)
    author_map = {author["id"]: author for author in authors}

    trending: List[TrendingTrackResponse] = []
    for entry in bump_groups:
        post_id = entry.get("_id")
        bump_count = int(entry.get("bump_count", 0))
        post = post_map.get(post_id)
        if not post:
            continue

        author = author_map.get(
            post["author_id"],
            {"id": post["author_id"], "username": "Unknown", "avatar_url": safe_avatar("Unknown")},
        )

        trending.append(
            TrendingTrackResponse(
                post_id=post["id"],
                track_title=post.get("track_title", "Untitled Track"),
                artist_name=post.get("artist_name", "Unknown Artist"),
                artwork_url=post.get("artwork_url"),
                bump_count=bump_count,
                platform=post.get("platform", "spotify"),
                song_url=post.get("song_url", ""),
                author=AuthorSummary(**author),
            )
        )

    return trending


@api_router.get("/discover/trending-tracks/paginated", response_model=PaginatedTrendingTracksResponse)
async def discover_trending_tracks_paginated(
    limit: int = 20,
    offset: int = 0,
    window: str = "all",
    current_user: UserPublic = Depends(get_current_user),
) -> PaginatedTrendingTracksResponse:
    _ = current_user
    safe_limit = sanitize_page_size(limit, default=20, max_limit=50)
    safe_offset = sanitize_offset(offset)
    threshold = trending_window_threshold(window)

    match_stage: Dict[str, Any] = {}
    if threshold:
        match_stage = {"created_at": {"$gte": threshold}}

    pipeline: List[Dict[str, Any]] = []
    if match_stage:
        pipeline.append({"$match": match_stage})
    pipeline.extend(
        [
            {"$group": {"_id": "$post_id", "bump_count": {"$sum": 1}}},
            {"$sort": {"bump_count": -1}},
            {"$skip": safe_offset},
            {"$limit": safe_limit + 1},
        ]
    )

    bump_groups = await db.bumps.aggregate(pipeline).to_list(safe_limit + 1)
    has_more = len(bump_groups) > safe_limit
    page_groups = bump_groups[:safe_limit]

    if not page_groups:
        return PaginatedTrendingTracksResponse(items=[], has_more=False, next_offset=None)

    post_ids = [entry.get("_id") for entry in page_groups if entry.get("_id")]
    posts = await db.posts.find(
        {"id": {"$in": post_ids}},
        {
            "_id": 0,
            "id": 1,
            "track_title": 1,
            "artist_name": 1,
            "artwork_url": 1,
            "platform": 1,
            "song_url": 1,
            "author_id": 1,
        },
    ).to_list(len(post_ids))
    post_map = {post["id"]: post for post in posts}

    author_ids = sorted({post["author_id"] for post in posts})
    authors = await db.users.find(
        {"id": {"$in": author_ids}},
        {"_id": 0, "id": 1, "username": 1, "avatar_url": 1},
    ).to_list(len(author_ids) or 1)
    author_map = {author["id"]: author for author in authors}

    items: List[TrendingTrackResponse] = []
    for entry in page_groups:
        post_id = entry.get("_id")
        bump_count = int(entry.get("bump_count", 0))
        post = post_map.get(post_id)
        if not post:
            continue

        author = author_map.get(
            post["author_id"],
            {"id": post["author_id"], "username": "Unknown", "avatar_url": safe_avatar("Unknown")},
        )

        items.append(
            TrendingTrackResponse(
                post_id=post["id"],
                track_title=post.get("track_title", "Untitled Track"),
                artist_name=post.get("artist_name", "Unknown Artist"),
                artwork_url=post.get("artwork_url"),
                bump_count=bump_count,
                platform=post.get("platform", "spotify"),
                song_url=post.get("song_url", ""),
                author=AuthorSummary(**author),
            )
        )

    return PaginatedTrendingTracksResponse(
        items=items,
        has_more=has_more,
        next_offset=safe_offset + safe_limit if has_more else None,
    )


@api_router.post("/users/{user_id}/follow", response_model=FollowActionResponse)
async def follow_user(user_id: str, current_user: UserPublic = Depends(get_current_user)) -> FollowActionResponse:
    if user_id == current_user.id:
        raise HTTPException(status_code=400, detail="You cannot follow yourself")

    target = await db.users.find_one({"id": user_id}, {"_id": 0, "id": 1})
    if not target:
        raise HTTPException(status_code=404, detail="User not found")

    relationship = {
        "id": str(uuid.uuid4()),
        "follower_id": current_user.id,
        "following_id": user_id,
        "created_at": now_iso(),
    }
    try:
        await db.follows.insert_one(relationship.copy())
    except DuplicateKeyError:
        return FollowActionResponse(following_user_id=user_id, status="already_following")
    return FollowActionResponse(following_user_id=user_id, status="followed")


@api_router.delete("/users/{user_id}/follow", response_model=FollowActionResponse)
async def unfollow_user(user_id: str, current_user: UserPublic = Depends(get_current_user)) -> FollowActionResponse:
    await db.follows.delete_one({"follower_id": current_user.id, "following_id": user_id})
    return FollowActionResponse(following_user_id=user_id, status="unfollowed")


@api_router.post("/posts/{post_id}/bump", response_model=BumpResponse)
async def bump_post(post_id: str, current_user: UserPublic = Depends(get_current_user)) -> BumpResponse:
    post = await db.posts.find_one({"id": post_id}, {"_id": 0, "id": 1})
    if not post:
        raise HTTPException(status_code=404, detail="Post not found")

    existing_bump = await db.bumps.find_one(
        {"post_id": post_id, "user_id": current_user.id},
        {"_id": 0, "id": 1},
    )

    if existing_bump:
        await db.bumps.delete_one({"post_id": post_id, "user_id": current_user.id})
        has_bumped = False
        message = "Track unbumped"
    else:
        bump_doc = {
            "id": str(uuid.uuid4()),
            "post_id": post_id,
            "user_id": current_user.id,
            "created_at": now_iso(),
        }
        await db.bumps.insert_one(bump_doc.copy())
        has_bumped = True
        message = "Track bumped"

    bump_count = await db.bumps.count_documents({"post_id": post_id})
    return BumpResponse(post_id=post_id, bump_count=bump_count, has_bumped=has_bumped, message=message)


@api_router.get("/profile/{user_id}", response_model=ProfileResponse)
async def get_profile(
    user_id: str,
    include_posts: bool = True,
    current_user: UserPublic = Depends(get_current_user),
) -> ProfileResponse:
    target_user_id = current_user.id if user_id == "me" else user_id

    user_doc = await db.users.find_one(
        {"id": target_user_id},
        {"_id": 0, "password_hash": 0, "username_key": 0},
    )
    if not user_doc:
        raise HTTPException(status_code=404, detail="User not found")

    posts: List[PostResponse] = []
    if include_posts:
        raw_posts = await db.posts.find(
            {"author_id": target_user_id},
            {"_id": 0},
        ).sort("created_at", DESCENDING).to_list(200)
        posts = await build_post_responses(raw_posts, current_user.id)

    stats = await get_user_stats(target_user_id)

    is_following = False
    if target_user_id != current_user.id:
        existing_follow = await db.follows.find_one(
            {"follower_id": current_user.id, "following_id": target_user_id},
            {"_id": 0, "id": 1},
        )
        is_following = bool(existing_follow)

    return ProfileResponse(
        user=UserPublic(**user_doc),
        stats=stats,
        is_following=is_following,
        posts=posts,
    )


@api_router.get("/profile/{user_id}/posts/paginated", response_model=PaginatedPostsResponse)
async def get_profile_posts_paginated(
    user_id: str,
    limit: int = 20,
    offset: int = 0,
    current_user: UserPublic = Depends(get_current_user),
) -> PaginatedPostsResponse:
    target_user_id = current_user.id if user_id == "me" else user_id
    exists = await db.users.find_one({"id": target_user_id}, {"_id": 0, "id": 1})
    if not exists:
        raise HTTPException(status_code=404, detail="User not found")

    safe_limit = sanitize_page_size(limit, default=20, max_limit=50)
    safe_offset = sanitize_offset(offset)

    raw_posts = await db.posts.find(
        {"author_id": target_user_id},
        {"_id": 0},
    ).sort("created_at", DESCENDING).skip(safe_offset).limit(safe_limit + 1).to_list(safe_limit + 1)

    has_more = len(raw_posts) > safe_limit
    page_posts = raw_posts[:safe_limit]
    items = await build_post_responses(page_posts, current_user.id)

    return PaginatedPostsResponse(
        items=items,
        has_more=has_more,
        next_offset=safe_offset + safe_limit if has_more else None,
    )


app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ["CORS_ORIGINS"].split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)


logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger(__name__)