"""
Test Spotify Client Credentials Flow - OAuth UI Removed
Tests that:
1. GET /api/integrations/spotify/search works without X-Spotify-Access-Token header
2. Backend client-credentials token cache is used (search endpoint stable across repeated calls)
3. OAuth endpoints still exist as placeholders but search doesn't require user OAuth
4. Create single track and vibe flows still work with Spotify tracks
"""
import os
import pytest
import requests
import time

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "").rstrip("/")

# Test credentials from test_credentials.md
TEST_EMAIL = "vibeviewer@example.com"
TEST_PASSWORD = "secret123"


@pytest.fixture(scope="module")
def auth_token():
    """Get authentication token for test user"""
    response = requests.post(
        f"{BASE_URL}/api/auth/login",
        json={"email": TEST_EMAIL, "password": TEST_PASSWORD},
        timeout=10,
    )
    if response.status_code != 200:
        pytest.skip(f"Authentication failed: {response.status_code} - {response.text}")
    return response.json().get("token")


@pytest.fixture(scope="module")
def auth_headers(auth_token):
    """Headers with auth token"""
    return {"Authorization": f"Bearer {auth_token}", "Content-Type": "application/json"}


class TestSpotifyClientCredentialsSearch:
    """Tests for Spotify search using backend client credentials"""

    def test_spotify_config_returns_configured(self, auth_headers):
        """Spotify config should show configured=true when client_id and secret are set"""
        response = requests.get(
            f"{BASE_URL}/api/integrations/spotify/config",
            headers=auth_headers,
            timeout=10,
        )
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        assert data.get("configured") is True, "Spotify should be configured"
        assert data.get("client_id") is not None, "client_id should be returned"

    def test_spotify_search_without_user_token(self, auth_headers):
        """Search should work WITHOUT X-Spotify-Access-Token header (uses backend client credentials)"""
        # Note: We're NOT passing X-Spotify-Access-Token header
        response = requests.get(
            f"{BASE_URL}/api/integrations/spotify/search",
            params={"q": "Daft Punk", "limit": 3},
            headers=auth_headers,  # Only auth header, no Spotify token
            timeout=15,
        )
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        assert isinstance(data, list), "Response should be a list of tracks"
        assert len(data) > 0, "Should return at least one track"
        
        # Verify track structure
        track = data[0]
        assert track.get("platform") == "spotify", "Platform should be spotify"
        assert track.get("track_id"), "track_id should be present"
        assert track.get("track_title"), "track_title should be present"
        assert track.get("artist_name"), "artist_name should be present"
        assert track.get("song_url"), "song_url should be present"

    def test_spotify_search_empty_query_returns_empty(self, auth_headers):
        """Empty search query should return empty list"""
        response = requests.get(
            f"{BASE_URL}/api/integrations/spotify/search",
            params={"q": "", "limit": 10},
            headers=auth_headers,
            timeout=10,
        )
        assert response.status_code == 200
        data = response.json()
        assert data == [], "Empty query should return empty list"

    def test_spotify_search_token_cache_stability(self, auth_headers):
        """Multiple rapid searches should succeed (token cache working)"""
        search_queries = ["Taylor Swift", "Drake", "Beyonce"]
        
        for query in search_queries:
            response = requests.get(
                f"{BASE_URL}/api/integrations/spotify/search",
                params={"q": query, "limit": 2},
                headers=auth_headers,
                timeout=15,
            )
            assert response.status_code == 200, f"Search for '{query}' failed: {response.status_code}"
            data = response.json()
            assert len(data) > 0, f"Search for '{query}' should return results"
            print(f"Search '{query}': {len(data)} results")

    def test_spotify_search_repeated_calls_stable(self, auth_headers):
        """Same search repeated should be stable (cache working)"""
        query = "Kendrick Lamar"
        results = []
        
        for i in range(3):
            response = requests.get(
                f"{BASE_URL}/api/integrations/spotify/search",
                params={"q": query, "limit": 5},
                headers=auth_headers,
                timeout=15,
            )
            assert response.status_code == 200, f"Call {i+1} failed: {response.status_code}"
            results.append(response.json())
            time.sleep(0.2)  # Small delay between calls
        
        # All calls should return same number of results
        assert all(len(r) == len(results[0]) for r in results), "All calls should return same result count"
        print(f"3 repeated searches returned {len(results[0])} results each")


class TestSpotifyOAuthEndpointsPlaceholder:
    """OAuth endpoints should still exist as placeholders"""

    def test_spotify_auth_url_endpoint_exists(self, auth_headers):
        """OAuth auth-url endpoint should still exist"""
        response = requests.get(
            f"{BASE_URL}/api/integrations/spotify/auth-url",
            headers=auth_headers,
            timeout=10,
        )
        # Should return 200 with auth_url (endpoint exists as placeholder)
        assert response.status_code == 200, f"auth-url endpoint should exist: {response.status_code}"
        data = response.json()
        assert "auth_url" in data, "Should return auth_url"
        assert "state" in data, "Should return state"

    def test_spotify_token_endpoint_exists(self, auth_headers):
        """OAuth token endpoint should still exist (will fail with invalid code)"""
        response = requests.post(
            f"{BASE_URL}/api/integrations/spotify/token",
            json={"code": "invalid_test_code"},
            headers=auth_headers,
            timeout=10,
        )
        # Should return 400 or similar (endpoint exists but code is invalid)
        assert response.status_code in [400, 401, 403], f"token endpoint should exist and reject invalid code: {response.status_code}"

    def test_spotify_refresh_endpoint_exists(self, auth_headers):
        """OAuth refresh endpoint should still exist (will fail with invalid token)"""
        response = requests.post(
            f"{BASE_URL}/api/integrations/spotify/refresh",
            json={"refresh_token": "invalid_test_token"},
            headers=auth_headers,
            timeout=10,
        )
        # Should return 400 or similar (endpoint exists but token is invalid)
        assert response.status_code in [400, 401, 403], f"refresh endpoint should exist and reject invalid token: {response.status_code}"


class TestCreatePostsWithSpotifyTracks:
    """Test creating posts with Spotify tracks (search → create flow)"""

    def test_create_single_track_post_from_spotify_search(self, auth_headers):
        """Search Spotify → Create single track post"""
        # Step 1: Search for a track
        search_response = requests.get(
            f"{BASE_URL}/api/integrations/spotify/search",
            params={"q": "Blinding Lights", "limit": 1},
            headers=auth_headers,
            timeout=15,
        )
        assert search_response.status_code == 200
        tracks = search_response.json()
        assert len(tracks) > 0, "Should find at least one track"
        
        track = tracks[0]
        
        # Step 2: Create post from picker
        create_response = requests.post(
            f"{BASE_URL}/api/posts/from-picker",
            json={
                "platform": track["platform"],
                "track_id": track["track_id"],
                "song_url": track["song_url"],
                "track_title": track["track_title"],
                "artist_name": track["artist_name"],
                "album_name": track.get("album_name"),
                "artwork_url": track.get("artwork_url"),
                "preview_url": track.get("preview_url"),
                "embed_url": track.get("embed_url"),
                "caption": "TEST_single_track_from_spotify_search",
            },
            headers=auth_headers,
            timeout=10,
        )
        assert create_response.status_code == 200, f"Create post failed: {create_response.status_code} - {create_response.text}"
        
        post = create_response.json()
        assert post.get("post_type") == "single", "Should be single post type"
        assert post.get("platform") == "spotify", "Platform should be spotify"
        assert post.get("track_title") == track["track_title"], "Track title should match"
        print(f"Created single track post: {post.get('id')}")

    def test_create_vibe_post_from_spotify_search(self, auth_headers):
        """Search Spotify → Create vibe post with multiple tracks"""
        # Step 1: Search for tracks
        search_response = requests.get(
            f"{BASE_URL}/api/integrations/spotify/search",
            params={"q": "pop hits", "limit": 3},
            headers=auth_headers,
            timeout=15,
        )
        assert search_response.status_code == 200
        tracks = search_response.json()
        assert len(tracks) >= 2, "Should find at least 2 tracks for vibe"
        
        # Step 2: Create vibe from picker with 2-3 tracks
        vibe_tracks = [
            {
                "platform": t["platform"],
                "track_id": t["track_id"],
                "song_url": t["song_url"],
                "track_title": t["track_title"],
                "artist_name": t["artist_name"],
                "album_name": t.get("album_name"),
                "artwork_url": t.get("artwork_url"),
                "preview_url": t.get("preview_url"),
                "embed_url": t.get("embed_url"),
            }
            for t in tracks[:3]
        ]
        
        create_response = requests.post(
            f"{BASE_URL}/api/posts/vibe/from-picker",
            json={
                "tracks": vibe_tracks,
                "caption": "TEST_vibe_from_spotify_search",
            },
            headers=auth_headers,
            timeout=10,
        )
        assert create_response.status_code == 200, f"Create vibe failed: {create_response.status_code} - {create_response.text}"
        
        post = create_response.json()
        assert post.get("post_type") == "vibe", "Should be vibe post type"
        assert len(post.get("tracks", [])) == len(vibe_tracks), f"Should have {len(vibe_tracks)} tracks"
        print(f"Created vibe post with {len(vibe_tracks)} tracks: {post.get('id')}")


class TestNowPlayingStillRequiresUserToken:
    """Now-playing endpoint should still require user OAuth token (not changed)"""

    def test_now_playing_requires_spotify_token(self, auth_headers):
        """Now-playing should fail without X-Spotify-Access-Token"""
        response = requests.get(
            f"{BASE_URL}/api/integrations/spotify/now-playing",
            headers=auth_headers,  # No X-Spotify-Access-Token
            timeout=10,
        )
        # Should return 400 because token is missing
        assert response.status_code == 400, f"now-playing should require token: {response.status_code}"
        data = response.json()
        assert "missing" in data.get("detail", "").lower() or "token" in data.get("detail", "").lower()


if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short"])
