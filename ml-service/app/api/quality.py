from __future__ import annotations

import soundfile as sf
from fastapi import APIRouter, Depends, File, UploadFile
from pydantic import BaseModel

from ..audio.io import read_wav, resample_to_16k
from ..audio.quality import classify_noise_type, estimate_dnsmos, estimate_snr_db
from ..core.errors import MLServiceError
from ..core.security import verify_internal_key

router = APIRouter()


class DnsMosScores(BaseModel):
    sig: float
    bak: float
    ovr: float


class AudioQualityMetrics(BaseModel):
    dnsmos: DnsMosScores
    snrDb: float


class QualityReportResponse(BaseModel):
    before: AudioQualityMetrics
    after: AudioQualityMetrics | None = None
    noiseType: str


@router.post(
    "/v1/quality",
    response_model=QualityReportResponse,
    dependencies=[Depends(verify_internal_key)],
)
async def evaluate_quality(
    before: UploadFile = File(...),
    after: UploadFile | None = File(None),
) -> QualityReportResponse:
    before_data = await before.read()
    try:
        b_audio, b_sr = read_wav(before_data)
    except sf.LibsndfileError as exc:
        raise MLServiceError(
            "BAD_AUDIO", f"Could not read before audio: {exc}", 400
        ) from exc

    b_16k = resample_to_16k(b_audio, b_sr)
    b_snr = estimate_snr_db(b_16k)
    b_mos = estimate_dnsmos(b_16k, is_enhanced=False)
    noise_type = classify_noise_type(b_16k)

    before_metrics = AudioQualityMetrics(
        dnsmos=DnsMosScores(**b_mos),
        snrDb=b_snr,
    )

    after_metrics: AudioQualityMetrics | None = None
    if after is not None:
        after_data = await after.read()
        try:
            a_audio, a_sr = read_wav(after_data)
            a_16k = resample_to_16k(a_audio, a_sr)
            a_snr = estimate_snr_db(a_16k)
            a_mos = estimate_dnsmos(a_16k, is_enhanced=True)
            after_metrics = AudioQualityMetrics(
                dnsmos=DnsMosScores(**a_mos),
                snrDb=a_snr,
            )
        except Exception:
            after_metrics = None

    return QualityReportResponse(
        before=before_metrics,
        after=after_metrics,
        noiseType=noise_type,
    )
