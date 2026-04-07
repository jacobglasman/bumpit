import os
import uuid
from urllib.parse import parse_qs, urlparse

import pytest
import requests
from dotenv import load_dotenv

# Spotify now-playing endpoint + OAuth scope contract checks
load_dotenv("/app/frontend/.env")
BASE_URL = os.environ.get("REACT_APP_BACKEND_URL")
assert BASE_URL, "REACT_APP_BACKEND_URL must be set"
API_BASE = BASE_URL.rstrip("/") + "/api"


@pytest.fixture(scope="session")
def api_client():
    session = requests.Session()
    session.headers.update({"Content-Type": "application/json"})
    return session


@pytest.fixture(scope="session")
def auth_user(api_client):
    suffix = uuid.uuid4().hex[:10]
    payload = {
        "username": f"TEST_nowplaying_{suffix}",
        "email": f"test_nowplaying_{suffix}@example.com",
        "password": "testpass123",
    }
    register_response = api_client.post(f"{API_BASE}/auth/register", json=payload, timeout=20)
    assert register_response.status_code == 200, (
        f"register failed: {register_response.status_code} {register_response.text}"
    )
    data = register_response.json()
    return {"id": data["user"]["id"], "token": data["token"]}


class TestSpotifyNowPlaying:
    def test_auth_url_includes_user_read_currently_playing_scope(self, api_client, auth_user):
        response = api_client.get(
            f"{API_BASE}/integrations/spotify/auth-url",
            params={"state": f"state-{uuid.uuid4().hex[:8]}"},
            headers={"Authorization": f"Bearer {auth_user['token']}"},
            timeout=20,
        )
        assert response.status_code == 200
        data = response.json()
        parsed = urlparse(data["auth_url"])
        scope = parse_qs(parsed.query).get("scope", [""])[0]
        assert "user-read-currently-playing" in scope.split(" ")

    def test_now_playing_missing_header_returns_400(self, api_client, auth_user):
        response = api_client.get(
            f"{API_BASE}/integrations/spotify/now-playing",
            headers={"Authorization": f"Bearer {auth_user['token']}"},
            timeout=20,
        )
        assert response.status_code == 400
        body = response.json()
        assert "missing" in body["detail"].lower()

    def test_now_playing_invalid_token_returns_expired_session_401(self, api_client, auth_user):
        response = api_client.get(
            f"{API_BASE}/integrations/spotify/now-playing",
            headers={
                "Authorization": f"Bearer {auth_user['token']}",
                "X-Spotify-Access-Token": "invalid_access_token",
            },
            timeout=20,
        )
        assert response.status_code == 401
        body = response.json()
        assert "expired" in body["detail"].lower()
