# /// script
# requires-python = ">=3.12,<3.13"
# dependencies = [
#   "faster-whisper",
#   "av<14",
#   "nvidia-cublas-cu12; sys_platform != 'darwin'",
#   "nvidia-cudnn-cu12>=9; sys_platform != 'darwin'",
# ]
# ///
"""Writes down what's said in a recording, and when each word is said, on this computer.

    uv run desktop/transcribe.py <recording> <words.json> <model folder>

Uses Whisper large-v3, on an NVIDIA graphics card if there is one. The model (3 GB) is downloaded
the first time. Each line printed is JSON: {"stage": "model" | "words", "done": 0 to 1}.
"""

import glob
import hashlib
import json
import os
import site
import sys
import urllib.request
from pathlib import Path

# One version, whatever changes on Hugging Face (MODEL in speech.ts names it too), and what its files
# should be: a SHA-256, or for small files the SHA-1 that Git knows them by.
FROM = "https://huggingface.co/Systran/faster-whisper-large-v3/resolve/edaa852ec7e145841d8ffdb056a99866b5f0a478/"
FILES = {
    "config.json": "75336feae814999bae6ccccdecf177639ffc6f9d",
    "preprocessor_config.json": "931c77a740890c46365c7ae0c9d350ba3cca908f",
    "tokenizer.json": "3a5e2ba63acdcac9a19ba56cf9bd27f185bfff61",
    "vocabulary.json": "0adcd01e7c237205d593b707e66dd5d7bc785d2d",
    "model.bin": "69f74147e3334731bc3a76048724833325d2ec74642fb52620eda87352e3d4f1",
}


def say(stage, done):
    print(json.dumps({"stage": stage, "done": round(min(done, 1), 3)}), flush=True)


def is_right(path: Path, known: str):
    made = hashlib.sha256() if len(known) == 64 else hashlib.sha1(b"blob %d\0" % path.stat().st_size)
    with open(path, "rb") as file:
        while chunk := file.read(1 << 22):
            made.update(chunk)
    return made.hexdigest() == known


def model_in(folder: Path):
    """Goes on from where a download was broken off. A file has its own name once it's whole."""
    folder.mkdir(parents=True, exist_ok=True)
    for name, known in FILES.items():
        if (folder / name).exists():
            continue
        part = folder / (name + ".part")
        have = part.stat().st_size if part.exists() else 0
        ask = urllib.request.Request(FROM + name, headers={"Range": f"bytes={have}-"} if have else {})
        with urllib.request.urlopen(ask, timeout=60) as answer:
            if answer.status != 206:
                have = 0
            total = have + int(answer.headers["Content-Length"])
            with open(part, "ab" if have else "wb") as out:
                while chunk := answer.read(1 << 22):
                    out.write(chunk)
                    have += len(chunk)
                    if name == "model.bin":
                        say("model", have / total)
        if have != total:
            raise SystemExit("The download of the speech model was cut short. Try again to go on with it.")
        if not is_right(part, known):
            part.unlink()
            raise SystemExit("The speech model wasn't what it should be, so it was thrown away. Try again.")
        part.replace(folder / name)


def main():
    recording, to, folder = sys.argv[1:4]
    model_in(Path(folder))
    say("words", 0)
    for packages in site.getsitepackages():
        for libraries in glob.glob(packages + "/nvidia/*/bin"):
            os.environ["PATH"] = libraries + os.pathsep + os.environ["PATH"]
            if hasattr(os, "add_dll_directory"):
                os.add_dll_directory(libraries)
    import ctranslate2
    from faster_whisper import BatchedInferencePipeline, WhisperModel

    card = ctranslate2.get_cuda_device_count() > 0
    model = WhisperModel(folder, device="cuda" if card else "cpu", compute_type="float16" if card else "int8")
    # Whisper can be told what a recording is about, to spell its names. But where it's unsure, it then
    # writes that down in place of up to half a minute of what was said, so it isn't told.
    segments, info = BatchedInferencePipeline(model).transcribe(
        recording, batch_size=12 if card else 4, beam_size=5, word_timestamps=True, vad_filter=True
    )
    words = []
    for s in segments:
        words += [[w.word, round(float(w.start), 2), round(float(w.end), 2)] for w in s.words or []]
        say("words", s.end / info.duration)
    if not words:
        raise SystemExit("No words were heard in it.")
    part = Path(to + ".part")
    timings = {"v": 1, "exact": True, "parts": [{"words": words}]}
    part.write_text(json.dumps(timings, ensure_ascii=False), encoding="utf-8")
    part.replace(to)


main()
