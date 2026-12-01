## Coordinator remediation request — 2026-12-01T16:50Z

The t3 DBA assessment reported four HIGH findings. For t3.1, review `.github/modernize/rearchitecture/artifacts/t3-dba.md` and address the persistence/data-layer findings within the user-authorized Phase Two scope. Report concrete changes and tests; do not access production data or perform destructive migrations. Findings named in the worker report include the absence of a MongoDB migration framework, destructive seed behavior, stock quantity/movement consistency, and replica-set/transaction dependency.
