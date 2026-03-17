import hashlib
import os
import uuid
from datetime import datetime, timedelta, timezone

import pytest
import requests
from dotenv import load_dotenv
from pymongo import MongoClient

# Public API base and app DB connection fixtures
load_dotenv("/app/frontend/.env")
load_dotenv("/app/backend/.env")

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL")
assert BASE_URL, "REACT_APP_BACKEND_URL must be set"
API_BASE = BASE_URL.rstrip("/") + "/api"

MONGO_URL = os.environ.get("MONGO_URL")
DB_NAME = os.environ.get("DB_NAME")
assert MONGO_URL and DB_NAME, "MONGO_URL and DB_NAME must be set"


def hash_reset_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


@pytest.fixture(scope="session")
def api_client():
    session = requests.Session()
    session.headers.update({"Content-Type": "application/json"})
    return session


@pytest.fixture(scope="session")
def mongo_db():
    client = MongoClient(MONGO_URL)
    db = client[DB_NAME]
    try:
        yield db
    finally:
        client.close()


@pytest.fixture(scope="session")
def auth_user(api_client):
    # Auth baseline for signup/login regression around password reset changes
    suffix = uuid.uuid4().hex[:10]
    payload = {
        "username": f"TEST_reset_{suffix}",
        "email": f"test_reset_{suffix}@example.com",
        "password": "testpass123",
    }
    register_response = api_client.post(f"{API_BASE}/auth/register", json=payload, timeout=20)
    assert register_response.status_code == 200, (
        f"register failed: {register_response.status_code} {register_response.text}"
    )
    data = register_response.json()
    return {
        "id": data["user"]["id"],
        "email": payload["email"],
        "password": payload["password"],
    }


class TestPasswordResetFlow:
    # Forgot/reset endpoints, token validation, expiry and one-time-use logic

    def test_login_regression_still_works(self, api_client, auth_user):
        response = api_client.post(
            f"{API_BASE}/auth/login",
            json={"email": auth_user["email"], "password": auth_user["password"]},
            timeout=20,
        )
        assert response.status_code == 200
        body = response.json()
        assert body["user"]["email"] == auth_user["email"]
        assert isinstance(body["token"], str) and len(body["token"]) > 10

    def test_forgot_password_returns_503_when_resend_not_configured(self, api_client):
        response = api_client.post(
            f"{API_BASE}/auth/forgot-password",
            json={"email": f"nobody_{uuid.uuid4().hex[:8]}@example.com"},
            timeout=20,
        )
        assert response.status_code == 503
        body = response.json()
        assert "not configured" in body["detail"].lower()

    def test_reset_password_rejects_invalid_token(self, api_client):
        response = api_client.post(
            f"{API_BASE}/auth/reset-password",
            json={
                "token": "invalid_token_value_which_is_long_enough_123456",
                "new_password": "newpass123",
            },
            timeout=20,
        )
        assert response.status_code == 400
        body = response.json()
        assert body["detail"] == "Invalid reset token"

    def test_reset_password_rejects_short_new_password(self, api_client):
        response = api_client.post(
            f"{API_BASE}/auth/reset-password",
            json={
                "token": "invalid_token_value_which_is_long_enough_abcdef",
                "new_password": "12345",
            },
            timeout=20,
        )
        assert response.status_code == 422

    def test_reset_password_token_is_one_time_use(self, api_client, mongo_db, auth_user):
        raw_token = f"token_{uuid.uuid4().hex}_{uuid.uuid4().hex}"
        reset_doc = {
            "id": str(uuid.uuid4()),
            "user_id": auth_user["id"],
            "token_hash": hash_reset_token(raw_token),
            "created_at": datetime.now(timezone.utc).isoformat(),
            "expires_at": (datetime.now(timezone.utc) + timedelta(minutes=30)).isoformat(),
            "used_at": None,
        }
        mongo_db.password_resets.insert_one(reset_doc)

        first = api_client.post(
            f"{API_BASE}/auth/reset-password",
            json={"token": raw_token, "new_password": "newpass123"},
            timeout=20,
        )
        assert first.status_code == 200
        assert "successfully" in first.json()["message"].lower()

        second = api_client.post(
            f"{API_BASE}/auth/reset-password",
            json={"token": raw_token, "new_password": "another123"},
            timeout=20,
        )
        assert second.status_code == 400
        assert "already been used" in second.json()["detail"].lower()

        login_old = api_client.post(
            f"{API_BASE}/auth/login",
            json={"email": auth_user["email"], "password": auth_user["password"]},
            timeout=20,
        )
        assert login_old.status_code == 401

        login_new = api_client.post(
            f"{API_BASE}/auth/login",
            json={"email": auth_user["email"], "password": "newpass123"},
            timeout=20,
        )
        assert login_new.status_code == 200

    def test_reset_password_rejects_expired_token(self, api_client, mongo_db, auth_user):
        raw_token = f"expired_{uuid.uuid4().hex}_{uuid.uuid4().hex}"
        reset_doc = {
            "id": str(uuid.uuid4()),
            "user_id": auth_user["id"],
            "token_hash": hash_reset_token(raw_token),
            "created_at": (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat(),
            "expires_at": (datetime.now(timezone.utc) - timedelta(minutes=1)).isoformat(),
            "used_at": None,
        }
        mongo_db.password_resets.insert_one(reset_doc)

        response = api_client.post(
            f"{API_BASE}/auth/reset-password",
            json={"token": raw_token, "new_password": "freshpass123"},
            timeout=20,
        )
        assert response.status_code == 400
        assert "expired" in response.json()["detail"].lower()
