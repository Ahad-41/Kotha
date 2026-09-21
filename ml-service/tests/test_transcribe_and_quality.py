import io
import pytest
import soundfile as sf
from fastapi.testclient import TestClient


def test_quality_endpoint_returns_metrics(
    client: TestClient, noisy_wav_bytes: bytes
) -> None:
    response = client.post(
        "/v1/quality",
        files={
            "before": ("noisy.wav", noisy_wav_bytes, "audio/wav"),
            "after": ("clean.wav", noisy_wav_bytes, "audio/wav"),
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert "before" in body
    assert "after" in body
    assert "noiseType" in body
    assert body["before"]["dnsmos"]["ovr"] >= 1.0
    assert body["after"]["dnsmos"]["ovr"] >= 1.0


def test_transcribe_endpoint(client: TestClient, noisy_wav_bytes: bytes) -> None:
    response = client.post(
        "/v1/transcribe",
        files={"file": ("noisy.wav", noisy_wav_bytes, "audio/wav")},
        data={"language": "en"},
    )

    assert response.status_code == 200
    body = response.json()
    assert "language" in body
    assert "text" in body
    assert "segments" in body
    assert isinstance(body["segments"], list)
