from __future__ import annotations

import numpy as np


def pcm16_bytes_to_float32(data: bytes) -> np.ndarray:
    """Decode a raw little-endian PCM16 mono frame into float32 samples in [-1, 1]."""
    if len(data) % 2 != 0:
        raise ValueError(f"PCM16 frame has an odd byte length: {len(data)}")
    ints = np.frombuffer(data, dtype="<i2")
    return (ints.astype(np.float32) / 32768.0).copy()


def float32_to_pcm16_bytes(audio: np.ndarray) -> bytes:
    """Encode float32 samples (expected roughly in [-1, 1]) as raw little-endian PCM16."""
    clipped = np.clip(audio, -1.0, 1.0)
    ints = (clipped * 32767.0).astype("<i2")
    return ints.tobytes()
