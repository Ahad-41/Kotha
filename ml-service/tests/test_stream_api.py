from __future__ import annotations

import io

import numpy as np
import pytest
import soundfile as sf
from fastapi.testclient import TestClient

from app.audio.pcm import float32_to_pcm16_bytes, pcm16_bytes_to_float32

CHUNK_MS = 20


def _pcm16_chunks(
    wav_bytes: bytes, chunk_ms: int = CHUNK_MS
) -> tuple[list[bytes], int]:
    audio, sample_rate = sf.read(
        io.BytesIO(wav_bytes), dtype="float32", always_2d=False
    )
    chunk_samples = int(sample_rate * chunk_ms / 1000)
    chunks = [
        float32_to_pcm16_bytes(audio[start : start + chunk_samples])
        for start in range(0, len(audio), chunk_samples)
    ]
    return chunks, sample_rate


def _drain_until_stats(ws) -> tuple[list[bytes], dict]:
    """Receive messages until (and including) the next JSON stats message."""
    audio_frames: list[bytes] = []
    while True:
        message = ws.receive()
        if message.get("bytes") is not None:
            audio_frames.append(message["bytes"])
        elif message.get("text") is not None:
            import json

            return audio_frames, json.loads(message["text"])


def test_unknown_model_returns_error_and_closes(client: TestClient) -> None:
    with client.websocket_connect("/v1/stream?model=not-a-real-model") as ws:
        payload = ws.receive_json()
        assert payload["error"]["code"] == "MODEL_NOT_FOUND"


def test_dpdfnet4_is_file_mode_only_not_live(client: TestClient) -> None:
    """ADR-013 (PROJECT.md §7): Phase 0 VPS numbers showed dpdfnet4's
    parallel-load RTF (~0.95) leaves almost no headroom on a 2-vCPU box, so
    it was dropped from LIVE_MODELS. It's still valid for offline /v1/enhance."""
    with client.websocket_connect("/v1/stream?model=dpdfnet4") as ws:
        payload = ws.receive_json()
        assert payload["error"]["code"] == "MODEL_NOT_FOUND"


def test_bad_sample_rate_returns_error(client: TestClient) -> None:
    with client.websocket_connect("/v1/stream?model=baseline") as ws:
        ws.send_json({"sampleRate": 8000})
        payload = ws.receive_json()
        assert payload["error"]["code"] == "BAD_AUDIO"


def test_odd_length_frame_recovers_and_keeps_connection_open(
    client: TestClient, noisy_wav_bytes: bytes, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("app.api.stream.STATS_INTERVAL_S", 0.0)
    chunks, _sample_rate = _pcm16_chunks(noisy_wav_bytes)

    with client.websocket_connect("/v1/stream?model=baseline") as ws:
        ws.send_json({"sampleRate": 16000})

        ws.send_bytes(b"\x00")  # odd-length -> BAD_AUDIO, connection must stay open
        payload = ws.receive_json()
        assert payload["error"]["code"] == "BAD_AUDIO"

        ws.send_bytes(chunks[0])
        _drain_until_stats(ws)  # would raise/hang if the connection had been dropped


def test_valid_stream_round_trip_returns_audio_and_stats(
    client: TestClient, noisy_wav_bytes: bytes, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("app.api.stream.STATS_INTERVAL_S", 0.0)
    chunks, sample_rate = _pcm16_chunks(noisy_wav_bytes)
    input_samples = sum(len(c) // 2 for c in chunks)

    output_samples = 0
    saw_stats = False
    with client.websocket_connect("/v1/stream?model=baseline") as ws:
        ws.send_json({"sampleRate": sample_rate})
        for chunk in chunks:
            ws.send_bytes(chunk)
            audio_frames, stats = _drain_until_stats(ws)
            assert stats["type"] == "stats"
            assert stats["latencyMs"] >= 0
            assert stats["rtf"] >= 0
            saw_stats = True
            for frame in audio_frames:
                assert len(frame) % 2 == 0
                output_samples += len(frame) // 2

    assert saw_stats
    # Causal streaming has a small fixed algorithmic delay (~1 window), so the
    # output is close to but not exactly the input length.
    assert abs(output_samples - input_samples) < sample_rate // 20  # within 50 ms


def test_pool_exhaustion_returns_error_until_a_slot_frees_up(
    client: TestClient,
) -> None:
    # live_pool_size defaults to 2 (app/core/config.py); hold both slots open.
    # Uses dpdfnet2 (not dpdfnet4): dpdfnet4 was dropped from LIVE_MODELS by
    # ADR-013's Phase 0 VPS results (PROJECT.md §6.A6) and no longer has
    # a live pool at all, which isn't what this test is exercising.
    with client.websocket_connect("/v1/stream?model=dpdfnet2") as ws_a:
        with client.websocket_connect("/v1/stream?model=dpdfnet2") as ws_b:
            with client.websocket_connect("/v1/stream?model=dpdfnet2") as ws_c:
                payload = ws_c.receive_json()
                assert payload["error"]["code"] == "INTERNAL"
            ws_b.send_json({"sampleRate": 16000})
            ws_a.send_json({"sampleRate": 16000})

    # Both slots have been returned to the pool; a new connection should succeed.
    with client.websocket_connect("/v1/stream?model=dpdfnet2") as ws_d:
        ws_d.send_json({"sampleRate": 16000})
        ws_d.send_bytes(float32_to_pcm16_bytes(np.zeros(320, dtype=np.float32)))


def test_streaming_output_is_consistent_with_offline_enhance(
    client: TestClient, noisy_wav_bytes: bytes, monkeypatch: pytest.MonkeyPatch
) -> None:
    """PROJECT.md §2: streaming and offline outputs should be highly
    correlated (same model, same audio) even though they are not bit-identical
    (different STFT centering/latency)."""
    monkeypatch.setattr("app.api.stream.STATS_INTERVAL_S", 0.0)
    chunks, sample_rate = _pcm16_chunks(noisy_wav_bytes)

    offline_response = client.post(
        "/v1/enhance",
        files={"file": ("noisy.wav", noisy_wav_bytes, "audio/wav")},
        data={"model": "baseline", "strength": "1.0"},
    )
    assert offline_response.status_code == 200
    offline_audio, _ = sf.read(io.BytesIO(offline_response.content), dtype="float32")

    stream_frames: list[bytes] = []
    with client.websocket_connect("/v1/stream?model=baseline") as ws:
        ws.send_json({"sampleRate": sample_rate})
        for chunk in chunks:
            ws.send_bytes(chunk)
            audio_frames, _stats = _drain_until_stats(ws)
            stream_frames.extend(audio_frames)

    stream_audio = pcm16_bytes_to_float32(b"".join(stream_frames))

    assert np.isfinite(stream_audio).all()
    assert _best_lag_correlation(offline_audio, stream_audio) > 0.8


def _best_lag_correlation(a: np.ndarray, b: np.ndarray) -> float:
    a = a - a.mean()
    b = b - b.mean()
    norm = np.linalg.norm(a) * np.linalg.norm(b)
    if norm == 0:
        return 0.0
    correlation = np.correlate(a, b, mode="full")
    return float(np.max(np.abs(correlation)) / norm)
