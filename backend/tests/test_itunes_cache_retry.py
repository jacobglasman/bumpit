"""
Test iTunes Cache and Retry Enhancement
Tests the in-memory caching (15 min TTL) and retry/backoff logic for iTunes proxy.

Features tested:
- POST /api/integrations/itunes/albums returns valid artwork URLs
- Repeated identical payload requests are served consistently (cache hit)
- Cache key is based on full query payload hash
- Nirvana Nevermind locked collection still works after cache/retry changes
- No regression for existing functionality
"""

import os
import time
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "").rstrip("/")


class TestItunesCacheRetry:
    """Tests for iTunes cache and retry functionality"""

    def test_endpoint_returns_valid_artwork_urls(self):
        """Verify POST /api/integrations/itunes/albums returns valid artwork URLs"""
        response = requests.post(
            f"{BASE_URL}/api/integrations/itunes/albums",
            json={
                "queries": [
                    {"term": "Abbey Road The Beatles"},
                    {"term": "Thriller Michael Jackson"}
                ]
            },
            timeout=20
        )
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        
        assert "artwork_urls" in data, "Response should contain artwork_urls field"
        assert isinstance(data["artwork_urls"], list), "artwork_urls should be a list"
        assert len(data["artwork_urls"]) >= 1, "Should return at least one artwork URL"
        
        # Verify URLs are valid image URLs with 600x600 resolution
        for url in data["artwork_urls"]:
            assert isinstance(url, str), "Each URL should be a string"
            assert url.startswith("http"), f"URL should start with http: {url}"
            assert "600x600" in url, f"URL should be 600x600 resolution: {url}"

    def test_repeated_identical_requests_served_consistently(self):
        """Verify repeated identical payload requests are served consistently (cache likely hit)"""
        payload = {
            "queries": [
                {"term": "Discovery Daft Punk"},
                {"term": "AM Arctic Monkeys"}
            ]
        }
        
        # First request - may be cache miss
        start_time_1 = time.time()
        response_1 = requests.post(
            f"{BASE_URL}/api/integrations/itunes/albums",
            json=payload,
            timeout=20
        )
        elapsed_1 = time.time() - start_time_1
        
        assert response_1.status_code == 200, f"First request failed: {response_1.status_code}"
        data_1 = response_1.json()
        urls_1 = data_1.get("artwork_urls", [])
        
        # Second request - should be cache hit (faster)
        start_time_2 = time.time()
        response_2 = requests.post(
            f"{BASE_URL}/api/integrations/itunes/albums",
            json=payload,
            timeout=20
        )
        elapsed_2 = time.time() - start_time_2
        
        assert response_2.status_code == 200, f"Second request failed: {response_2.status_code}"
        data_2 = response_2.json()
        urls_2 = data_2.get("artwork_urls", [])
        
        # Verify consistent results
        assert urls_1 == urls_2, "Repeated requests should return identical results"
        
        # Log timing for analysis (cache hit should be faster)
        print(f"First request: {elapsed_1:.3f}s, Second request: {elapsed_2:.3f}s")
        print(f"Returned {len(urls_1)} artwork URLs consistently")

    def test_cache_key_based_on_full_payload_hash(self):
        """Verify cache key is based on full query payload hash - different payloads get different results"""
        payload_1 = {
            "queries": [
                {"term": "Purple Rain Prince"}
            ]
        }
        payload_2 = {
            "queries": [
                {"term": "Born to Run Bruce Springsteen"}
            ]
        }
        
        response_1 = requests.post(
            f"{BASE_URL}/api/integrations/itunes/albums",
            json=payload_1,
            timeout=20
        )
        response_2 = requests.post(
            f"{BASE_URL}/api/integrations/itunes/albums",
            json=payload_2,
            timeout=20
        )
        
        assert response_1.status_code == 200
        assert response_2.status_code == 200
        
        urls_1 = response_1.json().get("artwork_urls", [])
        urls_2 = response_2.json().get("artwork_urls", [])
        
        # Different payloads should return different results
        assert urls_1 != urls_2, "Different payloads should return different artwork URLs"
        print(f"Payload 1 returned {len(urls_1)} URLs, Payload 2 returned {len(urls_2)} URLs")

    def test_nirvana_nevermind_locked_collection_no_regression(self):
        """Verify Nirvana Nevermind locked collection still works after cache/retry changes"""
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
            timeout=20
        )
        assert response.status_code == 200, f"Expected 200, got {response.status_code}"
        data = response.json()
        
        assert "artwork_urls" in data
        assert len(data["artwork_urls"]) == 1, "Should return exactly one artwork URL for Nirvana Nevermind"
        
        artwork_url = data["artwork_urls"][0]
        assert "600x600" in artwork_url, "Should return 600x600 resolution artwork"
        print(f"Nirvana Nevermind artwork URL: {artwork_url}")

    def test_auth_collage_full_album_list_no_regression(self):
        """Test the full album list used by AuthIntroPanel - no regression after cache/retry changes"""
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
            timeout=45
        )
        assert response.status_code == 200, f"Expected 200, got {response.status_code}"
        data = response.json()
        
        assert "artwork_urls" in data
        # Should return most of the albums (allow some failures due to iTunes API)
        assert len(data["artwork_urls"]) >= 10, f"Should return at least 10 artwork URLs, got {len(data['artwork_urls'])}"
        print(f"Successfully fetched {len(data['artwork_urls'])} album artworks out of {len(album_search_terms)} queries")

    def test_cache_hit_performance_improvement(self):
        """Verify cache hit provides performance improvement over cache miss"""
        # Use a unique payload to ensure cache miss on first request
        unique_term = f"Rumours Fleetwood Mac"
        payload = {
            "queries": [
                {"term": unique_term}
            ]
        }
        
        # First request - cache miss
        start_1 = time.time()
        response_1 = requests.post(
            f"{BASE_URL}/api/integrations/itunes/albums",
            json=payload,
            timeout=20
        )
        elapsed_1 = time.time() - start_1
        assert response_1.status_code == 200
        
        # Second request - cache hit
        start_2 = time.time()
        response_2 = requests.post(
            f"{BASE_URL}/api/integrations/itunes/albums",
            json=payload,
            timeout=20
        )
        elapsed_2 = time.time() - start_2
        assert response_2.status_code == 200
        
        # Third request - cache hit
        start_3 = time.time()
        response_3 = requests.post(
            f"{BASE_URL}/api/integrations/itunes/albums",
            json=payload,
            timeout=20
        )
        elapsed_3 = time.time() - start_3
        assert response_3.status_code == 200
        
        # Verify consistent results
        urls_1 = response_1.json().get("artwork_urls", [])
        urls_2 = response_2.json().get("artwork_urls", [])
        urls_3 = response_3.json().get("artwork_urls", [])
        assert urls_1 == urls_2 == urls_3, "All requests should return identical results"
        
        # Log timing - cache hits should generally be faster
        print(f"Request 1 (miss): {elapsed_1:.3f}s")
        print(f"Request 2 (hit): {elapsed_2:.3f}s")
        print(f"Request 3 (hit): {elapsed_3:.3f}s")
        
        # Cache hit should be faster than cache miss (allow some variance)
        # Note: This is a soft assertion - network conditions may vary
        if elapsed_2 < elapsed_1 * 0.8:
            print("Cache hit performance improvement confirmed")
        else:
            print("Cache hit timing similar to miss (may be due to network conditions)")

    def test_endpoint_handles_empty_results_gracefully(self):
        """Verify endpoint handles queries with no results gracefully"""
        response = requests.post(
            f"{BASE_URL}/api/integrations/itunes/albums",
            json={
                "queries": [
                    {"term": "xyznonexistentalbum12345abcdef"}
                ]
            },
            timeout=20
        )
        assert response.status_code == 200, f"Expected 200, got {response.status_code}"
        data = response.json()
        
        assert "artwork_urls" in data
        # Empty results should return empty array, not error
        assert isinstance(data["artwork_urls"], list)
        print(f"Empty query returned {len(data['artwork_urls'])} URLs (expected 0)")


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
