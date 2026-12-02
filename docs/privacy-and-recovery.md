# Local privacy and recovery

Projects, dialogue, segments, audio and manifests remain in `%LOCALAPPDATA%\VoxGen` unless `VOXGEN_DATA_DIR` points elsewhere. Runtime inference calls only `127.0.0.1` Ollama and VoiceStudio. Installation, model downloads and optional updates can access the internet; offline runtime is a release gate still unverified with real models. No cloud telemetry or model API keys are used in the new path.

Data is kept until the user deletes or backs it up. The API soft-deletes project metadata; it deliberately retains project files for recovery. Scratch files can remain after a crash and should only be cleaned after verifying no active worker/job uses them. The app does not automatically clear old audio. Browser data from the prior release is not imported or deleted.

To back up, stop the worker if possible and run `.\.venv\Scripts\python.exe scripts\backup.py --data-dir "$env:LOCALAPPDATA\VoxGen"`. The backup API uses SQLite's consistent online snapshot and checks integrity. Copy the `projects` directory with the backup to preserve media. To restore, stop API and worker, copy the backup and project files into a **new** directory, run `PRAGMA integrity_check`, then launch with `scripts\dev.ps1 -DataDir <new-directory>`. Keep the original until the restored workflow is verified.

The app validates downloads against UUID-derived project roots and SHA256. It does not expose a general path endpoint. Voice references and cloning are unsupported. Preset voice provenance and output-use rights still require human review before distribution.
