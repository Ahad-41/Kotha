from __future__ import annotations

import numpy as np

from ..core.config import SUPPORTED_MODELS
from .base import ModelInfo
from .dpdfnet import DpdfnetEnhancer


class EnhancerRegistry:
    def __init__(self) -> None:
        self._enhancers: dict[str, DpdfnetEnhancer] = {}

    def load_all(self, default_model: str) -> None:
        for model_id in SUPPORTED_MODELS:
            enhancer = DpdfnetEnhancer(model_id, is_default=(model_id == default_model))
            self._enhancers[model_id] = enhancer

        # The first ONNX Runtime session.run() call in the whole process pays a
        # one-time thread-pool/allocator warm-up cost. Absorb that here so the
        # per-model avg_rtf measured below is comparable across all models.
        first_enhancer = next(iter(self._enhancers.values()))
        first_enhancer.enhance(np.zeros(first_enhancer.sample_rate, dtype=np.float32))

        for enhancer in self._enhancers.values():
            enhancer.warm_up()

    def get(self, model_id: str) -> DpdfnetEnhancer | None:
        return self._enhancers.get(model_id)

    def list_models(self) -> list[ModelInfo]:
        return [enhancer.info() for enhancer in self._enhancers.values()]

    def is_ready(self) -> bool:
        return len(self._enhancers) == len(SUPPORTED_MODELS)


registry = EnhancerRegistry()
