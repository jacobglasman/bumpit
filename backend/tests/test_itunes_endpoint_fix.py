"""
Test suite for iTunes albums endpoint fix - verifying same-origin endpoint functionality
Tests the /api/integrations/itunes/albums endpoint that was fixed for production issue
"""
import os
import pytest
import requests

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', '').rstrip('/')

class TestItunesAlbumsEndpoint:
    """Tests for /api/integrations/itunes/albums endpoint functionality"""
    
    def test_endpoint_is_accessible(self):
        """Verify the iTunes albums endpoint is accessible and returns 200"""
        response = requests.post(
            f"{BASE_URL}/api/integrations/itunes/albums",
            json={"queries": [{"term": "Abbey Road The Beatles"}]},
            headers={"Content-Type": "application/json"},
            timeout=15
        )
        assert response.status_code == 200, f"Expected 200, got {response.status_code}"
        data = response.json()
        assert "artwork_urls" in data, "Response should contain artwork_urls"
        print(f"SUCCESS: Endpoint accessible, returned {len(data['artwork_urls'])} artwork URLs")
    
    def test_nirvana_nevermind_locked_collection(self):
        """Verify Nirvana Nevermind with collection_id returns correct artwork (no regression)"""
        response = requests.post(
            f"{BASE_URL}/api/integrations/itunes/albums",
            json={"queries": [{
                "term": "Nevermind Nirvana",
                "exact_album_name": "Nevermind",
                "exact_artist_name": "Nirvana",
                "collection_id": 1440783617
            }]},
            headers={"Content-Type": "application/json"},
            timeout=15
        )
        assert response.status_code == 200
        data = response.json()
        assert len(data["artwork_urls"]) >= 1, "Should return at least 1 artwork URL for Nirvana"
        
        # Verify it's a valid iTunes artwork URL
        artwork_url = data["artwork_urls"][0]
        assert "mzstatic.com" in artwork_url, "Artwork should be from iTunes CDN"
        assert "600x600" in artwork_url, "Artwork should be 600x600 resolution"
        print(f"SUCCESS: Nirvana Nevermind artwork: {artwork_url[:80]}...")
    
    def test_full_auth_collage_album_list(self):
        """Test the full album list used by AuthIntroPanel (18 albums)"""
        queries = [
            {"term": "To Pimp a Butterfly Kendrick Lamar"},
            {"term": "Abbey Road The Beatles"},
            {"term": "Nevermind Nirvana", "exact_album_name": "Nevermind", "exact_artist_name": "Nirvana", "collection_id": 1440783617},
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
            json={"queries": queries},
            headers={"Content-Type": "application/json"},
            timeout=30
        )
        assert response.status_code == 200
        data = response.json()
        
        # Should return most of the albums (some may not be found)
        assert len(data["artwork_urls"]) >= 10, f"Expected at least 10 artworks, got {len(data['artwork_urls'])}"
        
        # All URLs should be valid iTunes CDN URLs
        for url in data["artwork_urls"]:
            assert "mzstatic.com" in url, f"Invalid artwork URL: {url}"
        
        print(f"SUCCESS: Full album list returned {len(data['artwork_urls'])} artworks")
    
    def test_endpoint_handles_empty_queries(self):
        """Verify endpoint handles edge case of minimal valid input"""
        response = requests.post(
            f"{BASE_URL}/api/integrations/itunes/albums",
            json={"queries": [{"term": "a"}]},  # Minimal valid query
            headers={"Content-Type": "application/json"},
            timeout=15
        )
        assert response.status_code == 200
        data = response.json()
        assert "artwork_urls" in data
        print(f"SUCCESS: Minimal query handled, returned {len(data['artwork_urls'])} URLs")
    
    def test_endpoint_returns_consistent_results(self):
        """Verify caching returns consistent results for same query"""
        query = {"queries": [{"term": "Thriller Michael Jackson"}]}
        
        # First request
        response1 = requests.post(
            f"{BASE_URL}/api/integrations/itunes/albums",
            json=query,
            headers={"Content-Type": "application/json"},
            timeout=15
        )
        assert response1.status_code == 200
        data1 = response1.json()
        
        # Second request (should hit cache)
        response2 = requests.post(
            f"{BASE_URL}/api/integrations/itunes/albums",
            json=query,
            headers={"Content-Type": "application/json"},
            timeout=15
        )
        assert response2.status_code == 200
        data2 = response2.json()
        
        # Results should be identical
        assert data1["artwork_urls"] == data2["artwork_urls"], "Cached results should be identical"
        print(f"SUCCESS: Consistent results from cache")


class TestApiHealth:
    """Basic API health checks"""
    
    def test_api_root_accessible(self):
        """Verify API root endpoint is accessible"""
        response = requests.get(f"{BASE_URL}/api/", timeout=10)
        assert response.status_code == 200
        data = response.json()
        assert data.get("message") == "BumpIt API is running"
        print("SUCCESS: API root accessible")


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
