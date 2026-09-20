from __future__ import annotations

import time

import soundfile as sf
from fastapi import APIRouter, Depends, File, Form, UploadFile
from fastapi.responses import Response

from ..audio.io import read_wav, resample_to_16k, write_wav
from ..core.errors import MLServiceError
from ..core.security import verify_internal_key
from ..enhancers.registry import registry

router = APIRouter()


@router.post("/v1/enhance", dependencies=[Depends(verify_internal_key)])
async def enhance(
    file: UploadFile = File(...),
    model: str = Form(...),
    strength: float = Form(1.0),
    attn_limit_db: float | None = Form(None),
) -> Response:
    enhancer = registry.get(model)
    if enhancer is None:
        raise MLServiceError("MODEL_NOT_FOUND", f"Unknown model: {model}", 404)

    data = await file.read()
    try:
        audio, sample_rate = read_wav(data)
    except sf.LibsndfileError as exc:
        raise MLServiceError(
            "BAD_AUDIO", f"Could not read audio file: {exc}", 400
        ) from exc

    if audio.size == 0:
        raise MLServiceError("BAD_AUDIO", "Audio file is empty", 400)

    audio = resample_to_16k(audio, sample_rate)
    audio_seconds = len(audio) / enhancer.sample_rate

    start = time.perf_counter()
    enhanced = enhancer.enhance(audio, strength=strength, attn_limit_db=attn_limit_db)
    processing_ms = (time.perf_counter() - start) * 1000

    wav_bytes = write_wav(enhanced, enhancer.sample_rate)
    rtf = (processing_ms / 1000) / audio_seconds if audio_seconds > 0 else 0.0

    return Response(
        content=wav_bytes,
        media_type="audio/wav",
        headers={
            "X-Processing-Ms": f"{processing_ms:.1f}",
            "X-Audio-Seconds": f"{audio_seconds:.3f}",
            "X-RTF": f"{rtf:.3f}",
        },
    )
