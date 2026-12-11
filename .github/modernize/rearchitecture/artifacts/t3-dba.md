# t3 — Data Models and Persistence Risk Assessment

## Summary

The application uses MongoDB 7.9-compatible Mongoose 9.13 models as its server-side persistence layer. The data layer is a shared database with direct Mongoose access from Next.js route handlers and services. Browser persistence uses IndexedDB 4 stores for feedback, forum, and offline synchronization; MongoDB remains the server source of truth. No migration framework or versioned MongoDB migration directory is present.

## Database Configuration

| Service/Module | DB Type | Profile | Driver | Connection | Migration Tool |
|---|---|---|---|---|---|
| Next.js API and server services | MongoDB | `MONGODB_URI`; development/production configured externally | Mongoose 9.13.1 / MongoDB Node driver 7.9.1 | `lib/mongodb.ts:3-23`, cached shared connection, `bufferCommands: false` | None found; Mongoose schema/index declarations only |
| Vitest/API isolated tests | In-memory MongoDB | `mongodb-memory-server` test setup | Mongoose | Test DB URI from `__tests__/appointments.api.test.ts:28-47` | None; test database uses generated URI and database drop |
| Browser feedback/forum/offline | IndexedDB | Browser origin | `idb` 8.0.4 | `lib/db.ts:1-75`, database `rdv-sante`, schema version 4 | IndexedDB `upgrade()` is the only schema evolution mechanism |

Configuration evidence:
- MongoDB connectivity is deferred to runtime and uses `MONGODB_URI`: `lib/mongodb.ts:5-10`.
- Production startup requires MongoDB plus JWT configuration: `.env.example:1-12`, `server.ts` health/startup logic.
- The seed command destructively deletes 10 collections and is blocked in `NODE_ENV=production`: `scripts/seed.ts:15-38`.
- Docker and Container Apps pass `MONGODB_URI` as a secret/reference: `Dockerfile:21-35`, `infra/container-app.bicep:7-55`.

## Data Ownership per Service

| Service | Tables/Collections Owned | ORM/Storage | Caching | Notes |
|---|---|---|---|---|
| Identity/authentication | `User`, `RefreshTokenBlacklist`, `AuthAuditLog` | Mongoose | Per-process Mongoose connection cache | Password/reset/verification fields are excluded by default in some queries |
| Appointments | `Appointment` | Mongoose | Per-process connection cache | Denormalizes patient/doctor names; unique partial slot index |
| Doctor verification | `DoctorProfile`, `DoctorVerificationApplication` | Mongoose | Per-process connection cache | One profile per user; license and application history |
| Clinical records | `Prescription` | Mongoose | Per-process connection cache | Embedded medication items; references appointment, patient, doctor |
| Medication/stock | `Medication`, `StockItem`, `StockMovement` | Mongoose | Per-process connection cache | Stock quantity is duplicated by movement history and embedded batches |
| Feedback | `Feedback` | Mongoose + IndexedDB | Browser IndexedDB feedback store | Client ID provides offline idempotency |
| Forum | `ForumPost`, `ForumComment`, `ForumReport` | Mongoose + IndexedDB | Browser forum stores | Offline and MongoDB copies require reconciliation |
| Chat/calls | `ChatConversation`, `ChatMessage`, `CallSession` | Mongoose | Per-process connection cache | Presence/realtime state is separate from persisted data |
| Notifications | `Notification` | Mongoose | Per-process connection cache | Targeted to a user with read state |

## Entity Model

<!-- mermaid-checked: every attribute is `<type> <name> [<key>] ["<description>"]` with at most one of PK/FK/UK, no \n in descriptions, no {} in descriptions, every relationship label is double-quoted -->
```mermaid
erDiagram
    User ||--o| DoctorProfile : "has"
    User ||--o{ Appointment : "patient or doctor"
    User ||--o{ Prescription : "patient or doctor"
    User ||--o{ Feedback : "writes or receives"
    User ||--o{ StockItem : "owns"
    User ||--o{ StockMovement : "creates"
    User ||--o{ Notification : "receives"
    User ||--o{ ChatConversation : "participates"
    User ||--o{ ChatMessage : "sends"
    User ||--o{ CallSession : "initiates or receives"
    User ||--o{ DoctorVerificationApplication : "submits"
    Appointment ||--o{ Prescription : "supports"
    Appointment ||--o{ Feedback : "reviewed"
    Appointment ||--o| ChatConversation : "creates"
    Medication ||--o{ Prescription : "listed in"
    Medication ||--o{ StockItem : "tracked by"
    StockItem ||--o{ StockMovement : "has"
    ForumPost ||--o{ ForumComment : "has"
    ForumPost ||--o{ ForumReport : "reported"
    ForumComment ||--o{ ForumReport : "reported"

    User {
        ObjectId id PK
        string email UK
        string role
        string passwordHash
        boolean isActive
    }
    DoctorProfile {
        ObjectId id PK
        ObjectId userId FK "unique"
        string verificationStatus
        string licenseNumber
    }
    DoctorVerificationApplication {
        ObjectId id PK
        ObjectId userId FK
        string licenseNumber
        string status
    }
    Appointment {
        ObjectId id PK
        ObjectId patientId FK
        ObjectId doctorId FK
        string date
        string time
        string status
    }
    Prescription {
        ObjectId id PK
        ObjectId appointmentId FK
        ObjectId patientId FK
        ObjectId doctorId FK
        string status
    }
    Medication {
        ObjectId id PK
        string name
        boolean requiresPrescription
        boolean isActive
    }
    StockItem {
        ObjectId id PK
        ObjectId doctorId FK
        ObjectId medicationId FK
        number quantity
    }
    StockMovement {
        ObjectId id PK
        ObjectId stockItemId FK
        ObjectId doctorId FK
        string type
    }
    Feedback {
        ObjectId id PK
        string clientId UK
        ObjectId appointmentId FK
        string status
    }
    ForumPost {
        ObjectId id PK
        ObjectId authorId FK
        string clientId UK
        string status
    }
    ForumComment {
        ObjectId id PK
        ObjectId postId FK
        ObjectId authorId FK
        string clientId UK
    }
    ForumReport {
        ObjectId id PK
        ObjectId targetId
        ObjectId reporterId FK
        string status
    }
    ChatConversation {
        ObjectId id PK
        ObjectId appointmentId FK
        string subject
    }
    ChatMessage {
        ObjectId id PK
        ObjectId conversationId FK
        ObjectId senderId FK
        string clientMessageId
    }
    CallSession {
        ObjectId id PK
        ObjectId conversationId FK
        ObjectId initiatorId FK
        string roomName UK
    }
    Notification {
        ObjectId id PK
        ObjectId userId FK
        string type
        boolean read
    }
```

> Note: The project is under 30 entities. Supporting security and audit collections are represented by the `User` data ownership summary rather than repeated as diagram entities.

## Key Repository Methods

The application does not define repository interfaces. Route handlers and services call Mongoose models directly.

| Service | Model/Repository | Notable Methods | Purpose |
|---|---|---|---|
| Identity | `User` | `findById`, `findOne`, `insertMany`, `save` | Authentication and profile/admin operations |
| Appointments | `Appointment` | `find`, `findOne`, `create`, `save` | Patient/doctor/admin ownership queries and slot lifecycle |
| Verification | `DoctorVerificationApplication`, `DoctorProfile`, `User` | transactional `findById`/`save`, `startTransaction` | Updates application, profile, and user atomically |
| Clinical | `Prescription` | `find`, `findById`, `create`, `save` | Prescription ownership and lifecycle |
| Stock | `StockItem`, `StockMovement`, `Medication` | `findOne`, `save`, `create`, embedded batch updates | Stock ownership, movements, and medication catalog |
| Feedback | `Feedback` | `find`, `findOne`, `findById`, `create` | Idempotent client/offline submissions and status updates |
| Forum | `ForumPost`, `ForumComment`, `ForumReport` | `find`, `findById`, `create`, `save`; IndexedDB transactions | Server persistence and browser offline reconciliation |
| Chat | `ChatConversation`, `ChatMessage`, `CallSession` | conversation membership queries, message append, call lifecycle | Participant-bound chat and call operations |
| Notifications | `Notification` | user-scoped find/update operations | Read-state and notification delivery |

Evidence: direct model imports are spread across `app/api/**/route.ts`, `lib/**/service.ts`, and `scripts/seed.ts`.

## Caching Strategy

| Layer | Provider | Pattern | TTL/Eviction | Rationale |
|---|---|---|---|---|
| MongoDB connection | Global Mongoose cache | Shared connection/promise | Process lifetime; promise reset on connection failure | Avoids hot-reload creating duplicate connections |
| Browser offline data | IndexedDB | Cache-aside plus write-ahead synchronization | User/browser lifetime; schema upgrades are explicit | Supports feedback/forum offline operation |
| MongoDB documents | Mongoose default | No application query cache | Database TTL only where indexes specify expiration | Avoid stale in-memory clinical state |

TTL behavior:
- `RefreshTokenBlacklist.expiresAt` expires at 0 seconds.
- `AuthAuditLog.timestamp` expires after 365 days.
- Call sessions use `purgeAt` but require the intended field to be configured as a TTL index. `purgeAt: { type: Date, index: { expires: 0 } }` is present in `models/CallSession.ts:12`; validate generated Mongo index behavior before cutover.

## Data Ownership Boundaries

MongoDB is the single shared server store; no database-per-service split exists. API route handlers directly query collections across domain boundaries, for example stock routes query `StockItem`, `StockMovement`, and `Medication`, while verification updates `DoctorVerificationApplication`, `DoctorProfile`, and `User` in one transaction.

The browser has a separate authoritative reconciliation boundary: `lib/db.ts` defines feedback/forum IndexedDB stores and `lib/feedbacks/service.ts` plus `lib/forum/service.ts` synchronize pending records. Offline client IDs and unique server indexes provide idempotency where implemented.

Cross-domain denormalization is present:
- `Appointment`, `Feedback`, `ChatMessage`, `ForumPost`, and `ForumComment` copy names or roles rather than always resolving them from `User`.
- `StockItem.quantity` and embedded batch quantities are mutable aggregates with `StockMovement` as append-only history.
- `ForumPost.likesCount/commentsCount` and `ForumComment` status require update consistency.

### Persistence and Migration Risks

1. **HIGH - No versioned migration framework.** Mongoose schema changes are code-only; existing documents are not migrated. Any required backfill, constraint addition, or data type change needs an explicit, reviewed script with preflight and rollback. No migration files or migration runner are present.
2. **HIGH - Destructive seed and ambiguity for re-runs.** `scripts/seed.ts` deletes and recreates core collections unconditionally outside production, risking accidental loss in a development or test database. It must never run against a production URI and should remain guarded; Phase Two should replace it with explicit synthetic fixtures or an idempotent seed.
3. **HIGH - Stock quantity consistency can diverge.** `app/api/stock/route.ts` and `app/api/stock/[id]/route.ts` create/update stock and movement documents separately. A failure between writes can leave quantity, batches, and audit movements out of sync. Stock mutations should use MongoDB transactions or an atomic movement implementation, and tests must simulate partial failure.
4. **HIGH - Transactions require replica set support.** A transaction exists for doctor verification, but stock and other multi-document updates are not transaction-wrapped. MongoDB Atlas/replica-set topology is therefore an operational prerequisite; standalone MongoDB will reject transactions.
5. **MEDIUM - Mongoose index management is not explicitly controlled.** There is no migration-time index plan or startup gate. Unique and partial indexes, TTL indexes, and text indexes should be created through a controlled process; test setup disables `autoIndex`, so test and production index behavior can differ.
6. **MEDIUM - Denormalized names can drift.** Name copies are required for stable historical display, but changes to `User.name` can leave appointments, feedback, chat, and forum records inconsistent. Document whether history must be frozen or whether a rehydrate policy is required.
7. **MEDIUM - Offline reconciliation has two stores.** Browser IndexedDB schema upgrades delete all object stores in the `<4` path, while server data is still authoritative. Forced reconnection or conflict handling is needed for deleted/edited forum and feedback records.
8. **MEDIUM - Forum counters and doctor-comment invariants are non-transactional.** `commentsCount`, `likedBy`, and a single doctor comment per post depend on application writes and indexes. Concurrent writes can drift counters or expose index races.
9. **MEDIUM - Appointment and stock input uses text/string or numeric data with application validation.** Appointment unique-slot validation depends on matching `date`/`time` plus active statuses. Calendar timezone and existing historical rows should be included in migration validation.
10. **MEDIUM - CallSession TTL configuration needs verification.** `purgeAt` TTL behavior can differ by index declaration shape; verify the actual index and retention contract against MongoDB before enabling production cleanup.

## Required DBA Validation for Phase Two

- Record every schema or index change and provide forward/backfill, preflight, rollback, and re-run instructions.
- Add synthetic MongoDB integration fixtures and test index creation explicitly; do not rely on `autoIndex` defaults.
- Wrap stock quantity/batch/movement and any medication creation sequence in one transaction where deployment topology supports it.
- Define conflict resolution and last-write rules for IndexedDB feedback/forum synchronization.
- Verify that unique partial indexes, TTL indexes, text indexes, and compound indexes match runtime queries.
- Confirm MongoDB deployment is a replica set or Atlas cluster before relying on transactions.
- Ensure `MONGODB_URI` is secret-managed and never contains credentials in logs, artifacts, or test output.

## Data Ownership Boundaries and Data Classification

MongoDB is shared and logical ownership is role-based rather than service-isolated. Cross-domain access is common, so authorization must be enforced in API/services in addition to schema references.

### Data Classification & Sensitivity

| Entity/Store | Sensitive Fields | Classification | Controls in Place |
|---|---|---|---|
| `User` | name, email, phone, birthDate, passwordHash, verification/reset tokens | PII; authentication secrets | Password/reset/verification fields use `select: false` in places; no field-level encryption or masking is visible |
| `DoctorVerificationApplication` | personal and professional identity, address, birthDate, license number, private document storage paths | PII; regulated professional identity | Documents described as private; no field-level encryption or document access implementation is documented in the model |
| `DoctorProfile` | address, city, license number, verification state | PII | Stored in MongoDB; no field-level encryption or masking configured |
| `Appointment` | patient/doctor names, reason, notes, cancel reason | PII; potentially PHI | Ownership and API authorization must protect reads/writes; no field-level encryption visible |
| `Prescription` | medication items, dosage, duration, instructions | PII/PHI | Ownership references and API authorization required; no field-level encryption visible |
| `Feedback` | subject, content, user/doctor names, complaint/review | PII; potentially PHI | Server model and API ownership checks must protect it; no field-level encryption visible |
| `ForumPost/Comment/Report` | author identity, post/comment content, report reason | PII; potentially health information | Public/private API status and role controls required; no field-level encryption visible |
| `ChatConversation/ChatMessage/CallSession` | participant IDs, message content, call room metadata | PII; potentially PHI | Membership and API authorization required; no field-level encryption visible |
| `AuthAuditLog` | email, IP, user agent, details, user ID | PII; security telemetry | 365-day TTL; no encryption/masking or log-redaction controls documented in model |
| IndexedDB feedback/forum stores | feedback and forum payloads; pending offline records | PII; potentially PHI | Browser-origin storage only; no explicit encryption-at-rest or retention/eviction policy |
| `Medication/StockItem/StockMovement` | stock locations, quantities, batch data | Operational health inventory | Ownership and approved-doctor authorization required; no field-level encryption needed for this inventory |

No field-level encryption-at-rest or application-level masking is configured in Mongoose schemas. MongoDB transport/storage encryption depends on deployment configuration and cannot be inferred from source alone.

## Verification Evidence

- Static model inventory: 18 Mongoose model files under `models/`.
- MongoDB runtime: `lib/mongodb.ts:3-23`.
- IndexedDB runtime: `lib/db.ts:1-75`.
- Seed baseline: `scripts/seed.ts:15-38` destructive collection cleanup.
- Transaction evidence: doctor verification uses `mongoose.startSession()` and `startTransaction()` in `app/api/admin/doctor-applications/[id]/route.ts:55-185`.
- Replica-set requirement: documented in `README.md:334`.
- Index evidence: 18 model files declare compound, unique, partial, text, and/or TTL indexes.
- No migration tooling or migration directory found.

## Upstream Artifacts Consumed

- `.github/modernize/rearchitecture/artifacts/project-profile.yaml` — project scale and stack context.
- `.github/modernize/rearchitecture/board.md` — discovery task status and run context.
- `.github/modernize/rdv-sante-phase-2-20261201/plan.md` — persistence-related assumptions and validation constraints.

## Evidence Mapping

- Plan database constraint (`MongoDB / Mongoose`) → `lib/mongodb.ts` and `models/*`.
- Plan synthetic-data constraint → seed guard and test MongoDB setup; no production data used.
- Phase-two replica-set/Docker/IaC validation → `README.md:334`, `Dockerfile`, `infra/container-app.bicep`.
- Phase-two API authorization and clinical/workflow coverage → ownership-sensitive collections and required validation findings above.

