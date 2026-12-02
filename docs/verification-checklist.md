# Release gate checklist

All gates require evidence. `BLOCKED` means a mandatory real test or approval remains; mock results never substitute for real model acceptance.

| Gate | Required evidence |
|---|---|
| G-01 | baseline build, source preservation, rollback |
| G-02 | egress denied offline real-model run |
| G-03 | 20-topic real structured generation, >=95% first pass, approval integrity |
| G-04 | two real voices, 5-minute playable WAV/MP3 |
| G-05 | synthetic sample-boundary and browser seek checks |
| G-06 | kill/restart/cancel/retry/idempotency |
| G-07 | host/origin/CSRF/SSRF/path/size/secret checks |
| G-08 | license and consent review for exact enabled weights |
| G-09 | CRUD, migrations, backup/restore, disk-full |
| G-10 | browser E2E, responsive keyboard and accessibility |
| G-11 | locked dependencies, audit, SBOM and install-script review |
| G-12 | fresh Windows setup and doctor |
