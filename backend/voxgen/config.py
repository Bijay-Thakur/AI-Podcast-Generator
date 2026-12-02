import os
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Config:
    data_dir: Path
    ollama_url: str = "http://127.0.0.1:11434"
    speech_url: str = "http://127.0.0.1:3900"
    llm_model: str = "qwen3.5:4b"
    speech_model: str = "kittentts"

    @classmethod
    def load(cls) -> "Config":
        base = os.environ.get("VOXGEN_DATA_DIR") or str(
            Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "VoxGen"
        )
        return cls(data_dir=Path(base).expanduser().resolve())

    def ensure(self) -> None:
        self.data_dir.mkdir(parents=True, exist_ok=True)
        (self.data_dir / "projects").mkdir(exist_ok=True)
        (self.data_dir / "backups").mkdir(exist_ok=True)
