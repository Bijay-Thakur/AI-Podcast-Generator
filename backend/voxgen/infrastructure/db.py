import json
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path
from uuid import uuid4


def now() -> str:
    return datetime.now(UTC).isoformat()


SCHEMA = """
CREATE TABLE IF NOT EXISTS schema_migrations(version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS worker_lock(singleton INTEGER PRIMARY KEY CHECK(singleton=1), owner TEXT, heartbeat_at TEXT);
INSERT OR IGNORE INTO worker_lock(singleton,owner,heartbeat_at) VALUES(1,NULL,NULL);
CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY, title TEXT NOT NULL, topic TEXT NOT NULL, config_json TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT);
CREATE TABLE IF NOT EXISTS speakers(id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), speaker_key TEXT NOT NULL CHECK(speaker_key IN ('HOST','GUEST')), name TEXT NOT NULL, persona TEXT NOT NULL, voice_id TEXT, consent_metadata_json TEXT NOT NULL DEFAULT '{}', UNIQUE(project_id,speaker_key));
CREATE TABLE IF NOT EXISTS revisions(id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), parent_id TEXT REFERENCES revisions(id), dialogue_json TEXT NOT NULL, script_hash TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('draft','approved')), prompt_version TEXT, model_id TEXT, model_digest TEXT, seed INTEGER, created_at TEXT NOT NULL, approved_at TEXT);
CREATE INDEX IF NOT EXISTS revisions_project_idx ON revisions(project_id, created_at);
CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), revision_id TEXT REFERENCES revisions(id), kind TEXT NOT NULL, status TEXT NOT NULL, stage TEXT NOT NULL, progress INTEGER NOT NULL DEFAULT 0, attempt INTEGER NOT NULL DEFAULT 0, idempotency_key TEXT NOT NULL, config_json TEXT NOT NULL, lease_owner TEXT, heartbeat_at TEXT, cancel_requested INTEGER NOT NULL DEFAULT 0, failure_code TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE(project_id, kind, idempotency_key));
CREATE INDEX IF NOT EXISTS jobs_status_idx ON jobs(status, created_at);
CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY AUTOINCREMENT, job_id TEXT NOT NULL REFERENCES jobs(id), event_type TEXT NOT NULL, message_code TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS events_job_idx ON events(job_id, id);
CREATE TABLE IF NOT EXISTS segments(id TEXT PRIMARY KEY, job_id TEXT NOT NULL REFERENCES jobs(id), turn_position INTEGER NOT NULL, cache_key TEXT NOT NULL, path TEXT NOT NULL, sha256 TEXT NOT NULL, frames INTEGER NOT NULL, sample_rate INTEGER NOT NULL, voice_id TEXT NOT NULL, model_id TEXT NOT NULL, UNIQUE(job_id, turn_position));
CREATE INDEX IF NOT EXISTS segments_cache_idx ON segments(cache_key);
CREATE TABLE IF NOT EXISTS artifacts(id TEXT PRIMARY KEY, job_id TEXT NOT NULL REFERENCES jobs(id), project_id TEXT NOT NULL REFERENCES projects(id), kind TEXT NOT NULL, path TEXT NOT NULL, sha256 TEXT NOT NULL, content_type TEXT NOT NULL, frames INTEGER, status TEXT NOT NULL CHECK(status IN ('complete')), UNIQUE(job_id, kind));
CREATE TABLE IF NOT EXISTS model_records(id TEXT PRIMARY KEY, provider TEXT NOT NULL, checkpoint TEXT NOT NULL, digest TEXT NOT NULL, license TEXT NOT NULL, accepted_at TEXT, runtime_version TEXT, device TEXT, UNIQUE(provider, checkpoint, digest));
"""
SCHEMA_VERSION = 2


class Database:
    def __init__(self, path: Path):
        self.path = path
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.migrate()

    @contextmanager
    def connection(self) -> Iterator[sqlite3.Connection]:
        con = sqlite3.connect(self.path, timeout=10, isolation_level=None)
        con.row_factory = sqlite3.Row
        con.execute("PRAGMA foreign_keys=ON")
        con.execute("PRAGMA busy_timeout=10000")
        try:
            yield con
        finally:
            con.close()

    @contextmanager
    def transaction(self) -> Iterator[sqlite3.Connection]:
        with self.connection() as con:
            con.execute("BEGIN IMMEDIATE")
            try:
                yield con
                con.commit()
            except Exception:
                con.rollback()
                raise

    def migrate(self) -> None:
        with self.connection() as con:
            con.execute("PRAGMA journal_mode=WAL")
            try:
                version = con.execute(
                    "SELECT COALESCE(MAX(version),0) FROM schema_migrations"
                ).fetchone()[0]
            except sqlite3.OperationalError:
                version = 0
            if version >= SCHEMA_VERSION:
                return
            if version > 0:
                destination = (
                    self.path.parent
                    / "backups"
                    / f"pre-migration-v{version}-{uuid4()}.sqlite3"
                )
                destination.parent.mkdir(parents=True, exist_ok=True)
                with sqlite3.connect(destination) as target:
                    con.backup(target)
                    if target.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                        raise RuntimeError("Migration backup integrity check failed")
            con.execute("BEGIN IMMEDIATE")
            try:
                for statement in SCHEMA.split(";"):
                    if statement.strip():
                        con.execute(statement)
                con.execute(
                    "INSERT OR IGNORE INTO schema_migrations VALUES(?,?)",
                    (SCHEMA_VERSION, now()),
                )
                con.commit()
            except Exception:
                con.rollback()
                raise

    def backup(self, destination: Path) -> None:
        destination.parent.mkdir(parents=True, exist_ok=True)
        with self.connection() as source, sqlite3.connect(destination) as target:
            source.backup(target)
            if target.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                raise RuntimeError("Backup integrity check failed")

    def rows(self, sql: str, params: tuple = ()) -> list[dict]:
        with self.connection() as con:
            return [dict(row) for row in con.execute(sql, params)]

    def row(self, sql: str, params: tuple = ()) -> dict | None:
        rows = self.rows(sql, params)
        return rows[0] if rows else None


def decode_project(row: dict) -> dict:
    value = dict(row)
    value["config"] = json.loads(value.pop("config_json"))
    return value


def decode_revision(row: dict) -> dict:
    value = dict(row)
    value["dialogue"] = json.loads(value.pop("dialogue_json"))
    return value


def decode_job(row: dict) -> dict:
    value = dict(row)
    value["config"] = json.loads(value.pop("config_json"))
    value["cancel_requested"] = bool(value["cancel_requested"])
    return value
