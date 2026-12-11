# Requirements Quality Checklist

## Scope Baseline

- [x] Scope baseline identifies discovery method and inventory totals.
- [x] Existing public, PATIENT, DOCTOR, and ADMIN surfaces are represented.
- [x] Existing API route families are represented.
- [x] Browser and API verification boundaries are explicit.
- [x] Synthetic-only data and no-production-data constraints are explicit.

## Requirement ID Coverage

- [x] Every requirement uses REQ-XXX format.
- [x] Requirement IDs are unique and sequential.
- [x] Functional requirements are separated from success criteria.

## Testability

- [x] Every functional requirement describes observable behavior.
- [x] Acceptance scenarios use Given-When-Then structure.
- [x] Cross-role and wrong-owner behavior has explicit acceptance coverage.
- [x] Loading, empty, error, and offline states are covered.

## Completeness

- [x] P1/P2 user scenarios cover account, patient, doctor, admin, communication, and offline behavior.
- [x] Public and role-specific interface route groups are included.
- [x] Named Phase Two workflow domains are included.
- [x] API authorization and ownership boundaries are included.
- [x] Success criteria are measurable and technology-agnostic.

## Constitution and Clarification Alignment

- [x] MUI is required without changing existing behavior.
- [x] WCAG 2.1 AA, keyboard, focus, responsive, and modern evergreen browser outcomes are included.
- [x] Existing Next.js App Router, custom server, Socket.IO, auth, and API contracts are preserved.
- [x] Match-current-production-baseline SLA default is represented as no regression.
- [x] Screenshot/visual evidence gap is recorded as a known risk.
- [x] IaC and hosting provisioning remain out of scope.
- [x] TypeScript 7 remains gated.

## Inventory Risk Register

- [ ] Admin feedback all-record access is not confirmed by a dedicated UI/API workflow.
- [ ] Forum remains local-only in IndexedDB and is not a shared server-backed source.
- [ ] Stock deletion history, medication archival, and prescription reissue semantics require implementation confirmation.
- [ ] Screenshot evidence is unavailable, so exact visual reproduction cannot be certified.
