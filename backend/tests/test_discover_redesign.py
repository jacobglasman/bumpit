import os
import uuid

import pytest
import requests
from dotenv import load_dotenv

# Module coverage: discover trending tracks ordering + discover users follow/unfollow regression
load_dotenv("/app/frontend/.env")
BASE_URL = os.environ.get("REACT_APP_BACKEND_URL")
assert BASE_URL, "REACT_APP_BACKEND_URL must be set in frontend/.env"
API_BASE = BASE_URL.rstrip("/") + "/api"

TEST_USER_EMAIL = os.environ.get("TEST_USER_EMAIL", "clubtester@example.com")
TEST_PASSWORD = os.environ.get("TEST_USER_PASSWORD")


@pytest.fixture(scope="session")
def api_client():
    session = requests.Session()
    session.headers.update({"Content-Type": "application/json"})
    return session


@pytest.fixture(scope="session")
def primary_auth(api_client):
    if not TEST_PASSWORD:
        pytest.skip("TEST_USER_PASSWORD is not set")

    response = api_client.post(
        f"{API_BASE}/auth/login",
        json={"email": TEST_USER_EMAIL, "password": TEST_PASSWORD},
        timeout=20,
    )
    if response.status_code != 200:
        pytest.skip(f"Primary auth failed: {response.status_code} {response.text}")
    data = response.json()
    return {"token": data["token"], "user": data["user"]}


def _auth_headers(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def _register_user(api_client, suffix: str) -> dict:
    payload = {
        "username": f"TEST_disc_{suffix}",
        "email": f"test_disc_{suffix}@example.com",
        "password": TEST_PASSWORD,
    }
    register = api_client.post(f"{API_BASE}/auth/register", json=payload, timeout=25)
    assert register.status_code == 200, f"register failed: {register.status_code} {register.text}"
    data = register.json()
    return {"id": data["user"]["id"], "token": data["token"], "username": data["user"]["username"]}


class TestDiscoverRedesignBackend:
    def test_trending_tracks_requires_auth(self, api_client):
        response = api_client.get(f"{API_BASE}/discover/trending-tracks", params={"limit": 5}, timeout=20)
        assert response.status_code in [401, 403]

    def test_trending_tracks_sorted_and_schema(self, api_client, primary_auth):
        response = api_client.get(
            f"{API_BASE}/discover/trending-tracks",
            params={"limit": 9},
            headers=_auth_headers(primary_auth["token"]),
            timeout=20,
        )
        assert response.status_code == 200
        rows = response.json()
        assert isinstance(rows, list)

        for item in rows:
            assert isinstance(item["post_id"], str)
            assert isinstance(item["track_title"], str)
            assert isinstance(item["artist_name"], str)
            assert isinstance(item["bump_count"], int)
            assert item["bump_count"] >= 1
            assert isinstance(item["song_url"], str)
            assert isinstance(item["author"], dict)
            assert isinstance(item["author"]["id"], str)
            assert isinstance(item["author"]["username"], str)

        if len(rows) > 1:
            counts = [entry["bump_count"] for entry in rows]
            assert counts == sorted(counts, reverse=True)

    def test_trending_tracks_reflect_high_bump_post(self, api_client):
        owner = _register_user(api_client, f"owner_{uuid.uuid4().hex[:8]}")

        post_response = api_client.post(
            f"{API_BASE}/posts/from-picker",
            headers=_auth_headers(owner["token"]),
            json={
                "platform": "spotify",
                "track_id": f"TESTTRACK{uuid.uuid4().hex[:8]}",
                "song_url": "https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT",
                "track_title": "TEST Trending Track",
                "artist_name": "TEST Artist",
                "album_name": "TEST Album",
                "artwork_url": "https://images.pexels.com/photos/1649771/pexels-photo-1649771.jpeg",
                "preview_url": None,
                "embed_url": "https://open.spotify.com/embed/track/4cOdK2wGLETKBW3PvgPWqT",
                "caption": "TEST seed for trending endpoint",
            },
            timeout=25,
        )
        assert post_response.status_code == 200
        post_data = post_response.json()
        post_id = post_data["id"]

        bumpers = [_register_user(api_client, f"bumper_{i}_{uuid.uuid4().hex[:6]}") for i in range(8)]
        for bumper in bumpers:
            bump = api_client.post(
                f"{API_BASE}/posts/{post_id}/bump",
                headers=_auth_headers(bumper["token"]),
                timeout=20,
            )
            assert bump.status_code == 200

        trending_response = api_client.get(
            f"{API_BASE}/discover/trending-tracks",
            params={"limit": 30},
            headers=_auth_headers(owner["token"]),
            timeout=20,
        )
        assert trending_response.status_code == 200
        trending_rows = trending_response.json()

        matching = [row for row in trending_rows if row["post_id"] == post_id]
        assert len(matching) == 1, f"seeded post not found in trending list of size {len(trending_rows)}"
        assert matching[0]["bump_count"] >= 8

    def test_discover_people_follow_unfollow_flow(self, api_client, primary_auth):
        target = _register_user(api_client, f"target_{uuid.uuid4().hex[:8]}")
        token = primary_auth["token"]

        discover_before = api_client.get(
            f"{API_BASE}/users/discover",
            params={"q": target["username"]},
            headers=_auth_headers(token),
            timeout=20,
        )
        assert discover_before.status_code == 200
        before_rows = discover_before.json()
        assert any(user["id"] == target["id"] for user in before_rows)

        follow = api_client.post(
            f"{API_BASE}/users/{target['id']}/follow",
            headers=_auth_headers(token),
            timeout=20,
        )
        assert follow.status_code == 200
        follow_data = follow.json()
        assert follow_data["following_user_id"] == target["id"]
        assert follow_data["status"] in ["followed", "already_following"]

        discover_after_follow = api_client.get(
            f"{API_BASE}/users/discover",
            params={"q": target["username"]},
            headers=_auth_headers(token),
            timeout=20,
        )
        assert discover_after_follow.status_code == 200
        after_follow_rows = discover_after_follow.json()
        after_follow_user = next((user for user in after_follow_rows if user["id"] == target["id"]), None)
        assert after_follow_user
        assert after_follow_user["is_following"]

        unfollow = api_client.delete(
            f"{API_BASE}/users/{target['id']}/follow",
            headers=_auth_headers(token),
            timeout=20,
        )
        assert unfollow.status_code == 200
        unfollow_data = unfollow.json()
        assert unfollow_data["status"] == "unfollowed"

        discover_after_unfollow = api_client.get(
            f"{API_BASE}/users/discover",
            params={"q": target["username"]},
            headers=_auth_headers(token),
            timeout=20,
        )
        assert discover_after_unfollow.status_code == 200
        after_unfollow_rows = discover_after_unfollow.json()
        after_unfollow_user = next((user for user in after_unfollow_rows if user["id"] == target["id"]), None)
        assert after_unfollow_user
        assert not after_unfollow_user["is_following"]