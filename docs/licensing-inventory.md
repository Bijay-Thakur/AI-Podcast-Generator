# License and model inventory

Status is **REVIEW REQUIRED** for distribution. The root README claims MIT but no root `LICENSE` is tracked; ownership and third-party asset rights must be established before publishing binaries or contributions. Existing images and Attributions.md require review.

| Component | Current status | Release condition |
|---|---|---|
| VoxGen source/assets | Root license unresolved | Maintainer confirms rights and notices |
| Qwen3.5 4B in Ollama | [Ollama model page](https://ollama.com/library/qwen3.5:4b) and [upstream card](https://huggingface.co/Qwen/Qwen3.5-4B) label Apache-2.0; local Ollama digest `d8b0f5e9760cd1682034f292d7ef72ec46f432149be0df7574bf2d6e92e38c04`, Q4_K_M, Ollama 0.40.21 | Retain license text and attribution before distribution |
| VoiceStudio | [Official license guide](https://voicestudio.sh/license) identifies AGPL-3.0. Installed 0.5.10 from the website-linked [official mirror](https://github.com/VoiceStudio-Labs/VoiceStudio), release installer SHA-256 `8d4233e91e7b96f301ceee94bb004ed87a54fe99aa4e41fadcab056de77399a7`; separate service, not vendored | Review combined-work/distribution implications; Windows installer is unsigned |
| KittenTTS Mini 0.8 | [Checkpoint card](https://huggingface.co/KittenML/kitten-tts-mini-0.8) labels Apache-2.0; VoiceStudio 0.5.10 provided eight preset voice IDs and generated two local test clips. Exact downloaded checkpoint file digest and full component/output rights remain unresolved per [VoiceStudio registry](https://voicestudio.sh/library/kittentts) | Verify exact downloaded weight terms, voice rights and checkpoint SHA-256; user reviews terms before enabling VoxGen render |
| Pocket TTS | Gated, disabled | User accepts model terms and records consent/provenance |
| OmniVoice default weights | Non-commercial terms in plan, disabled | No default enablement |

No model downloads, hosted inference, license acceptance, or voice cloning are performed by VoxGen setup scripts. Preset voices must be discovered from the local engine; user supplied voice references are out of v1 scope.
