import os
import uuid
from urllib.parse import parse_qs, urlparse

import pytest
import requests
from dotenv import load_dotenv

# Spotify integration endpoints + picker-post compatibility checks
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
        "username": f"TEST_spotify_{suffix}",
        "email": f"test_spotify_{suffix}@example.com",
        "password": "testpass123",
    }
    register_response = api_client.post(f"{API_BASE}/auth/register", json=payload, timeout=20)
    assert register_response.status_code == 200, (
        f"register failed: {register_response.status_code} {register_response.text}"
    )
    data = register_response.json()
    return {"id": data["user"]["id"], "token": data["token"]}


class TestSpotifyIntegration:
    def test_spotify_config_reports_enabled_and_redirect_uri(self, api_client, auth_user):
        response = api_client.get(
            f"{API_BASE}/integrations/spotify/config",
            headers={"Authorization": f"Bearer {auth_user['token']}"},
            timeout=20,
        )
        assert response.status_code == 200
        data = response.json()
        assert bool(data["configured"])
        assert data["client_id"]
        assert data["redirect_uri"] == "https://bumpitmusic.com/spotify-callback"

    def test_spotify_auth_url_uses_expected_state_redirect_and_scope(self, api_client, auth_user):
        expected_state = f"state-{uuid.uuid4().hex[:8]}"
        response = api_client.get(
            f"{API_BASE}/integrations/spotify/auth-url",
            params={"state": expected_state},
            headers={"Authorization": f"Bearer {auth_user['token']}"},
            timeout=20,
        )
        assert response.status_code == 200
        data = response.json()
        assert data["state"] == expected_state

        parsed = urlparse(data["auth_url"])
        query = parse_qs(parsed.query)

        assert parsed.netloc == "accounts.spotify.com"
        assert query.get("response_type", [""])[0] == "code"
        assert query.get("state", [""])[0] == expected_state
        assert query.get("redirect_uri", [""])[0] == "https://bumpitmusic.com/spotify-callback"
        assert query.get("scope", [""])[0] == "user-read-currently-playing"

    def test_spotify_token_exchange_rejects_fake_code_gracefully(self, api_client, auth_user):
        response = api_client.post(
            f"{API_BASE}/integrations/spotify/token",
            json={"code": f"fake_code_{uuid.uuid4().hex}"},
            headers={"Authorization": f"Bearer {auth_user['token']}"},
            timeout=20,
        )
        assert response.status_code in (400, 401)
        data = response.json()
        assert "detail" in data

    def test_spotify_refresh_rejects_fake_token_gracefully(self, api_client, auth_user):
        response = api_client.post(
            f"{API_BASE}/integrations/spotify/refresh",
            json={"refresh_token": f"fake_refresh_{uuid.uuid4().hex}"},
            headers={"Authorization": f"Bearer {auth_user['token']}"},
            timeout=20,
        )
        assert response.status_code in (400, 401)
        data = response.json()
        assert "detail" in data

    def test_spotify_search_requires_access_token_header(self, api_client, auth_user):
        response = api_client.get(
            f"{API_BASE}/integrations/spotify/search",
            params={"q": "Daft Punk", "limit": 5},
            headers={"Authorization": f"Bearer {auth_user['token']}"},
            timeout=20,
        )
        assert response.status_code == 400
        data = response.json()
        assert "missing" in data["detail"].lower()

    def test_spotify_search_handles_expired_or_invalid_access_token(self, api_client, auth_user):
        response = api_client.get(
            f"{API_BASE}/integrations/spotify/search",
            params={"q": "Daft Punk", "limit": 5},
            headers={
                "Authorization": f"Bearer {auth_user['token']}",
                "X-Spotify-Access-Token": "invalid_access_token",
            },
            timeout=20,
        )
        assert response.status_code == 401
        data = response.json()
        assert "expired" in data["detail"].lower()
