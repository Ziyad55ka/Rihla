import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app


@pytest.fixture(autouse=True)
def clean_environment(monkeypatch: pytest.MonkeyPatch, tmp_path) -> None:
    # Each test counts its own regenerations, never the developer's real file.
    monkeypatch.setenv("REGENERATION_LIMIT_DB", str(tmp_path / "regenerations.sqlite3"))
    for variable in (
        "APP_ENV",
        "CORS_ORIGINS",
        "SUPABASE_URL",
        "SUPABASE_PUBLISHABLE_KEY",
        "LOGIN_LIMIT_DB",
    ):
        monkeypatch.delenv(variable, raising=False)


@pytest.fixture
def client() -> TestClient:
    settings = Settings(_env_file=None, app_env="test")
    return TestClient(create_app(settings))


@pytest.fixture(autouse=True)
def fixed_flight_today(monkeypatch):
    """Sample trips use fixed 2026 dates; keep them in the future for flight checks."""
    from datetime import date

    from app.services import flight_refresh

    monkeypatch.setattr(flight_refresh, "today", lambda: date(2026, 1, 1))
