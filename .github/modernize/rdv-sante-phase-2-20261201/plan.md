# Modernization Plan: Rdv-Sante — Phase 2

**Project:** Rdv-Sante  
**Workspace:** `C:\Users\21652\rdv-sante-main`  
**Starting point:** existing workspace at commit `3f33a36`  
**Carry-forward:** `.github/modernize/rdv-sante-modernization-20261201/plan.md` and
`.github/modernize/rdv-sante-modernization-20261201/.metadata/tasks.json`

## Technical Framework

- **Language:** TypeScript 5.9.3 / Node.js 22
- **Framework:** Next.js 16 App Router / React 19
- **Build:** npm
- **Database:** MongoDB / Mongoose
- **UI:** Existing application styling; MUI is the required phase-two UI system
- **Test stack:** Vitest, API tests, Playwright
- **Runtime:** Custom Node server with Socket.IO and PWA/offline support

## Overview

Phase 2 completes the interface and verification work on the existing
modernization baseline. It will establish a clean ESLint gate without rule
suppression, standardize all public, patient, doctor, and administrator
interfaces on MUI, and demonstrate feature parity and role authorization across
the application. Automated checks will cover public and authenticated screens,
API authorization, core clinical and administrative workflows, and the
custom-server runtime.

The prior plan/checkpoint records its 14 tasks as implemented with environment
gaps. This phase carries that work forward but revalidates the present
workspace rather than treating historical results as proof. TypeScript 7 stays
gated: do not upgrade it in this phase unless the explicit compatibility gate
is met and separately authorized. Review and document Docker/IaC constraints;
do not provision cloud resources, deploy to production, or use production
data.

## Migration Impact Summary

| Area | Current state | Phase-two outcome | Constraint |
|---|---|---|---|
| Public and role-based UI | Existing Next.js interfaces | MUI across all surfaces | Preserve behavior |
| Quality gate | Lint requires revalidation | Clean ESLint, no suppressions | Do not weaken rules |
| API and authorization | Existing route handlers | Route and role coverage | Synthetic data only |
| Browser verification | Existing Playwright setup | PATIENT, DOCTOR, ADMIN flows | No production services |
| Docker and IaC | Dockerfile and Bicep exist | Review and document blockers | No provisioning |

## Scope and Phases

### Baseline and quality gate

Record the current revision, carry-forward status, available routes, API
handlers, test commands, and existing Docker/IaC artifacts. Establish the
current behavior and feature checklist before UI changes. Fix lint findings
using maintainable code changes only; do not suppress rules or reduce the
configured rule set to obtain a passing result.

### MUI interface modernization and feature parity

Apply a coherent MUI design system to every public page and every patient,
doctor, and administrator page, including shared layouts, navigation, forms,
tables, dialogs, status displays, and chat/forum surfaces. Preserve existing
workflows and data behavior, including appointment management, doctor
verification, prescriptions, stock, feedback, forum/offline synchronization,
chat, calls, notifications, and administrative management. Validate responsive
layouts, keyboard operation, focus visibility, semantic controls, and
loading/empty/error states.

### API, authorization, and workflow verification

Inventory every `app/api/**/route.ts` handler and supported method, then verify
its expected public/authenticated access, role restriction, ownership boundary,
validation, and failure response. Exercise the listed business domains with
isolated test data. Extend authenticated Playwright coverage for PATIENT,
DOCTOR, and ADMIN, including access denial and session behavior; check every
interface route and exercise representative controls and domain workflows.

### Final verification and environment blockers

Run lint, unit, API/integration, browser, and production-build checks. Review
the existing Dockerfile and `infra/container-app.bicep`; document build/runtime
or deployment blockers and any approvals or configuration prerequisites still
needed. Cloud provisioning and production-data access remain out of scope.

## Validation Approach

Completion requires:

- `npm run lint` passes with no errors or warnings and no ESLint rule
  suppression added or used to hide findings.
- `npm test`, `npm run test:api`, and `npm run test:browser` pass with
  deterministic, isolated test data.
- `npm run build` succeeds.
- Browser coverage visits all public and role-specific interfaces; key
  workflows and role boundaries are exercised for PATIENT, DOCTOR, and ADMIN.
- API tests cover every route handler and supported method, with explicit
  unauthenticated, wrong-role, wrong-owner, valid, and invalid-input cases as
  applicable.
- Tests cover appointments, verification, prescriptions, stock, feedback,
  forum/offline sync, chat, calls, notifications, and admin management.
- Docker/IaC review findings and remaining environment blockers are recorded.
  Do not provision resources or run tests against production data.
- TypeScript 7 remains unchanged unless its gate is explicitly satisfied;
  otherwise record the compatibility evidence and defer adoption.

## Assumptions and Constraints

- The working baseline is commit `3f33a36`; execution must first confirm the
  checked-out source and preserve unrelated user changes.
- Existing modernization tasks and their reported completion are carry-forward
  context, not a substitute for phase-two validation.
- MUI is required for all application interfaces; visual modernization must
  not remove or alter existing product capabilities.
- Use only synthetic or isolated test data and non-production services.
- Dockerfile and Bicep artifacts currently exist and must be inspected rather
  than assumed complete or absent.
- No cloud resources will be provisioned and no production deployment or
  production-data modification is authorized.
- TypeScript 7 adoption remains gated on demonstrated ecosystem compatibility
  and explicit approval; no compiler upgrade is implied by this plan.
