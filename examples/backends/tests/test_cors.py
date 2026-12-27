import pytest
from fastapi.testclient import TestClient

from _shared.router import create_app
from fastapi_raw_sdk.app import RawSdkAdapter


def test_default_cors_allows_local_showcase(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("AVREL_CORS_ORIGINS", raising=False)
    with TestClient(create_app(RawSdkAdapter())) as client:
        response = client.options(
            "/avrel/runs",
            headers={
                "Origin": "http://localhost:3000",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "content-type,last-event-id,idempotency-key",
            },
        )
        assert response.status_code == 200
        assert response.headers["access-control-allow-origin"] == "http://localhost:3000"
        denied = client.get("/health", headers={"Origin": "https://untrusted.example"})
        assert "access-control-allow-origin" not in denied.headers


def test_configured_cors_origins(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AVREL_CORS_ORIGINS", "https://avrel.example.com, https://other.example.com")
    with TestClient(create_app(RawSdkAdapter())) as client:
        for origin in ["https://avrel.example.com", "https://other.example.com"]:
            response = client.get("/health", headers={"Origin": origin})
            assert response.headers["access-control-allow-origin"] == origin
        denied = client.get("/health", headers={"Origin": "http://localhost:3000"})
        assert "access-control-allow-origin" not in denied.headers
