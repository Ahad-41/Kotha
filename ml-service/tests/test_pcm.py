import numpy as np
import pytest

from app.audio.pcm import float32_to_pcm16_bytes, pcm16_bytes_to_float32


def test_round_trip_preserves_values_within_quantization() -> None:
    original = np.array([-1.0, -0.5, 0.0, 0.5, 1.0], dtype=np.float32)

    decoded = pcm16_bytes_to_float32(float32_to_pcm16_bytes(original))

    np.testing.assert_allclose(decoded, original, atol=1.0 / 32768.0 * 2)


def test_pcm16_bytes_to_float32_rejects_odd_length() -> None:
    with pytest.raises(ValueError):
        pcm16_bytes_to_float32(b"\x00\x01\x02")


def test_float32_to_pcm16_bytes_clips_out_of_range_values() -> None:
    out_of_range = np.array([-2.0, 2.0], dtype=np.float32)

    encoded = float32_to_pcm16_bytes(out_of_range)
    decoded = pcm16_bytes_to_float32(encoded)

    assert decoded[0] == pytest.approx(-1.0, abs=1e-3)
    assert decoded[1] == pytest.approx(1.0, abs=1e-3)
