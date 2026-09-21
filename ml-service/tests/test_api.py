import io

import pytest
import soundfile as sf
from fastapi.testclient import TestClient


def test_health_reports_loaded_models(client: TestClient) -> None:
    response = client.get("/health")

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert set(body["models"]) == {"baseline", "dpdfnet2", "dpdfnet4"}


def test_list_models_shape(client: TestClient) -> None:
    response = client.get("/v1/models")

    assert response.status_code == 200
    models = response.json()
    ids = {m["id"] for m in models}
    assert ids == {"baseline", "dpdfnet2", "dpdfnet4"}

    default_models = [m for m in models if m["isDefault"]]
    assert len(default_models) == 1
    assert default_models[0]["id"] == "dpdfnet2"

    from app.core.config import LIVE_MODELS

    for model in models:
        assert model["license"] == "Apache-2.0"
        # ADR-013: streaming support now reflects LIVE_MODELS (an operational
        # decision), not just architectural causality — dpdfnet4 is file-mode
        # only as of the Phase 0 VPS results.
        assert model["supportsStreaming"] is (model["id"] in LIVE_MODELS)
        assert isinstance(model["params"], int)


def test_enhance_returns_wav_with_matching_duration(
    client: TestClient, noisy_wav_bytes: bytes
) -> None:
    response = client.post(
        "/v1/enhance",
        files={"file": ("noisy.wav", noisy_wav_bytes, "audio/wav")},
        data={"model": "baseline", "strength": "1.0"},
    )

    assert response.status_code == 200
    assert response.headers["content-type"] == "audio/wav"
    assert float(response.headers["x-rtf"]) >= 0
    assert float(response.headers["x-audio-seconds"]) == pytest.approx(
        _expected_duration_seconds(noisy_wav_bytes)
    )

    enhanced_audio, enhanced_sr = sf.read(io.BytesIO(response.content))
    original_audio, original_sr = sf.read(io.BytesIO(noisy_wav_bytes))
    assert enhanced_sr == original_sr
    assert len(enhanced_audio) == len(original_audio)


def test_enhance_unknown_model_returns_404(
    client: TestClient, noisy_wav_bytes: bytes
) -> None:
    response = client.post(
        "/v1/enhance",
        files={"file": ("noisy.wav", noisy_wav_bytes, "audio/wav")},
        data={"model": "not-a-real-model"},
    )

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "MODEL_NOT_FOUND"


def test_enhance_bad_audio_returns_400(client: TestClient) -> None:
    response = client.post(
        "/v1/enhance",
        files={"file": ("bad.wav", b"not a real wav file", "audio/wav")},
        data={"model": "baseline"},
    )

    assert response.status_code == 400
    assert response.json()["error"]["code"] == "BAD_AUDIO"


def _expected_duration_seconds(wav_bytes: bytes) -> float:
    audio, sample_rate = sf.read(io.BytesIO(wav_bytes))
    return round(len(audio) / sample_rate, 3)
