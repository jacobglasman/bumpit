"""
Test suite for multi-song Vibe posts feature.
Tests:
- POST /api/posts/vibe/from-picker (1-5 Spotify tracks, returns post_type='vibe')
- POST /api/posts/from-picker (single track, returns post_type='single')
- GET /api/feed/paginated (returns items with post_type and tracks fields)
- Bump action on both single and vibe posts
"""
import os
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "").rstrip("/")

# Test user credentials
TEST_EMAIL = "vibeviewer@example.com"
TEST_PASSWORD = "secret123"

# Sample Spotify track data for testing
SAMPLE_SPOTIFY_TRACKS = [
    {
        "platform": "spotify",
        "track_id": "4cOdK2wGLETKBW3PvgPWqT",
        "song_url": "https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT",
        "track_title": "Never Gonna Give You Up",
        "artist_name": "Rick Astley",
        "album_name": "Whenever You Need Somebody",
        "artwork_url": "https://i.scdn.co/image/ab67616d0000b273fe24dcd263c08c6dd84b6e8c",
        "preview_url": None,
        "embed_url": "https://open.spotify.com/embed/track/4cOdK2wGLETKBW3PvgPWqT"
    },
    {
        "platform": "spotify",
        "track_id": "3n3Ppam7vgaVa1iaRUc9Lp",
        "song_url": "https://open.spotify.com/track/3n3Ppam7vgaVa1iaRUc9Lp",
        "track_title": "Mr. Brightside",
        "artist_name": "The Killers",
        "album_name": "Hot Fuss",
        "artwork_url": "https://i.scdn.co/image/ab67616d0000b273fe24dcd263c08c6dd84b6e8c",
        "preview_url": None,
        "embed_url": "https://open.spotify.com/embed/track/3n3Ppam7vgaVa1iaRUc9Lp"
    },
    {
        "platform": "spotify",
        "track_id": "7qiZfU4dY1lWllzX7mPBI3",
        "song_url": "https://open.spotify.com/track/7qiZfU4dY1lWllzX7mPBI3",
        "track_title": "Shape of You",
        "artist_name": "Ed Sheeran",
        "album_name": "÷ (Divide)",
        "artwork_url": "https://i.scdn.co/image/ab67616d0000b273fe24dcd263c08c6dd84b6e8c",
        "preview_url": None,
        "embed_url": "https://open.spotify.com/embed/track/7qiZfU4dY1lWllzX7mPBI3"
    },
    {
        "platform": "spotify",
        "track_id": "0VjIjW4GlUZAMYd2vXMi3b",
        "song_url": "https://open.spotify.com/track/0VjIjW4GlUZAMYd2vXMi3b",
        "track_title": "Blinding Lights",
        "artist_name": "The Weeknd",
        "album_name": "After Hours",
        "artwork_url": "https://i.scdn.co/image/ab67616d0000b273fe24dcd263c08c6dd84b6e8c",
        "preview_url": None,
        "embed_url": "https://open.spotify.com/embed/track/0VjIjW4GlUZAMYd2vXMi3b"
    },
    {
        "platform": "spotify",
        "track_id": "2Fxmhks0bxGSBdJ92vM42m",
        "song_url": "https://open.spotify.com/track/2Fxmhks0bxGSBdJ92vM42m",
        "track_title": "bad guy",
        "artist_name": "Billie Eilish",
        "album_name": "WHEN WE ALL FALL ASLEEP, WHERE DO WE GO?",
        "artwork_url": "https://i.scdn.co/image/ab67616d0000b273fe24dcd263c08c6dd84b6e8c",
        "preview_url": None,
        "embed_url": "https://open.spotify.com/embed/track/2Fxmhks0bxGSBdJ92vM42m"
    }
]


@pytest.fixture(scope="module")
def auth_token():
    """Get authentication token for test user."""
    # First try to login
    response = requests.post(
        f"{BASE_URL}/api/auth/login",
        json={"email": TEST_EMAIL, "password": TEST_PASSWORD},
        timeout=10
    )
    
    if response.status_code == 200:
        return response.json().get("token")
    
    # If login fails, register the user
    if response.status_code == 401:
        register_response = requests.post(
            f"{BASE_URL}/api/auth/register",
            json={
                "username": "vibeviewer",
                "email": TEST_EMAIL,
                "password": TEST_PASSWORD
            },
            timeout=10
        )
        if register_response.status_code == 200:
            return register_response.json().get("token")
        elif register_response.status_code == 400 and "already" in register_response.text.lower():
            # User exists but password might be different, try with test_credentials.md password
            alt_response = requests.post(
                f"{BASE_URL}/api/auth/login",
                json={"email": "clubtester@example.com", "password": "secret123"},
                timeout=10
            )
            if alt_response.status_code == 200:
                return alt_response.json().get("token")
    
    pytest.skip(f"Could not authenticate: {response.status_code} - {response.text}")


@pytest.fixture
def api_client(auth_token):
    """Create authenticated API client."""
    session = requests.Session()
    session.headers.update({
        "Content-Type": "application/json",
        "Authorization": f"Bearer {auth_token}"
    })
    return session


class TestVibePostCreation:
    """Tests for POST /api/posts/vibe/from-picker endpoint."""
    
    def test_create_vibe_with_single_track(self, api_client):
        """Vibe with 1 track should work (minimum)."""
        payload = {
            "tracks": [SAMPLE_SPOTIFY_TRACKS[0]],
            "caption": "TEST_Single track vibe"
        }
        response = api_client.post(f"{BASE_URL}/api/posts/vibe/from-picker", json=payload)
        
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        
        # Verify post_type is 'vibe'
        assert data.get("post_type") == "vibe", f"Expected post_type='vibe', got {data.get('post_type')}"
        
        # Verify tracks array exists and has correct length
        assert "tracks" in data, "Response should contain 'tracks' field"
        assert len(data["tracks"]) == 1, f"Expected 1 track, got {len(data['tracks'])}"
        
        # Verify track data
        assert data["tracks"][0]["track_title"] == SAMPLE_SPOTIFY_TRACKS[0]["track_title"]
        print(f"✓ Created vibe with 1 track, post_id: {data['id']}")
    
    def test_create_vibe_with_five_tracks(self, api_client):
        """Vibe with 5 tracks should work (maximum)."""
        payload = {
            "tracks": SAMPLE_SPOTIFY_TRACKS[:5],
            "caption": "TEST_Five track vibe - max allowed"
        }
        response = api_client.post(f"{BASE_URL}/api/posts/vibe/from-picker", json=payload)
        
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        
        assert data.get("post_type") == "vibe"
        assert len(data["tracks"]) == 5, f"Expected 5 tracks, got {len(data['tracks'])}"
        print(f"✓ Created vibe with 5 tracks, post_id: {data['id']}")
    
    def test_create_vibe_with_three_tracks(self, api_client):
        """Vibe with 3 tracks should work."""
        payload = {
            "tracks": SAMPLE_SPOTIFY_TRACKS[:3],
            "caption": "TEST_Three track vibe"
        }
        response = api_client.post(f"{BASE_URL}/api/posts/vibe/from-picker", json=payload)
        
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        
        assert data.get("post_type") == "vibe"
        assert len(data["tracks"]) == 3
        
        # Verify all track titles are present
        track_titles = [t["track_title"] for t in data["tracks"]]
        for i in range(3):
            assert SAMPLE_SPOTIFY_TRACKS[i]["track_title"] in track_titles
        print(f"✓ Created vibe with 3 tracks, post_id: {data['id']}")
    
    def test_create_vibe_rejects_more_than_five_tracks(self, api_client):
        """Vibe with >5 tracks should be rejected."""
        # Create 6 tracks by duplicating one
        six_tracks = SAMPLE_SPOTIFY_TRACKS[:5] + [{
            **SAMPLE_SPOTIFY_TRACKS[0],
            "track_id": "extra_track_id_123"
        }]
        
        payload = {
            "tracks": six_tracks,
            "caption": "TEST_Six track vibe - should fail"
        }
        response = api_client.post(f"{BASE_URL}/api/posts/vibe/from-picker", json=payload)
        
        # Should return 400 or 422 for validation error
        assert response.status_code in [400, 422], f"Expected 400/422, got {response.status_code}"
        print(f"✓ Correctly rejected vibe with 6 tracks")
    
    def test_create_vibe_rejects_empty_tracks(self, api_client):
        """Vibe with 0 tracks should be rejected."""
        payload = {
            "tracks": [],
            "caption": "TEST_Empty vibe - should fail"
        }
        response = api_client.post(f"{BASE_URL}/api/posts/vibe/from-picker", json=payload)
        
        assert response.status_code in [400, 422], f"Expected 400/422, got {response.status_code}"
        print(f"✓ Correctly rejected vibe with 0 tracks")
    
    def test_create_vibe_spotify_only_enforcement(self, api_client):
        """Vibe should reject non-Spotify tracks."""
        apple_track = {
            "platform": "apple_music",
            "track_id": "1440783617",
            "song_url": "https://music.apple.com/us/album/smells-like-teen-spirit/1440783617",
            "track_title": "Smells Like Teen Spirit",
            "artist_name": "Nirvana",
            "album_name": "Nevermind",
            "artwork_url": None,
            "preview_url": None,
            "embed_url": None
        }
        
        payload = {
            "tracks": [apple_track],
            "caption": "TEST_Apple Music vibe - should fail"
        }
        response = api_client.post(f"{BASE_URL}/api/posts/vibe/from-picker", json=payload)
        
        assert response.status_code == 400, f"Expected 400, got {response.status_code}"
        assert "spotify" in response.text.lower(), "Error should mention Spotify-only requirement"
        print(f"✓ Correctly rejected Apple Music track in vibe")


class TestSingleTrackPost:
    """Tests for POST /api/posts/from-picker endpoint (single track)."""
    
    def test_create_single_track_post(self, api_client):
        """Single track post should return post_type='single'."""
        track = SAMPLE_SPOTIFY_TRACKS[0]
        payload = {
            "platform": track["platform"],
            "track_id": track["track_id"],
            "song_url": track["song_url"],
            "track_title": track["track_title"],
            "artist_name": track["artist_name"],
            "album_name": track["album_name"],
            "artwork_url": track["artwork_url"],
            "preview_url": track["preview_url"],
            "embed_url": track["embed_url"],
            "caption": "TEST_Single track post"
        }
        response = api_client.post(f"{BASE_URL}/api/posts/from-picker", json=payload)
        
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        
        # Verify post_type is 'single'
        assert data.get("post_type") == "single", f"Expected post_type='single', got {data.get('post_type')}"
        
        # Verify tracks array exists with single track
        assert "tracks" in data, "Response should contain 'tracks' field"
        assert len(data["tracks"]) == 1, f"Expected 1 track, got {len(data['tracks'])}"
        
        # Verify track data matches
        assert data["track_title"] == track["track_title"]
        assert data["artist_name"] == track["artist_name"]
        print(f"✓ Created single track post, post_id: {data['id']}")


class TestFeedPaginated:
    """Tests for GET /api/feed/paginated endpoint."""
    
    def test_feed_returns_post_type_field(self, api_client):
        """Feed items should include post_type field."""
        response = api_client.get(f"{BASE_URL}/api/feed/paginated", params={"limit": 10, "offset": 0})
        
        assert response.status_code == 200, f"Expected 200, got {response.status_code}"
        data = response.json()
        
        assert "items" in data, "Response should contain 'items' field"
        
        if len(data["items"]) > 0:
            for item in data["items"]:
                assert "post_type" in item, f"Item {item.get('id')} missing 'post_type' field"
                assert item["post_type"] in ["single", "vibe"], f"Invalid post_type: {item['post_type']}"
            print(f"✓ Feed returned {len(data['items'])} items, all with valid post_type")
        else:
            print("⚠ Feed is empty, cannot verify post_type field")
    
    def test_feed_returns_tracks_field(self, api_client):
        """Feed items should include tracks array."""
        response = api_client.get(f"{BASE_URL}/api/feed/paginated", params={"limit": 10, "offset": 0})
        
        assert response.status_code == 200
        data = response.json()
        
        if len(data["items"]) > 0:
            for item in data["items"]:
                assert "tracks" in item, f"Item {item.get('id')} missing 'tracks' field"
                assert isinstance(item["tracks"], list), f"'tracks' should be a list"
                assert len(item["tracks"]) >= 1, f"'tracks' should have at least 1 item"
                
                # Verify track structure
                for track in item["tracks"]:
                    assert "track_id" in track, "Track missing 'track_id'"
                    assert "track_title" in track, "Track missing 'track_title'"
                    assert "artist_name" in track, "Track missing 'artist_name'"
                    assert "platform" in track, "Track missing 'platform'"
            print(f"✓ All {len(data['items'])} feed items have valid tracks array")
        else:
            print("⚠ Feed is empty, cannot verify tracks field")
    
    def test_feed_vibe_has_multiple_tracks(self, api_client):
        """Vibe posts in feed should have multiple tracks."""
        response = api_client.get(f"{BASE_URL}/api/feed/paginated", params={"limit": 20, "offset": 0})
        
        assert response.status_code == 200
        data = response.json()
        
        vibe_posts = [item for item in data["items"] if item.get("post_type") == "vibe"]
        
        if len(vibe_posts) > 0:
            for vibe in vibe_posts:
                # Vibes can have 1-5 tracks, but typically >1
                assert len(vibe["tracks"]) >= 1, f"Vibe {vibe['id']} has no tracks"
                assert len(vibe["tracks"]) <= 5, f"Vibe {vibe['id']} has >5 tracks"
            print(f"✓ Found {len(vibe_posts)} vibe posts with valid track counts")
        else:
            print("⚠ No vibe posts in feed to verify")


class TestBumpAction:
    """Tests for bump action on both single and vibe posts."""
    
    def test_bump_single_track_post(self, api_client):
        """Bump action should work on single track posts."""
        # First create a single track post
        track = SAMPLE_SPOTIFY_TRACKS[1]
        create_payload = {
            "platform": track["platform"],
            "track_id": track["track_id"],
            "song_url": track["song_url"],
            "track_title": track["track_title"],
            "artist_name": track["artist_name"],
            "album_name": track["album_name"],
            "artwork_url": track["artwork_url"],
            "preview_url": track["preview_url"],
            "embed_url": track["embed_url"],
            "caption": "TEST_Bump test single"
        }
        create_response = api_client.post(f"{BASE_URL}/api/posts/from-picker", json=create_payload)
        assert create_response.status_code == 200
        post_id = create_response.json()["id"]
        
        # Bump the post
        bump_response = api_client.post(f"{BASE_URL}/api/posts/{post_id}/bump")
        assert bump_response.status_code == 200, f"Bump failed: {bump_response.text}"
        
        bump_data = bump_response.json()
        assert bump_data["has_bumped"] == True
        assert bump_data["bump_count"] >= 1
        print(f"✓ Bumped single track post, count: {bump_data['bump_count']}")
        
        # Unbump
        unbump_response = api_client.post(f"{BASE_URL}/api/posts/{post_id}/bump")
        assert unbump_response.status_code == 200
        assert unbump_response.json()["has_bumped"] == False
        print(f"✓ Unbumped single track post")
    
    def test_bump_vibe_post(self, api_client):
        """Bump action should work on vibe posts."""
        # First create a vibe post
        create_payload = {
            "tracks": SAMPLE_SPOTIFY_TRACKS[:2],
            "caption": "TEST_Bump test vibe"
        }
        create_response = api_client.post(f"{BASE_URL}/api/posts/vibe/from-picker", json=create_payload)
        assert create_response.status_code == 200
        post_id = create_response.json()["id"]
        
        # Bump the vibe
        bump_response = api_client.post(f"{BASE_URL}/api/posts/{post_id}/bump")
        assert bump_response.status_code == 200, f"Bump failed: {bump_response.text}"
        
        bump_data = bump_response.json()
        assert bump_data["has_bumped"] == True
        assert bump_data["bump_count"] >= 1
        print(f"✓ Bumped vibe post, count: {bump_data['bump_count']}")
        
        # Unbump
        unbump_response = api_client.post(f"{BASE_URL}/api/posts/{post_id}/bump")
        assert unbump_response.status_code == 200
        assert unbump_response.json()["has_bumped"] == False
        print(f"✓ Unbumped vibe post")


class TestVibeResponseStructure:
    """Tests for vibe post response structure."""
    
    def test_vibe_response_has_required_fields(self, api_client):
        """Vibe response should have all required fields."""
        payload = {
            "tracks": SAMPLE_SPOTIFY_TRACKS[:2],
            "caption": "TEST_Structure test vibe"
        }
        response = api_client.post(f"{BASE_URL}/api/posts/vibe/from-picker", json=payload)
        
        assert response.status_code == 200
        data = response.json()
        
        # Required fields
        required_fields = [
            "id", "author_id", "author", "song_url", "caption", "platform",
            "track_id", "track_title", "artist_name", "created_at",
            "bump_count", "has_bumped", "post_type", "tracks"
        ]
        
        for field in required_fields:
            assert field in data, f"Missing required field: {field}"
        
        # Verify author structure
        assert "id" in data["author"]
        assert "username" in data["author"]
        
        # Verify tracks structure
        for track in data["tracks"]:
            track_fields = ["id", "platform", "track_id", "song_url", "track_title", "artist_name"]
            for field in track_fields:
                assert field in track, f"Track missing field: {field}"
        
        print(f"✓ Vibe response has all required fields")


if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short"])
