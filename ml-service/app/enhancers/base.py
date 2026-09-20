from typing import Protocol

import numpy as np
from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel


class ModelInfo(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    id: str
    label: str
    supports_streaming: bool
    avg_rtf: float | None = None
    params: int | None = None
    license: str | None = None
    is_default: bool = False


class Enhancer(Protocol):
    """Offline enhancement adapter, loaded once per model at startup.

    Streaming methods (new_stream/enhance_chunk, docs/02-DESIGN.md 5.2) are
    added when Phase 7 (live) needs them — no offline caller needs them yet.
    """

    name: str
    sample_rate: int
    supports_streaming: bool

    def enhance(
        self, wav: np.ndarray, strength: float = 1.0, attn_limit_db: float | None = None
    ) -> np.ndarray: ...

    def info(self) -> ModelInfo: ...
