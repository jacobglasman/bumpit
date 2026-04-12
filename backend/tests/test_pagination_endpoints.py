"""
Test module for P2 infinite scroll pagination endpoints:
- GET /api/feed/paginated
- GET /api/profile/{user_id}?include_posts=false
- GET /api/profile/{user_id}/posts/paginated
- GET /api/users/discover/paginated
- GET /api/discover/trending-tracks/paginated with window filters (24h, 7d, all)
"""
import os
import uuid

import pytest
import requests
from dotenv import load_dotenv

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
    """Login with existing test user"""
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
        "username": f"TEST_pag_{suffix}",
        "email": f"test_pag_{suffix}@example.com",
        "password": TEST_PASSWORD,
    }
    register = api_client.post(f"{API_BASE}/auth/register", json=payload, timeout=25)
    assert register.status_code == 200, f"register failed: {register.status_code} {register.text}"
    data = register.json()
    return {"id": data["user"]["id"], "token": data["token"], "username": data["user"]["username"]}


class TestFeedPaginated:
    """Tests for GET /api/feed/paginated endpoint"""

    def test_feed_paginated_requires_auth(self, api_client):
        """Feed paginated endpoint should require authentication"""
        response = api_client.get(f"{API_BASE}/feed/paginated", timeout=20)
        assert response.status_code in [401, 403]

    def test_feed_paginated_returns_correct_structure(self, api_client, primary_auth):
        """Feed paginated should return items, has_more, next_offset"""
        response = api_client.get(
            f"{API_BASE}/feed/paginated",
            params={"limit": 5, "offset": 0},
            headers=_auth_headers(primary_auth["token"]),
            timeout=20,
        )
        assert response.status_code == 200
        data = response.json()
        
        # Verify response structure
        assert "items" in data
        assert "has_more" in data
        assert "next_offset" in data
        assert isinstance(data["items"], list)
        assert isinstance(data["has_more"], bool)
        
        # next_offset should be int or None
        if data["has_more"]:
            assert isinstance(data["next_offset"], int)
        else:
            assert data["next_offset"] in (None,)

    def test_feed_paginated_offset_progression(self, api_client, primary_auth):
        """Feed paginated should support offset progression"""
        # First page
        response1 = api_client.get(
            f"{API_BASE}/feed/paginated",
            params={"limit": 2, "offset": 0},
            headers=_auth_headers(primary_auth["token"]),
            timeout=20,
        )
        assert response1.status_code == 200
        data1 = response1.json()
        
        if data1["has_more"] and data1["next_offset"]:
            # Second page
            response2 = api_client.get(
                f"{API_BASE}/feed/paginated",
                params={"limit": 2, "offset": data1["next_offset"]},
                headers=_auth_headers(primary_auth["token"]),
                timeout=20,
            )
            assert response2.status_code == 200
            data2 = response2.json()
            assert isinstance(data2["items"], list)
            
            # Items should be different (no overlap)
            ids1 = {item["id"] for item in data1["items"]}
            ids2 = {item["id"] for item in data2["items"]}
            assert ids1.isdisjoint(ids2), "Paginated pages should not overlap"

    def test_feed_paginated_post_item_schema(self, api_client, primary_auth):
        """Feed paginated items should have correct post schema"""
        response = api_client.get(
            f"{API_BASE}/feed/paginated",
            params={"limit": 5, "offset": 0},
            headers=_auth_headers(primary_auth["token"]),
            timeout=20,
        )
        assert response.status_code == 200
        data = response.json()
        
        for item in data["items"]:
            assert "id" in item
            assert "author_id" in item
            assert "author" in item
            assert "song_url" in item
            assert "track_title" in item
            assert "artist_name" in item
            assert "bump_count" in item
            assert "has_bumped" in item
            assert isinstance(item["author"], dict)
            assert "id" in item["author"]
            assert "username" in item["author"]


class TestProfileWithIncludePosts:
    """Tests for GET /api/profile/{user_id}?include_posts=false"""

    def test_profile_include_posts_false_returns_summary(self, api_client, primary_auth):
        """Profile with include_posts=false should return profile without posts array"""
        user_id = primary_auth["user"]["id"]
        response = api_client.get(
            f"{API_BASE}/profile/{user_id}",
            params={"include_posts": "false"},
            headers=_auth_headers(primary_auth["token"]),
            timeout=20,
        )
        assert response.status_code == 200
        data = response.json()
        
        # Should have user and stats
        assert "user" in data
        assert "stats" in data
        assert "is_following" in data
        
        # Posts should be empty list when include_posts=false
        assert "posts" in data
        assert isinstance(data["posts"], list)
        assert len(data["posts"]) == 0

    def test_profile_include_posts_true_returns_posts(self, api_client, primary_auth):
        """Profile with include_posts=true (default) should return posts"""
        user_id = primary_auth["user"]["id"]
        response = api_client.get(
            f"{API_BASE}/profile/{user_id}",
            params={"include_posts": "true"},
            headers=_auth_headers(primary_auth["token"]),
            timeout=20,
        )
        assert response.status_code == 200
        data = response.json()
        
        assert "user" in data
        assert "stats" in data
        assert "posts" in data
        assert isinstance(data["posts"], list)

    def test_profile_me_alias_works(self, api_client, primary_auth):
        """Profile endpoint should support 'me' alias"""
        response = api_client.get(
            f"{API_BASE}/profile/me",
            params={"include_posts": "false"},
            headers=_auth_headers(primary_auth["token"]),
            timeout=20,
        )
        assert response.status_code == 200
        data = response.json()
        assert data["user"]["id"] == primary_auth["user"]["id"]


class TestProfilePostsPaginated:
    """Tests for GET /api/profile/{user_id}/posts/paginated"""

    def test_profile_posts_paginated_requires_auth(self, api_client, primary_auth):
        """Profile posts paginated should require auth"""
        user_id = primary_auth["user"]["id"]
        response = api_client.get(f"{API_BASE}/profile/{user_id}/posts/paginated", timeout=20)
        assert response.status_code in [401, 403]

    def test_profile_posts_paginated_returns_correct_structure(self, api_client, primary_auth):
        """Profile posts paginated should return items, has_more, next_offset"""
        user_id = primary_auth["user"]["id"]
        response = api_client.get(
            f"{API_BASE}/profile/{user_id}/posts/paginated",
            params={"limit": 5, "offset": 0},
            headers=_auth_headers(primary_auth["token"]),
            timeout=20,
        )
        assert response.status_code == 200
        data = response.json()
        
        assert "items" in data
        assert "has_more" in data
        assert "next_offset" in data
        assert isinstance(data["items"], list)
        assert isinstance(data["has_more"], bool)

    def test_profile_posts_paginated_me_alias(self, api_client, primary_auth):
        """Profile posts paginated should support 'me' alias"""
        response = api_client.get(
            f"{API_BASE}/profile/me/posts/paginated",
            params={"limit": 5, "offset": 0},
            headers=_auth_headers(primary_auth["token"]),
            timeout=20,
        )
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data["items"], list)

    def test_profile_posts_paginated_404_for_invalid_user(self, api_client, primary_auth):
        """Profile posts paginated should return 404 for non-existent user"""
        response = api_client.get(
            f"{API_BASE}/profile/nonexistent-user-id-12345/posts/paginated",
            params={"limit": 5, "offset": 0},
            headers=_auth_headers(primary_auth["token"]),
            timeout=20,
        )
        assert response.status_code == 404


class TestUsersDiscoverPaginated:
    """Tests for GET /api/users/discover/paginated"""

    def test_discover_users_paginated_requires_auth(self, api_client):
        """Discover users paginated should require auth"""
        response = api_client.get(f"{API_BASE}/users/discover/paginated", timeout=20)
        assert response.status_code in [401, 403]

    def test_discover_users_paginated_returns_correct_structure(self, api_client, primary_auth):
        """Discover users paginated should return items, has_more, next_offset"""
        response = api_client.get(
            f"{API_BASE}/users/discover/paginated",
            params={"limit": 5, "offset": 0},
            headers=_auth_headers(primary_auth["token"]),
            timeout=20,
        )
        assert response.status_code == 200
        data = response.json()
        
        assert "items" in data
        assert "has_more" in data
        assert "next_offset" in data
        assert isinstance(data["items"], list)
        assert isinstance(data["has_more"], bool)

    def test_discover_users_paginated_with_query(self, api_client, primary_auth):
        """Discover users paginated should support q parameter"""
        response = api_client.get(
            f"{API_BASE}/users/discover/paginated",
            params={"q": "TEST", "limit": 10, "offset": 0},
            headers=_auth_headers(primary_auth["token"]),
            timeout=20,
        )
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data["items"], list)

    def test_discover_users_paginated_offset_progression(self, api_client, primary_auth):
        """Discover users paginated should support offset progression"""
        # First page
        response1 = api_client.get(
            f"{API_BASE}/users/discover/paginated",
            params={"limit": 2, "offset": 0},
            headers=_auth_headers(primary_auth["token"]),
            timeout=20,
        )
        assert response1.status_code == 200
        data1 = response1.json()
        
        if data1["has_more"] and data1["next_offset"]:
            # Second page
            response2 = api_client.get(
                f"{API_BASE}/users/discover/paginated",
                params={"limit": 2, "offset": data1["next_offset"]},
                headers=_auth_headers(primary_auth["token"]),
                timeout=20,
            )
            assert response2.status_code == 200
            data2 = response2.json()
            
            # Items should be different
            ids1 = {item["id"] for item in data1["items"]}
            ids2 = {item["id"] for item in data2["items"]}
            assert ids1.isdisjoint(ids2), "Paginated pages should not overlap"

    def test_discover_users_item_schema(self, api_client, primary_auth):
        """Discover users items should have correct schema"""
        response = api_client.get(
            f"{API_BASE}/users/discover/paginated",
            params={"limit": 5, "offset": 0},
            headers=_auth_headers(primary_auth["token"]),
            timeout=20,
        )
        assert response.status_code == 200
        data = response.json()
        
        for item in data["items"]:
            assert "id" in item
            assert "username" in item
            assert "bio" in item
            assert "follower_count" in item
            assert "is_following" in item


class TestTrendingTracksPaginated:
    """Tests for GET /api/discover/trending-tracks/paginated with window filters"""

    def test_trending_paginated_requires_auth(self, api_client):
        """Trending tracks paginated should require auth"""
        response = api_client.get(f"{API_BASE}/discover/trending-tracks/paginated", timeout=20)
        assert response.status_code in [401, 403]

    def test_trending_paginated_returns_correct_structure(self, api_client, primary_auth):
        """Trending tracks paginated should return items, has_more, next_offset"""
        response = api_client.get(
            f"{API_BASE}/discover/trending-tracks/paginated",
            params={"limit": 5, "offset": 0, "window": "all"},
            headers=_auth_headers(primary_auth["token"]),
            timeout=20,
        )
        assert response.status_code == 200
        data = response.json()
        
        assert "items" in data
        assert "has_more" in data
        assert "next_offset" in data
        assert isinstance(data["items"], list)
        assert isinstance(data["has_more"], bool)

    def test_trending_paginated_window_24h(self, api_client, primary_auth):
        """Trending tracks paginated should support window=24h"""
        response = api_client.get(
            f"{API_BASE}/discover/trending-tracks/paginated",
            params={"limit": 10, "offset": 0, "window": "24h"},
            headers=_auth_headers(primary_auth["token"]),
            timeout=20,
        )
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data["items"], list)

    def test_trending_paginated_window_7d(self, api_client, primary_auth):
        """Trending tracks paginated should support window=7d"""
        response = api_client.get(
            f"{API_BASE}/discover/trending-tracks/paginated",
            params={"limit": 10, "offset": 0, "window": "7d"},
            headers=_auth_headers(primary_auth["token"]),
            timeout=20,
        )
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data["items"], list)

    def test_trending_paginated_window_all(self, api_client, primary_auth):
        """Trending tracks paginated should support window=all"""
        response = api_client.get(
            f"{API_BASE}/discover/trending-tracks/paginated",
            params={"limit": 10, "offset": 0, "window": "all"},
            headers=_auth_headers(primary_auth["token"]),
            timeout=20,
        )
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data["items"], list)

    def test_trending_paginated_invalid_window_returns_400(self, api_client, primary_auth):
        """Trending tracks paginated should return 400 for invalid window"""
        response = api_client.get(
            f"{API_BASE}/discover/trending-tracks/paginated",
            params={"limit": 10, "offset": 0, "window": "invalid_window"},
            headers=_auth_headers(primary_auth["token"]),
            timeout=20,
        )
        assert response.status_code == 400

    def test_trending_paginated_sorted_by_bump_count_desc(self, api_client, primary_auth):
        """Trending tracks should be sorted by bump_count descending"""
        response = api_client.get(
            f"{API_BASE}/discover/trending-tracks/paginated",
            params={"limit": 20, "offset": 0, "window": "all"},
            headers=_auth_headers(primary_auth["token"]),
            timeout=20,
        )
        assert response.status_code == 200
        data = response.json()
        
        if len(data["items"]) > 1:
            bump_counts = [item["bump_count"] for item in data["items"]]
            assert bump_counts == sorted(bump_counts, reverse=True), "Items should be sorted by bump_count desc"

    def test_trending_paginated_item_schema(self, api_client, primary_auth):
        """Trending tracks items should have correct schema"""
        response = api_client.get(
            f"{API_BASE}/discover/trending-tracks/paginated",
            params={"limit": 5, "offset": 0, "window": "all"},
            headers=_auth_headers(primary_auth["token"]),
            timeout=20,
        )
        assert response.status_code == 200
        data = response.json()
        
        for item in data["items"]:
            assert "post_id" in item
            assert "track_title" in item
            assert "artist_name" in item
            assert "bump_count" in item
            assert "platform" in item
            assert "song_url" in item
            assert "author" in item
            assert isinstance(item["author"], dict)
            assert "id" in item["author"]
            assert "username" in item["author"]

    def test_trending_paginated_offset_progression(self, api_client, primary_auth):
        """Trending tracks paginated should support offset progression"""
        # First page
        response1 = api_client.get(
            f"{API_BASE}/discover/trending-tracks/paginated",
            params={"limit": 2, "offset": 0, "window": "all"},
            headers=_auth_headers(primary_auth["token"]),
            timeout=20,
        )
        assert response1.status_code == 200
        data1 = response1.json()
        
        if data1["has_more"] and data1["next_offset"]:
            # Second page
            response2 = api_client.get(
                f"{API_BASE}/discover/trending-tracks/paginated",
                params={"limit": 2, "offset": data1["next_offset"], "window": "all"},
                headers=_auth_headers(primary_auth["token"]),
                timeout=20,
            )
            assert response2.status_code == 200
            data2 = response2.json()
            
            # Items should be different
            ids1 = {item["post_id"] for item in data1["items"]}
            ids2 = {item["post_id"] for item in data2["items"]}
            assert ids1.isdisjoint(ids2), "Paginated pages should not overlap"


class TestNonPaginatedEndpointWindowSupport:
    """Tests for window parameter on non-paginated trending endpoint"""

    def test_trending_tracks_window_24h(self, api_client, primary_auth):
        """Non-paginated trending tracks should support window=24h"""
        response = api_client.get(
            f"{API_BASE}/discover/trending-tracks",
            params={"limit": 10, "window": "24h"},
            headers=_auth_headers(primary_auth["token"]),
            timeout=20,
        )
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data, list)

    def test_trending_tracks_window_7d(self, api_client, primary_auth):
        """Non-paginated trending tracks should support window=7d"""
        response = api_client.get(
            f"{API_BASE}/discover/trending-tracks",
            params={"limit": 10, "window": "7d"},
            headers=_auth_headers(primary_auth["token"]),
            timeout=20,
        )
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data, list)

    def test_trending_tracks_window_all(self, api_client, primary_auth):
        """Non-paginated trending tracks should support window=all"""
        response = api_client.get(
            f"{API_BASE}/discover/trending-tracks",
            params={"limit": 10, "window": "all"},
            headers=_auth_headers(primary_auth["token"]),
            timeout=20,
        )
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data, list)
