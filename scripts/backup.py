"""Create and integrity-check a SQLite snapshot without removing the source."""

import argparse
from datetime import UTC, datetime
from pathlib import Path

from voxgen.config import Config
from voxgen.infrastructure.db import Database


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--data-dir", type=Path, default=Config.load().data_dir)
    args = parser.parse_args()
    root = args.data_dir.resolve()
    db = Database(root / "voxgen.sqlite3")
    destination = root / "backups" / f"voxgen-{datetime.now(UTC):%Y%m%d-%H%M%S}.sqlite3"
    db.backup(destination)
    print(destination)


if __name__ == "__main__":
    main()
