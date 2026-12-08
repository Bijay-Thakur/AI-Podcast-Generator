"""VoiceStudio is a separately installed, loopback-only speech service."""

import io
import wave
from typing import Protocol

import httpx

from voxgen.config import Config


class SpeechProvider(Protocol):
    async def list_models(self) -> list[dict]: ...
    async def list_voices(self, model_id: str) -> list[dict]: ...
    async def synthesize(self, text: str, voice_id: str) -> bytes: ...


class SpeechError(RuntimeError):
    pass


def installed_preset_voices(data: object, model_id: str) -> list[dict]:
    if not isinstance(data, dict):
        return []
    for engine in data.get("engines", []):
        if not isinstance(engine, dict) or engine.get("id") != model_id:
            continue
        if not engine.get("available"):
            return []
        return [
            {"id": voice, "name": voice, "languages": ["en"]}
            for voice in engine.get("preset_voices", [])
            if isinstance(voice, str) and voice
        ]
    return []


class VoiceStudioProvider:
    def __init__(self, config: Config):
        self.config = config

    async def _get(self, path: str):
        try:
            async with httpx.AsyncClient(
                timeout=5, trust_env=False, follow_redirects=False
            ) as client:
                response = await client.get(self.config.speech_url + path)
                response.raise_for_status()
                return response.json()
        except (httpx.HTTPError, ValueError) as exc:
            raise SpeechError("Local VoiceStudio discovery failed") from exc

    async def list_models(self) -> list[dict]:
        data = await self._get("/v1/models")
        return data.get("data", []) if isinstance(data, dict) else data

    async def list_voices(self, model_id: str) -> list[dict]:
        if model_id != self.config.speech_model:
            raise SpeechError("Unsupported speech model")
        data = await self._get("/v1/audio/voices")
        return installed_preset_voices(data, model_id)

    async def synthesize(self, text: str, voice_id: str) -> bytes:
        if not 3 <= len(text) <= 1500 or not voice_id or len(voice_id) > 100:
            raise SpeechError("Invalid speech request")
        voices = await self.list_voices(self.config.speech_model)
        if voice_id not in {
            v.get("id", v.get("voice_id")) for v in voices if isinstance(v, dict)
        }:
            raise SpeechError("Voice ID is not offered by local VoiceStudio")
        try:
            async with httpx.AsyncClient(
                timeout=httpx.Timeout(120, connect=3),
                trust_env=False,
                follow_redirects=False,
            ) as client:
                response = await client.post(
                    self.config.speech_url + "/v1/audio/speech",
                    json={
                        "model": self.config.speech_model,
                        "voice": voice_id,
                        "input": text,
                        "response_format": "wav",
                    },
                )
                response.raise_for_status()
                if len(response.content) > 20_000_000 or response.headers.get(
                    "content-type", ""
                ).split(";")[0] not in {
                    "audio/wav",
                    "audio/x-wav",
                    "application/octet-stream",
                }:
                    raise SpeechError("Speech output size or content type is invalid")
                with wave.open(io.BytesIO(response.content), "rb") as wav:
                    if (
                        wav.getnframes() < 1
                        or wav.getnchannels() not in (1, 2)
                        or wav.getsampwidth() not in (2, 4)
                        or wav.getframerate() > 96000
                    ):
                        raise SpeechError("Speech WAV format is invalid")
                return response.content
        except (httpx.HTTPError, wave.Error, EOFError) as exc:
            raise SpeechError("Local VoiceStudio speech request failed") from exc
