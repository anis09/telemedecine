# Modernization Implementation Plan: Rdv-Sante

**Project:** Rdv-Sante  
**Workspace:** `C:\Users\21652\rdv-sante-main`  
**Assessment basis:** `.github/modernize/assessment/reports/report-20261201161412/js-assessment-report.md`  
**Supplementary context:** `.github/modernize/rdv-sante-modernization-20261201/plan.md`

## Technical Framework

- **Language:** TypeScript 5.9.3 / Node.js 22.23.4
- **Framework:** Next.js 16 App Router / React 19
- **Build and package manager:** npm
- **Database:** MongoDB with Mongoose
- **Runtime:** Custom Node.js server hosting Next.js and Socket.IO
- **Other key components:** Vitest, Tailwind CSS, IndexedDB, PWA service worker

## Overview

Make the telemedicine application ready for reliable production deployment while
preserving its existing patient, doctor, administrator, offline, and real-time
features. The plan addresses the assessment's lint gate, TypeScript 7
readiness/upgrade, deployment packaging, runtime configuration, forum
persistence, operational readiness, and missing authenticated browser-flow
coverage. It also incorporates related cloud-readiness findings and verifies
carry-forward dependency-security findings from the earlier workspace plan.

Work proceeds from the compiler/dependency and code-quality baseline through
application behavior and runtime readiness, then packaging, infrastructure
templates, and gated CI/CD deployment validation. No resources are provisioned
by this plan. A persistent Node.js hosting target that supports WebSockets is
required; Azure Container Apps is a candidate, not a confirmed selection.

## Migration Impact Summary

| Application | Current runtime | Planned outcome | Authentication | Comments |
|---|---|---|---|---|
| Rdv-Sante | Custom Node.js / Socket.IO | Persistent WebSocket-capable host | Existing cookie auth | Azure host is unselected |
| Rdv-Sante | IndexedDB forum state | Shared server-backed persistence | Existing application auth | Define offline conflict behavior |
| Rdv-Sante | Manual/local operations | Container, IaC, CI/CD readiness | Deployment secrets externalized | No provisioning in this plan |

## Scope and Phases

### Compiler, dependencies, and code quality

Establish whether the requested TypeScript 7 migration is production-ready and
compatible with the current Next.js toolchain. Upgrade when supported; otherwise
produce a documented readiness outcome and a clear adoption gate rather than
leaving the application on an unverified compiler. Apply compatible dependency
updates separately, resolve the reported lint errors without weakening valid
rules, and address build/test-runner diagnostics.

### Application behavior and operational reliability

Validate production configuration at startup without exposing secret values.
Make MongoDB the shared source of truth for forum content while retaining safe
offline drafts and an explicit conflict policy: use optimistic concurrency,
preserve both versions, and surface conflicts for user resolution rather than
silently applying last-write-wins. Preserve medication and stock history when
records are retired. Define and test Socket.IO authentication, allowed origins,
trusted-proxy behavior, and scaling requirements.

Add readiness/health behavior and operational diagnostics for the custom server.
Create authenticated browser flows for the patient, doctor, and administrator
surfaces using test identities and non-production data. Investigate the
assessment's request-dependent route/build diagnostics and Vitest configuration
warning, and make their intended runtime behavior explicit.

### Packaging, infrastructure, and delivery

Package the custom server in a production container and verify that the image
starts with WebSocket support and the readiness check. Add CI validation for
lint, tests, build, container build, and startup/deployment smoke checks. Add
target-specific IaC templates and a gated staging deployment path; keep resource
provisioning disabled until the hosting target, region, and environment
ownership are confirmed.

### Carry-forward security validation

The current assessment explicitly omitted a security-domain scan. The previous
workspace plan recorded npm audit findings, including critical/high advisories.
Treat those as historical and unverified: refresh the dependency audit after
dependency changes, remediate only findings confirmed by the fresh scan, and do
not represent this plan as a broader application security audit.

## Validation Approach

The assessment baseline is 7 Vitest files / 46 passing tests and a successful
production build, with 117 lint findings (84 errors, 33 warnings). Re-run
baseline checks before changes. At completion require clean configured lint,
passing unit/API and authenticated browser tests, a successful production
build, successful container startup and readiness checks, and successful
staging deployment smoke tests when an approved staging target is available.
Validate TypeScript 7 compatibility before and after the compiler migration;
if blocked by upstream/toolchain support, record the compatibility evidence and
leave the compiler upgrade explicitly gated. Re-run dependency audit after
dependency changes and report any residual findings.

## Assumptions and Constraints

- Preserve the custom `server.ts` entry point; `next start` alone is not assumed
  to provide the required Socket.IO behavior.
- Keep secrets and connection strings out of source control, plans, CI logs, and
  test fixtures. Use external deployment secret configuration.
- Browser tests use synthetic accounts and non-production data only.
- IaC generation is in scope; cloud resource provisioning and a live production
  rollout are not authorized by this plan.
- There is no `.github/modernize/rulebook/` folder in the workspace.

## Open Questions & Questionnaire

- [ ] Confirm the persistent Azure hosting target (Container Apps is a candidate;
  App Service with a custom container is another option), region, and scaling
  requirements.
- [ ] Identify the approved staging environment and who owns its secrets and
  deployment approvals.
- [ ] Confirm whether the proposed optimistic-concurrency conflict policy
  (preserve both versions and request user resolution) matches product
  expectations.
- [ ] Confirm MongoDB hosting, replica-set/transaction requirements, and
  backup/restore ownership for production.
