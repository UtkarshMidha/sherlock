import pytest
from fastapi.testclient import TestClient

from app.llm import client as llm
from app.main import app


def test_disabled_blocks_model_calls_and_writes(monkeypatch):
    monkeypatch.setattr(llm.settings, "llm_enabled", False)
    with pytest.raises(llm.LLMError):
        llm.client_for("nvidia/Nemotron-3_5-Lightning")
    r = TestClient(app).post("/api/demo/simulate-email")  # no lifespan, so no database needed
    assert r.status_code == 503 and r.json()["error"]["code"] == "disabled"
