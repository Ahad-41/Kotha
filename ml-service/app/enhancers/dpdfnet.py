from __future__ import annotations

import time

import numpy as np
from dpdfnet.api import (
    _enhance_with_runtime,
)  # noqa: SLF001 -- no public "pre-loaded session" API yet
from dpdfnet.models import resolve_model
from dpdfnet.onnx_backend import RuntimeModel, build_runtime_model

from .base import ModelInfo

# Params + license from docs/06-ML-PLAN.md A2 (the `dpdfnet` package doesn't expose these).
_STATIC_INFO: dict[str, dict[str, object]] = {
    "baseline": {"label": "Fastest (fallback)", "params": 2_310_000},
    "dpdfnet2": {"label": "Balanced", "params": 2_490_000},
    "dpdfnet4": {"label": "Higher quality", "params": 2_840_000},
}


class DpdfnetEnhancer:
    """One DPDFNet ONNX variant. The ONNX session is built once in __init__
    and reused for every request (hard rule: load once, never per request).
    """

    supports_streaming = True

    def __init__(self, model_id: str, is_default: bool = False) -> None:
        resolved = resolve_model(model=model_id, auto_download=True)
        self.name = model_id
        self.sample_rate = resolved.info.sample_rate
        self._runtime: RuntimeModel = build_runtime_model(resolved.onnx_path)
        self._is_default = is_default
        self._avg_rtf: float | None = None

    def warm_up(self, seconds: float = 1.0) -> None:
        """Run one throwaway inference (JIT/allocator warm-up) and record a rough avg RTF."""
        silence = np.zeros(int(self.sample_rate * seconds), dtype=np.float32)
        start = time.perf_counter()
        self.enhance(silence)
        elapsed = time.perf_counter() - start
        self._avg_rtf = round(elapsed / seconds, 3)

    def enhance(
        self, wav: np.ndarray, strength: float = 1.0, attn_limit_db: float | None = None
    ) -> np.ndarray:
        enhanced = _enhance_with_runtime(
            wav,
            self.sample_rate,
            runtime=self._runtime,
            model_sample_rate=self.sample_rate,
            attn_limit_db=attn_limit_db,
        )
        if strength >= 1.0:
            return enhanced
        if strength <= 0.0:
            return wav
        return (strength * enhanced + (1.0 - strength) * wav).astype(np.float32)

    def info(self) -> ModelInfo:
        meta = _STATIC_INFO[self.name]
        return ModelInfo(
            id=self.name,
            label=str(meta["label"]),
            supports_streaming=self.supports_streaming,
            avg_rtf=self._avg_rtf,
            params=int(meta["params"]),
            license="Apache-2.0",
            is_default=self._is_default,
        )
