from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import app

FIXTURES_DIR = Path(__file__).parent / "fixtures"


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def noisy_wav_bytes() -> bytes:
    return (FIXTURES_DIR / "noisy_1s.wav").read_bytes()
