import asyncio
import io
import json
import wave

import httpx
import pytest
from voxgen.config import Config
from voxgen.domain.models import ProjectInput
from voxgen.infrastructure.llm import LocalModelError, OllamaProvider
from voxgen.infrastructure.speech import SpeechError, VoiceStudioProvider


def local_transport(monkeypatch, handler):
    real_client = httpx.AsyncClient

    def factory(*args, **kwargs):
        assert kwargs.get("trust_env") is False
        assert kwargs.get("follow_redirects") is False
        return real_client(*args, transport=httpx.MockTransport(handler), **kwargs)

    monkeypatch.setattr(httpx, "AsyncClient", factory)


def test_ollama_structured_repair_and_loopback(tmp_path, monkeypatch):
    calls = []

    def handler(request):
        assert request.url.host == "127.0.0.1"
        assert request.url.port == 11434
        payload = json.loads(request.content)
        assert payload["model"] == "qwen3.5:4b"
        assert payload["options"]["num_ctx"] == 4096
        assert payload["stream"] is False
        calls.append(payload)
        content = (
            "{bad json"
            if len(calls) == 1
            else json.dumps(
                {
                    "sections": [
                        "Why local podcasting matters",
                        "Getting started with a local workflow",
                    ]
                }
            )
        )
        return httpx.Response(
            200, json={"message": {"content": content}, "model": "qwen3.5:4b"}
        )

    local_transport(monkeypatch, handler)
    result = asyncio.run(
        OllamaProvider(Config(data_dir=tmp_path)).generate_outline(
            ProjectInput(title="A", topic="Local podcasting")
        )
    )
    assert result == [
        "Why local podcasting matters",
        "Getting started with a local workflow",
    ]
    assert len(calls) == 2


def test_ollama_fails_after_bounded_repairs(tmp_path, monkeypatch):
    calls = 0

    def handler(request):
        nonlocal calls
        calls += 1
        return httpx.Response(200, json={"message": {"content": "not json"}})

    local_transport(monkeypatch, handler)
    with pytest.raises(LocalModelError):
        asyncio.run(
            OllamaProvider(Config(data_dir=tmp_path)).generate_outline(
                ProjectInput(title="A", topic="Local podcasting")
            )
        )
    assert calls == 3


def test_voice_discovery_and_wav_contract(tmp_path, monkeypatch):
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(24000)
        wav.writeframes(b"\x00\x00" * 2400)

    def handler(request):
        assert request.url.host == "127.0.0.1"
        assert request.url.port == 3900
        if request.url.path == "/v1/audio/voices":
            return httpx.Response(
                200,
                json={
                    "voices": [{"id": "alloy", "type": "openai_alias"}],
                    "engines": [
                        {
                            "id": "kittentts",
                            "available": True,
                            "preset_voices": ["host"],
                        }
                    ],
                },
            )
        assert json.loads(request.content)["response_format"] == "wav"
        return httpx.Response(
            200, content=buffer.getvalue(), headers={"content-type": "audio/wav"}
        )

    local_transport(monkeypatch, handler)
    provider = VoiceStudioProvider(Config(data_dir=tmp_path))
    assert (
        asyncio.run(provider.synthesize("Hello local world", "host"))
        == buffer.getvalue()
    )
    with pytest.raises(SpeechError):
        asyncio.run(provider.synthesize("Hello local world", "missing"))


@pytest.mark.parametrize("status", [401, 404, 429, 500])
def test_voice_errors_fail_closed(tmp_path, monkeypatch, status):
    def handler(request):
        return httpx.Response(status)

    local_transport(monkeypatch, handler)
    with pytest.raises(SpeechError):
        asyncio.run(
            VoiceStudioProvider(Config(data_dir=tmp_path)).synthesize(
                "Hello local world", "host"
            )
        )
