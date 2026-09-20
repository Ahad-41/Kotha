# Phase 0 - DPDFNet feasibility check

Step-by-step commands for `docs/05-ROADMAP.md` Phase 0. Background and the "why" is in `docs/06-ML-PLAN.md` section A. Do this once on your **dev machine**, then repeat the whole thing on the **VPS** — the VPS numbers are what decide the final model variant (ADR-013 in `docs/07-DECISIONS.md`).

## 0. One-time setup

```bash
conda create -n dpdfnet python=3.11   # already done on this machine
conda activate dpdfnet
pip install dpdfnet soundfile
```

Check it worked:

```bash
dpdfnet --version
dpdfnet models          # shows which models are cached locally
```

## 1. Record a noisy sample

Record **35-40 seconds** of your own speech (Bangla and/or English) in a noisy place — fan, street, market. Phone voice memo is fine. Save it anywhere, e.g. as `my_rec.m4a` in the repo root.

## 2. Cut the 3 fixed test clips

```bash
ml-training/make_samples.sh my_rec.m4a
```

This writes `ml-training/samples/n05.wav`, `n10.wav`, `n30.wav` — all 16 kHz mono PCM16 (converted with ffmpeg). These files are gitignored on purpose (personal recordings); record fresh ones on the VPS too.

If the first few seconds are silence/mic fumbling, skip them:

```bash
ml-training/make_samples.sh my_rec.m4a 5   # start cutting 5s in
```

## 3. Download the models (first run only)

```bash
dpdfnet download baseline
dpdfnet download dpdfnet2
dpdfnet download dpdfnet4
```

Already cached on this machine — `dpdfnet models` shows `Cached: yes` for all three.

## 4. Listen — noise removal, naturalness, cut-off words

```bash
dpdfnet enhance ml-training/samples/n30.wav ml-training/out_dev/n30_baseline.wav --model baseline
dpdfnet enhance ml-training/samples/n30.wav ml-training/out_dev/n30_dpdfnet2.wav --model dpdfnet2
dpdfnet enhance ml-training/samples/n30.wav ml-training/out_dev/n30_dpdfnet4.wav --model dpdfnet4

# try a stronger offline-only attenuation limit
dpdfnet enhance ml-training/samples/n30.wav ml-training/out_dev/n30_dpdfnet2_attn12.wav --model dpdfnet2 --attn-limit-db 12
```

Listen to all of them (headphones, at least 3 people if possible). Score 1-5 each for: noise removal, voice naturalness, Bangla intelligibility, cut-off words. Write the scores into `docs/06-ML-PLAN.md` A5's results table.

## 5. Measure speed (RTF + streaming hop time)

```bash
python ml-training/bench/bench_dpdfnet.py --wav ml-training/samples/n10.wav
python ml-training/bench/bench_dpdfnet.py --wav ml-training/samples/n30.wav
```

Options:
- `--models baseline,dpdfnet2` — only benchmark specific models (default: all three)
- `--runs 5 --warmup 1` — median of N timed runs after warm-up runs (default: 5 and 1)
- `--hop-ms 10` — streaming hop size for the per-hop latency measurement
- `--attn-limit-db 12` — apply an attenuation limit to the **offline** benchmark only (per the hard rule: `attn_limit_db` is offline-only)
- `--parallel 3` — also run N copies of the offline benchmark at once, to see how RTF grows under load (do this on the VPS)

Example:

```bash
python ml-training/bench/bench_dpdfnet.py --wav ml-training/samples/n10.wav --parallel 3
```

Record for each model: offline RTF (10s and 30s clips), streaming hop mean/p95/p99, and the parallel-x2/x3 RTF — into the `docs/06-ML-PLAN.md` A5 table.

## 6. Repeat on the VPS

SSH into the VPS, note `nproc` and `free -h`, then repeat steps 0-5 there. The **VPS** numbers are the ones that decide the default variant (rule: offline RTF <= 0.5 and streaming p99 < 5 ms per hop — otherwise move down one variant).

## 7. Record the decision

Fill in `docs/06-ML-PLAN.md` A6 (default variant, fast fallback, live-capable variant(s), `MAX_AUDIO_SECONDS`, worker concurrency) and update ADR-013 in `docs/07-DECISIONS.md` with the measured numbers.
