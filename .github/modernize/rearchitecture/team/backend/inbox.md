## Coordinator remediation request — 2026-12-01T16:50Z

The t3 DBA assessment reported four HIGH persistence/business-integrity findings. For t3.2, review `.github/modernize/rearchitecture/artifacts/t3-dba.md` and address backend-owned stock/medication business-flow and transaction-boundary defects in the user-authorized Phase Two scope. Add/adjust focused unit or service tests where appropriate; do not access production data or perform destructive migrations.

## Shared update from t3.1 DBA — 2026-12-01T16:54Z

The DBA added a shared stock transaction guard in `lib/mongo-transactions.ts`; coordinate before changing overlapping stock routes. Re-review `.github/modernize/rearchitecture/artifacts/t3.1-dba.md`. Reported unresolved HIGH: standalone MongoDB deployments cannot perform stock mutations and receive HTTP 503 rather than partial writes. Preserve fail-safe behavior; do not introduce unsafe non-transactional partial writes.
