"""Benchmark DPDFNet offline RTF and streaming per-hop latency (Phase 0, docs/06-ML-PLAN.md A5).

Usage:
    python ml-training/bench/bench_dpdfnet.py --wav ml-training/samples/n10.wav
    python ml-training/bench/bench_dpdfnet.py --wav ml-training/samples/n10.wav --models baseline,dpdfnet4
    python ml-training/bench/bench_dpdfnet.py --wav ml-training/samples/n10.wav --parallel 3
"""

from __future__ import annotations

import argparse
import multiprocessing as mp
import statistics
import time
from pathlib import Path

import dpdfnet
import numpy as np
import soundfile as sf
from dpdfnet.stream import StreamEnhancer

DEFAULT_MODELS = ["baseline", "dpdfnet2", "dpdfnet4"]
NATIVE_SAMPLE_RATE = 16000
HOP_MS_DEFAULT = 10


def load_wav(path: Path) -> tuple[np.ndarray, int]:
    audio, sample_rate = sf.read(str(path), dtype="float32", always_2d=False)
    if audio.ndim > 1:
        audio = audio.mean(axis=1)
    if sample_rate != NATIVE_SAMPLE_RATE:
        print(
            f"warning: {path} is {sample_rate} Hz, not {NATIVE_SAMPLE_RATE} Hz "
            "(dpdfnet resamples internally, but bench numbers assume 16 kHz input)"
        )
    return audio.astype(np.float32), sample_rate


def bench_offline(
    audio: np.ndarray,
    sample_rate: int,
    model: str,
    runs: int,
    warmup: int,
    attn_limit_db: float | None,
) -> dict:
    for _ in range(warmup):
        dpdfnet.enhance(audio, sample_rate, model=model, attn_limit_db=attn_limit_db)

    durations_s = []
    for _ in range(runs):
        start = time.perf_counter()
        dpdfnet.enhance(audio, sample_rate, model=model, attn_limit_db=attn_limit_db)
        durations_s.append(time.perf_counter() - start)

    audio_seconds = len(audio) / sample_rate
    median_s = statistics.median(durations_s)
    return {"audio_seconds": audio_seconds, "median_s": median_s, "rtf": median_s / audio_seconds}


def _percentile(sorted_values: list[float], pct: float) -> float:
    if not sorted_values:
        return 0.0
    idx = min(len(sorted_values) - 1, round(pct / 100 * (len(sorted_values) - 1)))
    return sorted_values[idx]


def bench_streaming(audio: np.ndarray, sample_rate: int, model: str, hop_ms: int) -> dict:
    hop_samples = int(sample_rate * hop_ms / 1000)
    enhancer = StreamEnhancer(model=model)
    hop_times_ms: list[float] = []

    for start in range(0, len(audio), hop_samples):
        chunk = audio[start : start + hop_samples]
        if len(chunk) < hop_samples:
            chunk = np.pad(chunk, (0, hop_samples - len(chunk)))
        t0 = time.perf_counter()
        enhancer.process(chunk, sample_rate=sample_rate)
        hop_times_ms.append((time.perf_counter() - t0) * 1000)

    enhancer.flush()
    enhancer.reset()

    hop_times_ms.sort()
    return {
        "mean_ms": statistics.mean(hop_times_ms),
        "p95_ms": _percentile(hop_times_ms, 95),
        "p99_ms": _percentile(hop_times_ms, 99),
        "max_ms": max(hop_times_ms),
    }


def _parallel_worker(wav_path: str, model: str, runs: int, warmup: int) -> float:
    audio, sample_rate = load_wav(Path(wav_path))
    result = bench_offline(audio, sample_rate, model, runs, warmup, None)
    return result["rtf"]


def bench_parallel(wav_path: Path, model: str, workers: int, runs: int, warmup: int) -> list[float]:
    with mp.Pool(workers) as pool:
        args = [(str(wav_path), model, runs, warmup)] * workers
        return pool.starmap(_parallel_worker, args)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--wav", required=True, type=Path, help="16 kHz mono wav file to benchmark")
    parser.add_argument("--models", default=",".join(DEFAULT_MODELS), help="Comma-separated model ids")
    parser.add_argument("--runs", type=int, default=5, help="Timed runs per model (median is reported)")
    parser.add_argument("--warmup", type=int, default=1, help="Warm-up runs before timing")
    parser.add_argument("--hop-ms", type=int, default=HOP_MS_DEFAULT, help="Streaming hop size in ms")
    parser.add_argument("--attn-limit-db", type=float, default=None, help="Offline-only attenuation limit")
    parser.add_argument(
        "--parallel", type=int, default=0, help="Also run N parallel offline benchmarks to see RTF growth under load"
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    audio, sample_rate = load_wav(args.wav)
    audio_seconds = len(audio) / sample_rate
    models = [m.strip() for m in args.models.split(",") if m.strip()]

    print(f"File: {args.wav}  duration: {audio_seconds:.2f}s  sample_rate: {sample_rate} Hz\n")

    for model in models:
        offline = bench_offline(audio, sample_rate, model, args.runs, args.warmup, args.attn_limit_db)
        streaming = bench_streaming(audio, sample_rate, model, args.hop_ms)

        print(f"== {model} ==")
        print(
            f"  offline RTF          : {offline['rtf']:.3f}"
            f"  (median of {args.runs} runs, {offline['median_s'] * 1000:.1f} ms for {offline['audio_seconds']:.1f}s audio)"
        )
        print(
            f"  streaming {args.hop_ms} ms hop  : mean {streaming['mean_ms']:.2f} ms"
            f"  p95 {streaming['p95_ms']:.2f} ms  p99 {streaming['p99_ms']:.2f} ms  max {streaming['max_ms']:.2f} ms"
        )

        if args.parallel and args.parallel > 1:
            rtfs = bench_parallel(args.wav, model, args.parallel, args.runs, args.warmup)
            print(f"  parallel x{args.parallel} RTF       : {', '.join(f'{r:.3f}' for r in rtfs)}  (each process, same wav)")
        print()


if __name__ == "__main__":
    main()
