from __future__ import annotations

import logging
import numpy as np
from faster_whisper import WhisperModel
from pydantic import BaseModel

logger = logging.getLogger(__name__)


class Segment(BaseModel):
    start: float
    end: float
    text: str


class TranscribeResult(BaseModel):
    language: str
    text: str
    segments: list[Segment]


class TranscriptionService:
    def __init__(self) -> None:
        self._model: WhisperModel | None = None

    def load(self, model_size: str = "base", compute_type: str = "int8") -> None:
        logger.info(
            "Loading Whisper model: %s (compute_type=%s)", model_size, compute_type
        )
        self._model = WhisperModel(model_size, device="cpu", compute_type=compute_type)
        logger.info("Whisper model loaded successfully")

    def is_ready(self) -> bool:
        return self._model is not None

    def transcribe(
        self, audio_16k: np.ndarray, language: str | None = None
    ) -> TranscribeResult:
        if self._model is None:
            self.load()

        assert self._model is not None
        lang = None if language in (None, "", "auto") else language
        # faster-whisper accepts 1D float32 numpy array at 16kHz
        if audio_16k.dtype != np.float32:
            audio_16k = audio_16k.astype(np.float32)

        segments_gen, info = self._model.transcribe(
            audio_16k,
            language=lang,
            beam_size=1,
            condition_on_previous_text=False,
        )

        segments: list[Segment] = []
        text_parts: list[str] = []
        for s in segments_gen:
            clean_text = s.text.strip()
            if clean_text:
                segments.append(
                    Segment(
                        start=round(float(s.start), 2),
                        end=round(float(s.end), 2),
                        text=clean_text,
                    )
                )
                text_parts.append(clean_text)

        return TranscribeResult(
            language=info.language,
            text=" ".join(text_parts),
            segments=segments,
        )


transcription_service = TranscriptionService()
