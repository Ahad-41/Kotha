from __future__ import annotations

import soundfile as sf
from fastapi import APIRouter, Depends, File, Form, UploadFile
from pydantic import BaseModel

from ..audio.io import read_wav, resample_to_16k
from ..core.errors import MLServiceError
from ..core.security import verify_internal_key
from ..transcription.service import Segment, TranscribeResult, transcription_service

router = APIRouter()


@router.post(
    "/v1/transcribe",
    response_model=TranscribeResult,
    dependencies=[Depends(verify_internal_key)],
)
async def transcribe_audio(
    file: UploadFile = File(...),
    language: str | None = Form(None),
) -> TranscribeResult:
    data = await file.read()
    try:
        audio, sample_rate = read_wav(data)
    except sf.LibsndfileError as exc:
        raise MLServiceError(
            "BAD_AUDIO", f"Could not read audio file: {exc}", 400
        ) from exc

    if audio.size == 0:
        raise MLServiceError("BAD_AUDIO", "Audio file is empty", 400)

    audio_16k = resample_to_16k(audio, sample_rate)

    try:
        result = transcription_service.transcribe(audio_16k, language=language)
        return result
    except Exception as exc:
        raise MLServiceError(
            "TRANSCRIBE_FAILED", f"Transcription failed: {exc}", 500
        ) from exc
