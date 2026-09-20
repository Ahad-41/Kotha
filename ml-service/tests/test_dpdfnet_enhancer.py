import io

import numpy as np
import pytest
import soundfile as sf

from app.enhancers.dpdfnet import DpdfnetEnhancer

pytestmark = pytest.mark.parametrize("model_id", ["baseline", "dpdfnet2", "dpdfnet4"])


@pytest.fixture
def enhancer(model_id: str) -> DpdfnetEnhancer:
    return DpdfnetEnhancer(model_id)


@pytest.fixture
def noisy_audio(noisy_wav_bytes: bytes) -> tuple[np.ndarray, int]:
    audio, sample_rate = sf.read(io.BytesIO(noisy_wav_bytes), dtype="float32")
    return audio, sample_rate


def test_output_length_matches_input(
    enhancer: DpdfnetEnhancer, noisy_audio: tuple[np.ndarray, int]
) -> None:
    audio, sample_rate = noisy_audio

    enhanced = enhancer.enhance(audio)

    assert enhanced.shape == audio.shape
    assert enhancer.sample_rate == sample_rate


def test_output_has_no_nan_or_inf(
    enhancer: DpdfnetEnhancer, noisy_audio: tuple[np.ndarray, int]
) -> None:
    audio, _ = noisy_audio

    enhanced = enhancer.enhance(audio)

    assert np.isfinite(enhanced).all()


def test_strength_zero_returns_original(
    enhancer: DpdfnetEnhancer, noisy_audio: tuple[np.ndarray, int]
) -> None:
    audio, _ = noisy_audio

    result = enhancer.enhance(audio, strength=0.0)

    np.testing.assert_array_equal(result, audio)


def test_warm_up_records_avg_rtf(enhancer: DpdfnetEnhancer) -> None:
    enhancer.warm_up(seconds=0.5)

    info = enhancer.info()
    assert info.avg_rtf is not None
    assert info.avg_rtf > 0
