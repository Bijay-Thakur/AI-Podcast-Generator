"""Canonical PCM assembly and bounded FFmpeg encoding."""

import hashlib
import json
import os
import shutil
import subprocess
import wave
from pathlib import Path

RATE = 24_000


class AudioError(RuntimeError):
    pass


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def command(argv: list[str], timeout: int = 180) -> None:
    try:
        subprocess.run(
            argv,
            check=True,
            timeout=timeout,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
            shell=False,
        )
    except (
        FileNotFoundError,
        subprocess.CalledProcessError,
        subprocess.TimeoutExpired,
    ) as exc:
        raise AudioError(
            "Local audio conversion failed; check FFmpeg and available disk space"
        ) from exc


def wav_frames(path: Path) -> int:
    if not path.is_file() or path.stat().st_size > 100_000_000:
        raise AudioError("WAV missing or oversized")
    try:
        with wave.open(str(path), "rb") as wav:
            if (
                wav.getframerate() != RATE
                or wav.getnchannels() != 1
                or wav.getsampwidth() != 2
                or wav.getnframes() < 1
            ):
                raise AudioError("WAV is not canonical 24 kHz mono PCM16")
            return wav.getnframes()
    except wave.Error as exc:
        raise AudioError("Invalid WAV header") from exc


def normalize_segment(source: Path, target: Path) -> int:
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise AudioError("FFmpeg is unavailable")
    target.parent.mkdir(parents=True, exist_ok=True)
    temporary = target.with_suffix(".tmp.wav")
    command(
        [
            ffmpeg,
            "-nostdin",
            "-y",
            "-i",
            str(source),
            "-ac",
            "1",
            "-ar",
            str(RATE),
            "-c:a",
            "pcm_s16le",
            str(temporary),
        ]
    )
    frames = wav_frames(temporary)
    os.replace(temporary, target)
    return frames


def assemble(
    segments: list[tuple[Path, str, str]], target: Path, pause_ms: int
) -> list[dict]:
    if not segments or not 0 <= pause_ms <= 2000:
        raise AudioError("Invalid assembly input")
    target.parent.mkdir(parents=True, exist_ok=True)
    timeline = []
    position = 0
    pause_frames = round(RATE * pause_ms / 1000)
    temporary = target.with_suffix(".tmp.wav")
    with wave.open(str(temporary), "wb") as output:
        output.setnchannels(1)
        output.setsampwidth(2)
        output.setframerate(RATE)
        for index, (path, turn_id, speaker) in enumerate(segments):
            count = wav_frames(path)
            with wave.open(str(path), "rb") as source:
                while data := source.readframes(8192):
                    output.writeframesraw(data)
            timeline.append(
                {
                    "turn_id": turn_id,
                    "speaker": speaker,
                    "start_sample": position,
                    "end_sample": position + count,
                    "sample_rate": RATE,
                    "start_ms": position * 1000 / RATE,
                    "end_ms": (position + count) * 1000 / RATE,
                    "source_hash": sha256(path),
                }
            )
            position += count
            if index < len(segments) - 1:
                output.writeframesraw(b"\x00\x00" * pause_frames)
                position += pause_frames
    if wav_frames(temporary) != position:
        raise AudioError("PCM timeline does not match assembled master")
    os.replace(temporary, target)
    return timeline


def master_and_encode(raw: Path, final_wav: Path, final_mp3: Path) -> None:
    ffmpeg = shutil.which("ffmpeg")
    ffprobe = shutil.which("ffprobe")
    if not ffmpeg or not ffprobe:
        raise AudioError("FFmpeg and ffprobe are required")
    frames = wav_frames(raw)
    final_wav.parent.mkdir(parents=True, exist_ok=True)
    temp_wav = final_wav.with_suffix(".tmp.wav")
    temp_mp3 = final_mp3.with_suffix(".tmp.mp3")
    command(
        [
            ffmpeg,
            "-nostdin",
            "-y",
            "-i",
            str(raw),
            "-af",
            "loudnorm=I=-19:TP=-1.5:LRA=11",
            "-ar",
            str(RATE),
            "-ac",
            "1",
            "-c:a",
            "pcm_s16le",
            str(temp_wav),
        ]
    )
    if wav_frames(temp_wav) != frames:
        raise AudioError("Mastering changed sample count; refusing stale timeline")
    command(
        [
            ffmpeg,
            "-nostdin",
            "-y",
            "-i",
            str(temp_wav),
            "-codec:a",
            "libmp3lame",
            "-b:a",
            "192k",
            str(temp_mp3),
        ]
    )
    probe = subprocess.run(
        [
            ffprobe,
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "json",
            str(temp_mp3),
        ],
        capture_output=True,
        text=True,
        timeout=15,
        check=True,
    )
    duration = float(json.loads(probe.stdout)["format"]["duration"])
    if abs(duration - frames / RATE) > 0.12:
        raise AudioError("MP3 duration differs from PCM timeline")
    os.replace(temp_wav, final_wav)
    os.replace(temp_mp3, final_mp3)
