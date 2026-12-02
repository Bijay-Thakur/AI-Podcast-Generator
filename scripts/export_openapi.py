"""Export the local FastAPI contract for frontend type generation."""

import json
import os
from pathlib import Path

root = Path(__file__).resolve().parents[1]
os.environ.setdefault("VOXGEN_DATA_DIR", str(root / "local-data" / "openapi-export"))

from voxgen.main import app

(root / "backend" / "openapi.json").write_text(
    json.dumps(app.openapi(), indent=2), encoding="utf-8"
)
