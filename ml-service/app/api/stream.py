from __future__ import annotations

import asyncio
import contextlib
import time

import numpy as np
from fastapi import APIRouter, Depends, Query, WebSocket, WebSocketDisconnect

from ..audio.pcm import float32_to_pcm16_bytes, pcm16_bytes_to_float32
from ..core.errors import MLServiceError
from ..core.security import verify_internal_key
from ..streaming.pool import stream_pool_registry

router = APIRouter()

STATS_INTERVAL_S = 0.5
SUPPORTED_STREAM_SAMPLE_RATE = 16000


class _StrengthBlender:
    """Blends the enhanced stream back toward the raw input by `strength`.

    `StreamEnhancer.process()` consumes and emits samples on a strict FIFO
    basis at a fixed 1:1 rate (only 16 kHz models are exposed here, so there
    is never a resample in between), so the oldest N buffered raw samples
    always correspond to the next N enhanced samples it returns.
    """

    def __init__(self, strength: float) -> None:
        self._strength = strength
        self._raw_buf = np.zeros(0, dtype=np.float32)

    def push_raw(self, chunk: np.ndarray) -> None:
        self._raw_buf = np.concatenate([self._raw_buf, chunk])

    def blend(self, enhanced: np.ndarray) -> np.ndarray:
        if enhanced.size == 0:
            return enhanced
        raw_slice = self._raw_buf[: enhanced.size]
        self._raw_buf = self._raw_buf[enhanced.size :]
        if self._strength >= 1.0:
            return enhanced
        if raw_slice.size < enhanced.size:
            raw_slice = np.pad(raw_slice, (0, enhanced.size - raw_slice.size))
        return (self._strength * enhanced + (1.0 - self._strength) * raw_slice).astype(
            np.float32
        )


@router.websocket("/v1/stream", dependencies=[Depends(verify_internal_key)])
async def stream(
    websocket: WebSocket,
    model: str = Query(...),
    strength: float = Query(1.0),
) -> None:
    await websocket.accept()

    pool = stream_pool_registry.get(model)
    if pool is None:
        await websocket.send_json(
            {
                "error": {
                    "code": "MODEL_NOT_FOUND",
                    "message": f"Unknown or non-live model: {model}",
                }
            }
        )
        await websocket.close(code=1008)
        return

    try:
        # pool.checkout() blocks the calling thread (queue.Queue.get with a
        # timeout) while waiting for a free slot on exhaustion; run it off the
        # event loop so one full pool doesn't stall every other connection.
        enhancer = await asyncio.to_thread(pool.checkout)
    except MLServiceError as exc:
        await websocket.send_json({"error": {"code": exc.code, "message": exc.message}})
        await websocket.close(code=1013)
        return

    blender = _StrengthBlender(strength)
    sample_rate = SUPPORTED_STREAM_SAMPLE_RATE
    last_stats_at = time.perf_counter()

    try:
        init = await websocket.receive_json()
        sample_rate = int(init.get("sampleRate", SUPPORTED_STREAM_SAMPLE_RATE))
        if sample_rate != SUPPORTED_STREAM_SAMPLE_RATE:
            await websocket.send_json(
                {
                    "error": {
                        "code": "BAD_AUDIO",
                        "message": "Only 16000 Hz is supported",
                    }
                }
            )
            await websocket.close(code=1008)
            return

        while True:
            message = await websocket.receive()
            if message["type"] == "websocket.disconnect":
                break
            data = message.get("bytes")
            if data is None:
                continue

            try:
                chunk = pcm16_bytes_to_float32(data)
            except ValueError as exc:
                await websocket.send_json(
                    {"error": {"code": "BAD_AUDIO", "message": str(exc)}}
                )
                continue

            blender.push_raw(chunk)

            # enhancer.process() is sync/CPU-bound (~1-2ms/hop on dev-machine
            # numbers, docs/06-ML-PLAN.md) and runs inline on the event loop.
            # bench_stream_ws.py --concurrent measures whether this needs
            # asyncio.to_thread() at real concurrency; not added speculatively.
            t0 = time.perf_counter()
            enhanced = enhancer.process(chunk, sample_rate=sample_rate)
            elapsed_s = time.perf_counter() - t0

            enhanced = blender.blend(enhanced)
            if enhanced.size > 0:
                await websocket.send_bytes(float32_to_pcm16_bytes(enhanced))

            chunk_seconds = len(chunk) / sample_rate
            rtf = elapsed_s / chunk_seconds if chunk_seconds > 0 else 0.0
            now = time.perf_counter()
            if now - last_stats_at >= STATS_INTERVAL_S:
                await websocket.send_json(
                    {
                        "type": "stats",
                        "latencyMs": round(elapsed_s * 1000, 2),
                        "rtf": round(rtf, 3),
                    }
                )
                last_stats_at = now
    except WebSocketDisconnect:
        pass
    except (
        Exception
    ) as exc:  # noqa: BLE001 -- report to the client best-effort, but always release the pool slot below
        with contextlib.suppress(Exception):
            await websocket.send_json(
                {"error": {"code": "INTERNAL", "message": str(exc)}}
            )
    finally:
        with contextlib.suppress(Exception):
            tail = blender.blend(enhancer.flush())
            if tail.size > 0:
                await websocket.send_bytes(float32_to_pcm16_bytes(tail))
        enhancer.reset()
        pool.checkin(enhancer)
