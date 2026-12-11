# Safe Persistence Mutations

Do not combine destructive fixture cleanup with application startup or repeat seed runs; use explicit confirmation and completion markers instead.

## What Happened

Task t3.1 found that `scripts/seed.ts` deleted ten collections and that stock quantity/movement writes lacked an atomic boundary. A replica-set guard and migration history were added for this project.

## Takeaway

- Seed scripts must be blocked in production and require explicit synthetic-data confirmation.
- Seed reruns must have a durable completion marker and must not delete existing application data.
- Stock and movement writes belong in one MongoDB transaction and must fail closed on standalone topology.
- Migration rollback must be explicit; automatic destructive rollbacks are unsafe.

## History

- 2026-12-01 (rdv-sante/t3.1): initial
