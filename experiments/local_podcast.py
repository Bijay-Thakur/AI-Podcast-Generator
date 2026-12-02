"""Opt-in local-only 8-turn/two-voice integration spike; no downloads or cloud fallback."""

import argparse
import json
import wave
from pathlib import Path

import httpx

OLLAMA = "http://127.0.0.1:11434"
SPEECH = "http://127.0.0.1:3900"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--topic", default="How local AI changes podcast production")
    parser.add_argument(
        "--host-voice", required=True, help="ID from VoiceStudio /v1/audio/voices"
    )
    parser.add_argument("--guest-voice", required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    schema = {
        "type": "object",
        "properties": {
            "turns": {
                "type": "array",
                "minItems": 8,
                "maxItems": 8,
                "items": {
                    "type": "object",
                    "properties": {
                        "speaker": {"enum": ["HOST", "GUEST"]},
                        "text": {"type": "string"},
                    },
                    "required": ["speaker", "text"],
                },
            }
        },
        "required": ["turns"],
    }
    with httpx.Client(timeout=90, follow_redirects=False) as client:
        tags = client.get(f"{OLLAMA}/api/tags").json().get("models", [])
        if not any(m.get("name") == "qwen3.5:4b" for m in tags):
            raise SystemExit(
                "qwen3.5:4b is not installed; run ollama pull qwen3.5:4b after reviewing model terms"
            )
        voices = client.get(f"{SPEECH}/v1/audio/voices").json()
        available = json.dumps(voices)
        if args.host_voice not in available or args.guest_voice not in available:
            raise SystemExit(
                "Voice IDs are absent; inspect VoiceStudio /v1/audio/voices"
            )
        reply = client.post(
            f"{OLLAMA}/api/chat",
            json={
                "model": "qwen3.5:4b",
                "stream": False,
                "think": False,
                "format": schema,
                "options": {"num_ctx": 4096, "temperature": 0.7, "seed": 42},
                "messages": [
                    {
                        "role": "system",
                        "content": "Create exactly eight concise, alternating HOST and GUEST spoken turns. Return JSON only. Do not invent sources.",
                    },
                    {"role": "user", "content": args.topic[:500]},
                ],
            },
        ).json()
        turns = json.loads(reply["message"]["content"])["turns"]
        if len(turns) != 8 or any(
            t["speaker"] != ("HOST" if i % 2 == 0 else "GUEST")
            or not (3 <= len(t["text"]) <= 500)
            for i, t in enumerate(turns)
        ):
            raise SystemExit("Model output failed structural validation")
        args.output.mkdir(parents=True, exist_ok=True)
        for index, turn in enumerate(turns):
            voice = args.host_voice if turn["speaker"] == "HOST" else args.guest_voice
            r = client.post(
                f"{SPEECH}/v1/audio/speech",
                json={
                    "model": "kittentts",
                    "voice": voice,
                    "input": turn["text"],
                    "response_format": "wav",
                },
            )
            r.raise_for_status()
            path = args.output / f"{index:02d}.wav"
            path.write_bytes(r.content)
            with wave.open(str(path), "rb") as wav:
                print(
                    index, turn["speaker"], voice, wav.getframerate(), wav.getnframes()
                )
        (args.output / "dialogue.json").write_text(
            json.dumps(turns, indent=2), encoding="utf-8"
        )
        print(
            "Spoke eight local turns. These clips are an integration spike, not a mastered podcast."
        )


if __name__ == "__main__":
    main()
