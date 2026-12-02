"""Opt-in real-model structured dialogue evaluation. Results are never fabricated."""

import asyncio
import json
import statistics
import time
from datetime import UTC, datetime
from pathlib import Path

from voxgen.config import Config
from voxgen.domain.models import ProjectInput
from voxgen.infrastructure.llm import OllamaProvider


async def main() -> None:
    cfg = Config.load()
    provider = OllamaProvider(cfg)
    health = await provider.model_health()
    if not health["available"]:
        raise SystemExit("qwen3.5:4b is not installed locally; evaluation was not run")
    topics = json.loads(
        (Path(__file__).parent / "topics.json").read_text(encoding="utf-8")
    )
    records = []
    for topic in topics:
        start = time.perf_counter()
        try:
            project = ProjectInput(title=topic[:100], topic=topic)
            outline = await provider.generate_outline(project)
            dialogue, metadata = await provider.generate_dialogue(project, outline)
            records.append(
                {
                    "topic": topic,
                    "valid": True,
                    "turns": len(dialogue.turns),
                    "seconds": time.perf_counter() - start,
                    "metrics": metadata["metrics"],
                }
            )
        except Exception as exc:  # noqa: BLE001 - preserve per-topic failures in the evaluation report
            records.append(
                {
                    "topic": topic,
                    "valid": False,
                    "error_code": type(exc).__name__,
                    "seconds": time.perf_counter() - start,
                }
            )
    durations = [r["seconds"] for r in records]
    report = {
        "timestamp_utc": datetime.now(UTC).isoformat(),
        "model": cfg.llm_model,
        "digest": health.get("digest"),
        "prompt_version": "outline-v1/dialogue-v1",
        "seed": 42,
        "temperature": 0.7,
        "num_ctx": 4096,
        "sample_count": len(records),
        "schema_valid_count_after_repairs": sum(r["valid"] for r in records),
        "median_seconds": statistics.median(durations),
        "records": records,
        "human_ratings": "NOT RUN",
    }
    output = cfg.data_dir / "evaluation"
    output.mkdir(parents=True, exist_ok=True)
    path = output / "dialogue-20-topics.json"
    path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(path)
    print(
        f"Valid after repairs: {report['schema_valid_count_after_repairs']}/{report['sample_count']}. First-pass validity is not measured by this harness yet."
    )


if __name__ == "__main__":
    asyncio.run(main())
