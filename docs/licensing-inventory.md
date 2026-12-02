# License and model inventory

Status is **REVIEW REQUIRED** for distribution. The root README claims MIT but no root `LICENSE` is tracked; ownership and third-party asset rights must be established before publishing binaries or contributions. Existing images and Attributions.md require review.

| Component | Current status | Release condition |
|---|---|---|
| VoxGen source/assets | Root license unresolved | Maintainer confirms rights and notices |
| Qwen3.5 4B in Ollama | [Upstream model card](https://huggingface.co/Qwen/Qwen3.5-4B) labels Apache-2.0; exact local digest/quantization absent | Record installed digest, license text, attribution and permitted usage |
| VoiceStudio | [Official notice](https://github.com/debpalash/VoiceStudio/blob/main/LICENSE-NOTICE.md) identifies AGPL-3.0-only; separate service, not vendored | Review combined-work/distribution implications |
| KittenTTS Mini 0.8 | [Checkpoint card](https://huggingface.co/KittenML/kitten-tts-mini-0.8) labels Apache-2.0; no local revision/digest | Verify exact downloaded weight terms and voice IDs |
| Pocket TTS | Gated, disabled | User accepts model terms and records consent/provenance |
| OmniVoice default weights | Non-commercial terms in plan, disabled | No default enablement |

No model downloads, hosted inference, license acceptance, or voice cloning are performed by VoxGen setup scripts. Preset voices must be discovered from the local engine; user supplied voice references are out of v1 scope.
