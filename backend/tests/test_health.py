from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_root_endpoint() -> None:
    """Root endpoint should return welcome metadata."""
    response = client.get("/")
    assert response.status_code == 200
    data = response.json()
    assert data["docs"] == "/docs"
    assert data["health"] == "/api/v1/health"


def test_health_endpoint_when_db_connected() -> None:
    """Health endpoint should report ok when database is reachable."""
    with patch(
        "app.api.v1.endpoints.health.check_db_connection",
        new=AsyncMock(return_value=True),
    ):
        response = client.get("/api/v1/health")

    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["database"] == "connected"


def test_health_endpoint_when_db_disconnected() -> None:
    """Health endpoint should report degraded when database is unreachable."""
    with patch(
        "app.api.v1.endpoints.health.check_db_connection",
        new=AsyncMock(return_value=False),
    ):
        response = client.get("/api/v1/health")

    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "degraded"
    assert data["database"] == "disconnected"
