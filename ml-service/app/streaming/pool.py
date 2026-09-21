from __future__ import annotations

import queue

from dpdfnet.stream import StreamEnhancer

from ..core.errors import MLServiceError


class StreamEnhancerPool:
    """A fixed set of pre-built `StreamEnhancer`s for one model id.

    `StreamEnhancer.__init__` resolves the model and builds its own ONNX
    session — it does not accept a pre-built session, so it can't reuse
    `DpdfnetEnhancer`'s. Building one per live connection would pay that
    session-construction cost on every `live.start`, which breaks the "load
    models once at startup" rule. Instead we build `size` instances up front
    and hand them out: `checkout()` resets (not rebuilds) an idle instance so
    each connection still gets an isolated RNN state, and `checkin()` returns
    it to the pool when the connection ends.
    """

    def __init__(self, model_id: str, size: int) -> None:
        self.model_id = model_id
        self._available: queue.Queue[StreamEnhancer] = queue.Queue()
        for _ in range(size):
            self._available.put(StreamEnhancer(model=model_id))

    def checkout(self, timeout_s: float = 2.0) -> StreamEnhancer:
        try:
            enhancer = self._available.get(timeout=timeout_s)
        except queue.Empty as exc:
            raise MLServiceError(
                "INTERNAL", f"No free live stream slot for model {self.model_id}", 503
            ) from exc
        enhancer.reset()
        return enhancer

    def checkin(self, enhancer: StreamEnhancer) -> None:
        self._available.put(enhancer)


class StreamPoolRegistry:
    def __init__(self) -> None:
        self._pools: dict[str, StreamEnhancerPool] = {}

    def load_all(self, live_models: list[str], size_per_model: int) -> None:
        for model_id in live_models:
            self._pools[model_id] = StreamEnhancerPool(model_id, size_per_model)

    def get(self, model_id: str) -> StreamEnhancerPool | None:
        return self._pools.get(model_id)


stream_pool_registry = StreamPoolRegistry()
