## [t3] Assessed MongoDB/Mongoose and IndexedDB persistence risks
- Codebase/domain discoveries: MongoDB is shared and server-owned; browser feedback/forum data lives in IndexedDB; no migration framework or migration directory exists.
- Wrong assumptions and corrections: Mongoose schema files are not migrations, and test setup disabling autoIndex means test and production index creation differ unless explicitly managed.
- Debugging dead-ends and what actually worked: static model and route inventory plus transaction/index searches were sufficient; no database connection or production data access was used.
- Techniques/patterns worth reusing for future tasks: inventory direct Mongoose usage, named transaction boundaries, unique/partial/text/TTL indexes, denormalized fields, and browser/server reconciliation separately.
- Learnings consumed: dba/(none), architect/(none), backend/(none)

## [t3.1] Remediated seed, migration, and transaction safety
- Codebase/domain discoveries: seed had ten destructive deletes; stock and medication writes could leave quantity/movement divergence; standalone MongoDB cannot run transactions.
- Wrong assumptions and corrections: rerun protection is not enough unless the seed has a completed-run marker and a production explicit-confirmation guard.
- Debugging dead ends and what worked: an isolated MongoMemoryServer test proves seed reruns execute exactly once; explicit index migrations avoid implicit autoIndex drift.
- Techniques/patterns worth reusing: `_seed_runs` marker, `_migration_history` ledger, transaction abort/commit/end-session wrapper, and 503 fail-close when topology lacks transactions.
- Learnings consumed: dba/(none)
