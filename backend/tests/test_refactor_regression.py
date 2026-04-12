import os
import uuid

import pytest
import requests
from dotenv import load_dotenv

# Refactor regression: auth/session, feed/discover/profile loading, and Spotify endpoint contracts
load_dotenv("/app/frontend/.env")
BASE_URL = os.environ.get("REACT_APP_BACKEND_URL")
assert BASE_URL, "REACT_APP_BACKEND_URL must be set"
API_BASE = BASE_URL.rstrip("/") + "/api"

TEST_PASSWORD = os.environ.get("TEST_USER_PASSWORD", "testpass123")


@pytest.fixture(scope="session")
def api_client():
    session = requests.Session()
    session.headers.update({"Content-Type": "application/json"})
    return session


@pytest.fixture(scope="session")
def primary_user(api_client):
    suffix = uuid.uuid4().hex[:8]
    payload = {
        "username": f"TEST_refactor_{suffix}",
        "email": f"test_refactor_{suffix}@example.com",
        "password": TEST_PASSWORD,
    }
    response = api_client.post(f"{API_BASE}/auth/register", json=payload, timeout=20)
    assert response.status_code == 200, f"register failed: {response.status_code} {response.text}"
    data = response.json()
    return {"id": data["user"]["id"], "token": data["token"], "email": payload["email"]}


@pytest.fixture(scope="session")
def secondary_user(api_client):
    suffix = uuid.uuid4().hex[:8]
    payload = {
        "username": f"TEST_refactor_friend_{suffix}",
        "email": f"test_refactor_friend_{suffix}@example.com",
        "password": TEST_PASSWORD,
    }
    response = api_client.post(f"{API_BASE}/auth/register", json=payload, timeout=20)
    assert response.status_code == 200, f"register failed: {response.status_code} {response.text}"
    data = response.json()
    return {"id": data["user"]["id"], "token": data["token"]}


class TestRefactorRegression:
    def test_auth_me_returns_user_and_stats(self, api_client, primary_user):
        response = api_client.get(
            f"{API_BASE}/auth/me",
            headers={"Authorization": f"Bearer {primary_user['token']}"},
            timeout=20,
        )
        assert response.status_code == 200
        body = response.json()
        assert body["user"]["id"] == primary_user["id"]
        assert body["user"]["email"] == primary_user["email"]
        assert set(body["stats"].keys()) == {"followers", "following", "posts"}

    def test_feed_loads_for_authenticated_user(self, api_client, primary_user):
        response = api_client.get(
            f"{API_BASE}/feed",
            headers={"Authorization": f"Bearer {primary_user['token']}"},
            timeout=20,
        )
        assert response.status_code == 200
        body = response.json()
        assert isinstance(body, list)

    def test_discover_loads_users(self, api_client, primary_user):
        response = api_client.get(
            f"{API_BASE}/users/discover",
            params={"q": "TEST_refactor_friend"},
            headers={"Authorization": f"Bearer {primary_user['token']}"},
            timeout=20,
        )
        assert response.status_code == 200
        body = response.json()
        assert isinstance(body, list)

    def test_profile_loads_for_self_user_id(self, api_client, primary_user):
        response = api_client.get(
            f"{API_BASE}/profile/{primary_user['id']}",
            headers={"Authorization": f"Bearer {primary_user['token']}"},
            timeout=20,
        )
        assert response.status_code == 200
        body = response.json()
        assert body["user"]["id"] == primary_user["id"]
        assert "posts" in body and isinstance(body["posts"], list)

    def test_follow_then_profile_is_following_true(self, api_client, primary_user, secondary_user):
        follow_response = api_client.post(
            f"{API_BASE}/users/{secondary_user['id']}/follow",
            headers={"Authorization": f"Bearer {primary_user['token']}"},
            timeout=20,
        )
        assert follow_response.status_code == 200

        profile_response = api_client.get(
            f"{API_BASE}/profile/{secondary_user['id']}",
            headers={"Authorization": f"Bearer {primary_user['token']}"},
            timeout=20,
        )
        assert profile_response.status_code == 200
        profile = profile_response.json()
        assert profile["is_following"]

    def test_spotify_search_missing_header_contract(self, api_client, primary_user):
        response = api_client.get(
            f"{API_BASE}/integrations/spotify/search",
            params={"q": "Radiohead", "limit": 5},
            headers={"Authorization": f"Bearer {primary_user['token']}"},
            timeout=20,
        )
        assert response.status_code == 400
        body = response.json()
        assert "missing" in body["detail"].lower()

    def test_spotify_now_playing_missing_header_contract(self, api_client, primary_user):
        response = api_client.get(
            f"{API_BASE}/integrations/spotify/now-playing",
            headers={"Authorization": f"Bearer {primary_user['token']}"},
            timeout=20,
        )
        assert response.status_code == 400
        body = response.json()
        assert "missing" in body["detail"].lower()
