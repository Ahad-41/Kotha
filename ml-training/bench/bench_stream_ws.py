"""Phase 7 spike: real-network /v1/stream latency and RTF (docs/05-ROADMAP.md Phase 7).

Unlike bench_dpdfnet.py's bench_streaming() (which times the bare
StreamEnhancer in-process, no network), this drives the actual running
ml-service over a real WebSocket connection, pacing sends like a real
microphone so the measured latency includes network + serialization +
FastAPI overhead, not just model compute.

Usage:
    uvicorn app.main:app --port 8000   # in ml-service/, separate terminal
    python ml-training/bench/bench_stream_ws.py --wav ml-training/samples/n10.wav
    python ml-training/bench/bench_stream_ws.py --wav ml-training/samples/n10.wav --model baseline --concurrent 3
"""

from __future__ import annotations

import argparse
import asyncio
import contextlib
import json
import statistics
import time
from pathlib import Path
from urllib.parse import urlencode

import numpy as np
import websockets

from bench_dpdfnet import (
    _percentile,
    load_wav,
)  # noqa: E402 -- sibling script, not a package

CHUNK_MS_DEFAULT = 20


def _float32_to_pcm16_bytes(audio: np.ndarray) -> bytes:
    clipped = np.clip(audio, -1.0, 1.0)
    return (clipped * 32767.0).astype("<i2").tobytes()


def _interpolate_latency_ms(
    sent_events: list[tuple[int, float]], recv_events: list[tuple[int, float]]
) -> list[float]:
    """For each received position, find the smallest sent position at or past
    it and use its send time — a conservative (upper-bound) per-sample
    latency estimate, safe for a pass/fail gate. Message boundaries on the
    wire don't line up 1:1 with input chunks (process() can emit 0, 1, or 2
    hops per call), so pairing by message index would be wrong.
    """
    latencies: list[float] = []
    send_idx = 0
    for recv_pos, t_recv in recv_events:
        while send_idx < len(sent_events) - 1 and sent_events[send_idx][0] < recv_pos:
            send_idx += 1
        t_send = sent_events[send_idx][1]
        latencies.append((t_recv - t_send) * 1000)
    return latencies


async def run_stream_bench(
    host: str, model: str, wav_path: Path, chunk_ms: int = CHUNK_MS_DEFAULT
) -> dict:
    audio, sample_rate = load_wav(wav_path)
    chunk_samples = int(sample_rate * chunk_ms / 1000)

    sent_events: list[tuple[int, float]] = []
    recv_events: list[tuple[int, float]] = []
    stats_msgs: list[dict] = []

    url = f"ws://{host}/v1/stream?{urlencode({'model': model})}"
    async with websockets.connect(url, max_size=None) as ws:
        await ws.send(json.dumps({"sampleRate": sample_rate}))

        async def reader() -> None:
            recv_total = 0
            async for message in ws:
                if isinstance(message, (bytes, bytearray)):
                    recv_total += len(message) // 2
                    recv_events.append((recv_total, time.perf_counter()))
                else:
                    parsed = json.loads(message)
                    if "error" in parsed:
                        raise RuntimeError(f"ml-service error: {parsed['error']}")
                    stats_msgs.append(parsed)

        reader_task = asyncio.create_task(reader())
        start = time.perf_counter()
        sent_total = 0
        for i in range(0, len(audio), chunk_samples):
            chunk = audio[i : i + chunk_samples]
            await ws.send(_float32_to_pcm16_bytes(chunk))
            sent_total += len(chunk)
            sent_events.append((sent_total, time.perf_counter()))
            target = start + sent_total / sample_rate  # pace like a real mic
            await asyncio.sleep(max(0.0, target - time.perf_counter()))

        await asyncio.sleep(0.5)  # grace period to drain the flush() tail
        reader_task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await reader_task

    latencies_ms = _interpolate_latency_ms(sent_events, recv_events)
    recv_total = recv_events[-1][0] if recv_events else 0
    audio_seconds = len(audio) / sample_rate
    total_processing_s = sum(m["latencyMs"] for m in stats_msgs) / 1000

    latencies_ms.sort()
    return {
        "model": model,
        "audio_seconds": audio_seconds,
        "chunk_ms": chunk_ms,
        "sent_samples": sent_total,
        "recv_samples": recv_total,
        "latency_mean_ms": statistics.mean(latencies_ms) if latencies_ms else 0.0,
        "latency_p50_ms": _percentile(latencies_ms, 50),
        "latency_p99_ms": _percentile(latencies_ms, 99),
        "latency_max_ms": max(latencies_ms) if latencies_ms else 0.0,
        "rtf": total_processing_s / audio_seconds if audio_seconds > 0 else 0.0,
    }


async def run_concurrent(
    host: str, model: str, wav_path: Path, chunk_ms: int, concurrent: int
) -> list[dict]:
    return await asyncio.gather(
        *(run_stream_bench(host, model, wav_path, chunk_ms) for _ in range(concurrent))
    )


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--wav", required=True, type=Path, help="16 kHz mono wav file")
    parser.add_argument(
        "--models",
        default="baseline,dpdfnet2,dpdfnet4",
        help="Comma-separated model ids",
    )
    parser.add_argument("--host", default="localhost:8000", help="ml-service host:port")
    parser.add_argument("--chunk-ms", type=int, default=CHUNK_MS_DEFAULT)
    parser.add_argument(
        "--concurrent", type=int, default=1, help="Run N simultaneous streams per model"
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    models = [m.strip() for m in args.models.split(",") if m.strip()]

    for model in models:
        results = asyncio.run(
            run_concurrent(args.host, model, args.wav, args.chunk_ms, args.concurrent)
        )
        print(f"== {model} (concurrent={args.concurrent}) ==")
        for i, r in enumerate(results):
            print(
                f"  [{i}] audio {r['audio_seconds']:.2f}s  RTF {r['rtf']:.3f}  "
                f"latency mean {r['latency_mean_ms']:.1f}ms  "
                f"p50 {r['latency_p50_ms']:.1f}ms  p99 {r['latency_p99_ms']:.1f}ms  "
                f"max {r['latency_max_ms']:.1f}ms  "
                f"sent {r['sent_samples']} recv {r['recv_samples']}"
            )
        print()


if __name__ == "__main__":
    main()
