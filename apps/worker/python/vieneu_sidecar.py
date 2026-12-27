"""
VieNeu-TTS sidecar for Video Studio.

Loads the model once, then reads one JSON request per line on stdin:
  {"id": "...", "text": "...", "voice": "Trúc Ly", "out": "/path/file.wav"}
and writes one JSON reply per line on stdout:
  {"id": "...", "ok": true, "seconds": 1.4}   or   {"id": "...", "ok": false, "error": "..."}
The first line is {"ok": true, "ready": true} when the model is loaded.

Model: VieNeu-TTS v3 Turbo (Apache-2.0), github.com/pnnbao97/VieNeu-TTS. Runs on CPU (ONNX Runtime).
"""

import json
import os
import sys
import time


def reply(obj):
    sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def main():
    # Keep library logs off stdout: stdout is our protocol channel.
    real_stdout = sys.stdout
    sys.stdout = sys.stderr
    from vieneu import Vieneu

    # Pin v3 Turbo: its weights and preset voices are Apache-2.0 (older 0.3B GGUF builds are non-commercial).
    tts = Vieneu(mode="v3turbo")
    voices = {}
    sys.stdout = real_stdout
    reply({"ok": True, "ready": True})

    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        req_id = None
        try:
            req = json.loads(line)
            req_id = req.get("id")
            name = req.get("voice") or None
            ref_audio = req.get("ref_audio")
            if ref_audio:
                # Cloned voice: enroll the reference clip once per file (re-enroll if it changed).
                key = (ref_audio, os.path.getmtime(ref_audio))
                if voices.get(("ref", name)) != key:
                    sys.stdout = sys.stderr
                    try:
                        tts.add_voice(name, ref_audio)
                    finally:
                        sys.stdout = real_stdout
                    voices[("ref", name)] = key
                voices[name] = name
            elif name and name not in voices:
                voices[name] = tts.get_preset_voice(name)
            start = time.time()
            sys.stdout = sys.stderr
            try:
                audio = tts.infer(text=req["text"], voice=voices.get(name) if name else None)
                os.makedirs(os.path.dirname(req["out"]), exist_ok=True)
                tts.save(audio, req["out"])
            finally:
                sys.stdout = real_stdout
            reply({"id": req_id, "ok": True, "seconds": round(time.time() - start, 3)})
        except Exception as e:  # noqa: BLE001 - report every failure to the worker
            reply({"id": req_id, "ok": False, "error": f"{type(e).__name__}: {e}"})


if __name__ == "__main__":
    main()
