#!/usr/bin/env bash
# Install the built-in Vietnamese voices (VieNeu-TTS v3 Turbo, Apache-2.0) for Video Studio.
# Makes a Python venv in $VS_DATA_DIR/tools/vieneu (default ~/VideoStudio) and downloads the
# model once (~1 GB, from Hugging Face). English Kokoro voices need no setup (they come with npm).
set -euo pipefail

DATA_DIR="${VS_DATA_DIR:-$HOME/VideoStudio}"
DATA_DIR="${DATA_DIR/#\~/$HOME}"
VENV="$DATA_DIR/tools/vieneu/.venv"

if ! command -v uv >/dev/null 2>&1; then
  echo "uv is needed (a fast Python installer). Install it with: brew install uv" >&2
  exit 1
fi

echo "==> Python venv: $VENV"
mkdir -p "$(dirname "$VENV")"
uv venv --quiet --allow-existing -p 3.12 "$VENV"
echo "==> Installing vieneu"
uv pip install --quiet -p "$VENV" "vieneu>=3.7,<4"

echo "==> Downloading the model and testing one sentence (first time takes a few minutes)"
OUT="$(mktemp -d)/test.wav"
"$VENV/bin/python" - "$OUT" <<'PY'
import sys, time
from vieneu import Vieneu
t = time.time()
tts = Vieneu(mode="v3turbo")
audio = tts.infer(text="Xin chào, đây là giọng đọc của Video Studio.")
tts.save(audio, sys.argv[1])
print(f"    ok in {time.time() - t:.1f} s -> {sys.argv[1]}")
PY

echo "==> Done. Restart the worker (pnpm dev) to use the Vietnamese voices."
echo "    Python: $VENV/bin/python  (override with VS_VIENEU_PYTHON)"
