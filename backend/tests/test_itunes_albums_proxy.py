"""
Test iTunes Albums Proxy Endpoint
Tests the /api/integrations/itunes/albums endpoint that proxies iTunes API
for the auth login collage feature.

Features tested:
- POST /api/integrations/itunes/albums works without auth
- Returns artwork_urls array
- Nirvana Nevermind lock via collection_id=1440783617 resolves correctly
- Handles failed terms gracefully (returns remaining images)
"""

import os
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "").rstrip("/")


class TestItunesAlbumsProxy:
    """Tests for /api/integrations/itunes/albums endpoint"""

    def test_endpoint_works_without_auth(self):
        """Verify endpoint is accessible without authentication"""
        response = requests.post(
            f"{BASE_URL}/api/integrations/itunes/albums",
            json={
                "queries": [
                    {"term": "Abbey Road The Beatles"}
                ]
            },
            timeout=15
        )
        # Should not return 401/403 - endpoint is intentionally unauthenticated
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        assert "artwork_urls" in data, "Response should contain artwork_urls field"

    def test_returns_artwork_urls_array(self):
        """Verify response contains artwork_urls as an array"""
        response = requests.post(
            f"{BASE_URL}/api/integrations/itunes/albums",
            json={
                "queries": [
                    {"term": "Thriller Michael Jackson"},
                    {"term": "1989 Taylor Swift"}
                ]
            },
            timeout=15
        )
        assert response.status_code == 200
        data = response.json()
        
        assert "artwork_urls" in data
        assert isinstance(data["artwork_urls"], list)
        # Should have at least some results
        assert len(data["artwork_urls"]) >= 1, "Should return at least one artwork URL"
        
        # Verify URLs are valid image URLs
        for url in data["artwork_urls"]:
            assert isinstance(url, str)
            assert url.startswith("http"), f"URL should start with http: {url}"
            assert "600x600" in url, f"URL should be 600x600 resolution: {url}"

    def test_nirvana_nevermind_lock_with_collection_id(self):
        """Verify Nirvana Nevermind lock via collection_id=1440783617 resolves correctly"""
        response = requests.post(
            f"{BASE_URL}/api/integrations/itunes/albums",
            json={
                "queries": [
                    {
                        "term": "Nevermind Nirvana",
                        "exact_album_name": "Nevermind",
                        "exact_artist_name": "Nirvana",
                        "collection_id": 1440783617
                    }
                ]
            },
            timeout=15
        )
        assert response.status_code == 200
        data = response.json()
        
        assert "artwork_urls" in data
        assert len(data["artwork_urls"]) == 1, "Should return exactly one artwork URL for Nirvana Nevermind"
        
        artwork_url = data["artwork_urls"][0]
        assert "600x600" in artwork_url, "Should return 600x600 resolution artwork"

    def test_handles_failed_terms_gracefully(self):
        """Verify collage still renders with remaining images when some terms fail"""
        response = requests.post(
            f"{BASE_URL}/api/integrations/itunes/albums",
            json={
                "queries": [
                    {"term": "Abbey Road The Beatles"},  # Should succeed
                    {"term": "xyznonexistentalbum12345"},  # Should fail
                    {"term": "Thriller Michael Jackson"}  # Should succeed
                ]
            },
            timeout=15
        )
        assert response.status_code == 200
        data = response.json()
        
        assert "artwork_urls" in data
        # Should have at least 2 results (the successful ones)
        assert len(data["artwork_urls"]) >= 2, f"Should return at least 2 artwork URLs, got {len(data['artwork_urls'])}"

    def test_full_album_list_from_auth_intro_panel(self):
        """Test the full album list used by AuthIntroPanel component"""
        album_search_terms = [
            {"term": "To Pimp a Butterfly Kendrick Lamar"},
            {"term": "Abbey Road The Beatles"},
            {
                "term": "Nevermind Nirvana",
                "exact_album_name": "Nevermind",
                "exact_artist_name": "Nirvana",
                "collection_id": 1440783617
            },
            {"term": "Lemonade Beyonce"},
            {"term": "Back to Black Amy Winehouse"},
            {"term": "USB Fred Again.."},
            {"term": "Discovery Daft Punk"},
            {"term": "Thriller Michael Jackson"},
            {"term": "1989 Taylor Swift"},
            {"term": "AM Arctic Monkeys"},
            {"term": "If Youre Reading This Its Too Late Drake"},
            {"term": "Purple Rain Prince"},
            {"term": "Born to Run Bruce Springsteen"},
            {"term": "Rumours Fleetwood Mac"},
            {"term": "The Score Fugees"},
            {"term": "Ctrl SZA"},
            {"term": "folklore Taylor Swift"},
            {"term": "Exile on Main St The Rolling Stones"},
        ]
        
        response = requests.post(
            f"{BASE_URL}/api/integrations/itunes/albums",
            json={"queries": album_search_terms},
            timeout=30
        )
        assert response.status_code == 200
        data = response.json()
        
        assert "artwork_urls" in data
        # Should return most of the albums (allow some failures)
        assert len(data["artwork_urls"]) >= 10, f"Should return at least 10 artwork URLs, got {len(data['artwork_urls'])}"
        print(f"Successfully fetched {len(data['artwork_urls'])} album artworks out of {len(album_search_terms)} queries")

    def test_empty_queries_validation(self):
        """Test that empty queries list is rejected"""
        response = requests.post(
            f"{BASE_URL}/api/integrations/itunes/albums",
            json={"queries": []},
            timeout=10
        )
        # Should return 422 validation error for empty list
        assert response.status_code == 422, f"Expected 422 for empty queries, got {response.status_code}"

    def test_invalid_payload_validation(self):
        """Test that invalid payload is rejected"""
        response = requests.post(
            f"{BASE_URL}/api/integrations/itunes/albums",
            json={"invalid_field": "test"},
            timeout=10
        )
        # Should return 422 validation error
        assert response.status_code == 422, f"Expected 422 for invalid payload, got {response.status_code}"


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
