import os
import uuid

import pytest
import requests
from dotenv import load_dotenv

# Load public app URL from frontend env (required for preview testing)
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
def test_users(api_client):
    # Auth and cross-user interaction fixtures
    suffix = uuid.uuid4().hex[:8]
    user1 = {
        "username": f"TEST_alpha_{suffix}",
        "email": f"test_alpha_{suffix}@example.com",
        "password": "testpass123",
    }
    user2 = {
        "username": f"TEST_bravo_{suffix}",
        "email": f"test_bravo_{suffix}@example.com",
        "password": "testpass123",
    }

    r1 = api_client.post(f"{API_BASE}/auth/register", json=user1, timeout=20)
    r2 = api_client.post(f"{API_BASE}/auth/register", json=user2, timeout=20)

    assert r1.status_code == 200, f"register user1 failed: {r1.status_code} {r1.text}"
    assert r2.status_code == 200, f"register user2 failed: {r2.status_code} {r2.text}"

    data1 = r1.json()
    data2 = r2.json()

    return {
        "u1": {"raw": user1, "id": data1["user"]["id"], "token": data1["token"]},
        "u2": {"raw": user2, "id": data2["user"]["id"], "token": data2["token"]},
    }


class TestBumpItCoreApi:
    # Core auth, posting, feed, discover/follow, profile, and bump constraints

    def test_auth_login_and_me(self, api_client, test_users):
        login_response = api_client.post(
            f"{API_BASE}/auth/login",
            json={
                "email": test_users["u1"]["raw"]["email"],
                "password": test_users["u1"]["raw"]["password"],
            },
            timeout=20,
        )
        assert login_response.status_code == 200
        login_data = login_response.json()
        assert isinstance(login_data.get("token"), str) and len(login_data["token"]) > 10
        assert login_data["user"]["email"] == test_users["u1"]["raw"]["email"]

        me_response = api_client.get(
            f"{API_BASE}/auth/me",
            headers={"Authorization": f"Bearer {login_data['token']}"},
            timeout=20,
        )
        assert me_response.status_code == 200
        me_data = me_response.json()
        assert me_data["user"]["id"] == test_users["u1"]["id"]
        assert "stats" in me_data and isinstance(me_data["stats"]["followers"], int)

    def test_create_post_spotify_and_profile_persistence(self, api_client, test_users):
        payload = {
            "song_url": "https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT",
            "caption": "TEST_post_caption",
        }
        create_response = api_client.post(
            f"{API_BASE}/posts",
            json=payload,
            headers={"Authorization": f"Bearer {test_users['u1']['token']}"},
            timeout=25,
        )
        assert create_response.status_code == 200
        created = create_response.json()
        assert created["platform"] == "spotify"
        assert created["track_id"] == "4cOdK2wGLETKBW3PvgPWqT"
        assert created["caption"] == "TEST_post_caption"

        profile_response = api_client.get(
            f"{API_BASE}/profile/{test_users['u1']['id']}",
            headers={"Authorization": f"Bearer {test_users['u1']['token']}"},
            timeout=20,
        )
        assert profile_response.status_code == 200
        profile_data = profile_response.json()
        assert profile_data["user"]["id"] == test_users["u1"]["id"]
        assert any(post["id"] == created["id"] for post in profile_data["posts"])

    def test_discover_follow_unfollow(self, api_client, test_users):
        discover_response = api_client.get(
            f"{API_BASE}/users/discover",
            params={"q": test_users["u2"]["raw"]["username"]},
            headers={"Authorization": f"Bearer {test_users['u1']['token']}"},
            timeout=20,
        )
        assert discover_response.status_code == 200
        discover_data = discover_response.json()
        assert any(user["id"] == test_users["u2"]["id"] for user in discover_data)

        follow_response = api_client.post(
            f"{API_BASE}/users/{test_users['u2']['id']}/follow",
            headers={"Authorization": f"Bearer {test_users['u1']['token']}"},
            timeout=20,
        )
        assert follow_response.status_code == 200
        follow_data = follow_response.json()
        assert follow_data["following_user_id"] == test_users["u2"]["id"]
        assert follow_data["status"] in ["followed", "already_following"]

        unfollow_response = api_client.delete(
            f"{API_BASE}/users/{test_users['u2']['id']}/follow",
            headers={"Authorization": f"Bearer {test_users['u1']['token']}"},
            timeout=20,
        )
        assert unfollow_response.status_code == 200
        unfollow_data = unfollow_response.json()
        assert unfollow_data["status"] == "unfollowed"

    def test_feed_retrieval_after_follow(self, api_client, test_users):
        post_response = api_client.post(
            f"{API_BASE}/posts",
            json={
                "song_url": "https://open.spotify.com/track/3n3Ppam7vgaVa1iaRUc9Lp",
                "caption": "TEST_u2_feed_post",
            },
            headers={"Authorization": f"Bearer {test_users['u2']['token']}"},
            timeout=25,
        )
        assert post_response.status_code == 200
        post_data = post_response.json()
        assert post_data["author_id"] == test_users["u2"]["id"]

        follow_response = api_client.post(
            f"{API_BASE}/users/{test_users['u2']['id']}/follow",
            headers={"Authorization": f"Bearer {test_users['u1']['token']}"},
            timeout=20,
        )
        assert follow_response.status_code == 200

        feed_response = api_client.get(
            f"{API_BASE}/feed",
            headers={"Authorization": f"Bearer {test_users['u1']['token']}"},
            timeout=20,
        )
        assert feed_response.status_code == 200
        feed_data = feed_response.json()
        assert any(post["id"] == post_data["id"] for post in feed_data)

    def test_bump_one_per_user_enforced(self, api_client, test_users):
        post_response = api_client.post(
            f"{API_BASE}/posts",
            json={
                "song_url": "https://open.spotify.com/track/7ouMYWpwJ422jRcDASZB7P",
                "caption": "TEST_bump_post",
            },
            headers={"Authorization": f"Bearer {test_users['u2']['token']}"},
            timeout=25,
        )
        assert post_response.status_code == 200
        post_id = post_response.json()["id"]

        first_bump = api_client.post(
            f"{API_BASE}/posts/{post_id}/bump",
            headers={"Authorization": f"Bearer {test_users['u1']['token']}"},
            timeout=20,
        )
        assert first_bump.status_code == 200
        first_data = first_bump.json()
        assert first_data["post_id"] == post_id
        assert first_data["has_bumped"] is True
        assert first_data["bump_count"] >= 1

        second_bump = api_client.post(
            f"{API_BASE}/posts/{post_id}/bump",
            headers={"Authorization": f"Bearer {test_users['u1']['token']}"},
            timeout=20,
        )
        assert second_bump.status_code == 200
        second_data = second_bump.json()
        assert second_data["message"] == "Already bumped"
        assert second_data["bump_count"] == first_data["bump_count"]
