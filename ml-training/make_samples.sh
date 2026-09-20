#!/usr/bin/env bash
# Cut a raw recording into the 3 fixed-duration clips used for Phase 0
# (docs/06-ML-PLAN.md A5): n05.wav, n10.wav, n30.wav — all 16 kHz mono PCM16.
#
# Usage:
#   ml-training/make_samples.sh <input-recording> [start-seconds]
#
# Example:
#   ml-training/make_samples.sh my_rec.m4a
#   ml-training/make_samples.sh my_rec.m4a 5   # skip the first 5s (e.g. mic fumbling)

set -euo pipefail

if [ $# -lt 1 ]; then
  echo "Usage: $0 <input-recording> [start-seconds]" >&2
  exit 1
fi

INPUT="$1"
START="${2:-0}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT_DIR="$SCRIPT_DIR/samples"

if [ ! -f "$INPUT" ]; then
  echo "Input file not found: $INPUT" >&2
  exit 1
fi

command -v ffmpeg >/dev/null || { echo "ffmpeg not found on PATH" >&2; exit 1; }

mkdir -p "$OUT_DIR"

FULL="$OUT_DIR/full.wav"
echo "Converting $INPUT to 16 kHz mono wav..."
ffmpeg -y -loglevel error -i "$INPUT" -ac 1 -ar 16000 -sample_fmt s16 "$FULL"

DURATION=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$FULL")
echo "Full clip duration: ${DURATION}s (starting cuts at ${START}s)"

for LEN in 5 10 30; do
  OUT="$OUT_DIR/n$(printf '%02d' "$LEN").wav"
  ffmpeg -y -loglevel error -ss "$START" -i "$FULL" -t "$LEN" -ac 1 -ar 16000 -sample_fmt s16 "$OUT"
  echo "Wrote $OUT"
done

echo "Done. Samples are in $OUT_DIR/ (n05.wav, n10.wav, n30.wav)."
echo "Note: these are gitignored — record fresh ones on the VPS too."
