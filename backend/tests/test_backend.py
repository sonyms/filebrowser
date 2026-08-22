import pytest
from fastapi.testclient import TestClient
from backend.app import app

client = TestClient(app)

def test_health_check():
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"

def test_local_list():
    response = client.get("/api/local/list?path=.")
    assert response.status_code == 200, response.json()
    data = response.json()
    assert "path" in data
    assert "items" in data
    assert isinstance(data["items"], list)
