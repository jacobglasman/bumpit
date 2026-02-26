import os
import uuid

import pytest
import requests
from dotenv import load_dotenv

# Apple integration endpoints + picker-post creation flow (credentials intentionally missing)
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
        "username": f"TEST_picker_{suffix}",
        "email": f"test_picker_{suffix}@example.com",
        "password": "testpass123",
    }
    response = api_client.post(f"{API_BASE}/auth/register", json=payload, timeout=20)
    assert response.status_code == 200, f"register failed: {response.status_code} {response.text}"
    data = response.json()
    return {"id": data["user"]["id"], "token": data["token"]}


class TestPickerAndAppleIntegration:
    def test_apple_config_endpoint_when_unconfigured(self, api_client, auth_user):
        response = api_client.get(
            f"{API_BASE}/integrations/apple/config",
            headers={"Authorization": f"Bearer {auth_user['token']}"},
            timeout=20,
        )
        assert response.status_code == 200
        data = response.json()
        assert data["configured"] is False
        assert "storefront" in data

    def test_apple_developer_token_returns_400_when_unconfigured(self, api_client, auth_user):
        response = api_client.get(
            f"{API_BASE}/integrations/apple/developer-token",
            headers={"Authorization": f"Bearer {auth_user['token']}"},
            timeout=20,
        )
        assert response.status_code == 400
        data = response.json()
        assert "detail" in data
        assert "not configured" in data["detail"].lower()

    def test_apple_search_returns_400_when_unconfigured(self, api_client, auth_user):
        response = api_client.get(
            f"{API_BASE}/integrations/apple/search",
            params={"q": "daft punk", "limit": 5},
            headers={"Authorization": f"Bearer {auth_user['token']}"},
            timeout=20,
        )
        assert response.status_code == 400
        data = response.json()
        assert "detail" in data
        assert "not configured" in data["detail"].lower()

    def test_post_from_picker_create_and_feed_persistence(self, api_client, auth_user):
        picker_payload = {
            "platform": "apple_music",
            "track_id": "310730204",
            "song_url": "https://music.apple.com/us/song/around-the-world/310730204",
            "track_title": "TEST_Around the World",
            "artist_name": "TEST_Daft Punk",
            "album_name": "TEST_Homework",
            "artwork_url": "https://example.com/art.jpg",
            "preview_url": "https://example.com/preview.m4a",
            "embed_url": "",
            "caption": "TEST_picker_post_caption",
        }
        create_response = api_client.post(
            f"{API_BASE}/posts/from-picker",
            json=picker_payload,
            headers={"Authorization": f"Bearer {auth_user['token']}"},
            timeout=20,
        )
        assert create_response.status_code == 200
        created = create_response.json()
        assert created["platform"] == "apple_music"
        assert created["track_id"] == picker_payload["track_id"]
        assert created["track_title"] == picker_payload["track_title"]
        assert created["artist_name"] == picker_payload["artist_name"]
        assert created["caption"] == picker_payload["caption"]
        assert created["embed_url"].startswith("https://embed.music.apple.com")

        feed_response = api_client.get(
            f"{API_BASE}/feed",
            headers={"Authorization": f"Bearer {auth_user['token']}"},
            timeout=20,
        )
        assert feed_response.status_code == 200
        feed = feed_response.json()
        feed_post = next((item for item in feed if item["id"] == created["id"]), None)
        assert feed_post is not None
        assert feed_post["track_title"] == picker_payload["track_title"]

    def test_post_from_picker_rejects_unsupported_platform(self, api_client, auth_user):
        bad_payload = {
            "platform": "youtube",
            "track_id": "abc123",
            "song_url": "https://example.com/song",
            "track_title": "Bad Source",
            "artist_name": "Unknown",
            "caption": "should fail",
        }
        response = api_client.post(
            f"{API_BASE}/posts/from-picker",
            json=bad_payload,
            headers={"Authorization": f"Bearer {auth_user['token']}"},
            timeout=20,
        )
        assert response.status_code == 400
        data = response.json()
        assert data["detail"] == "Unsupported music platform"
