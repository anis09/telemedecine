# Modernization Plan: Rdv-Sante

**Project**: Rdv-Sante

## Technical Framework

- **Language**: TypeScript 5.9.3 / Node.js 22.23.4
- **Framework**: Next.js 16 App Router, React 19
- **Build Tool**: npm
- **Database**: MongoDB with Mongoose
- **Key Dependencies**: Socket.IO, Vitest, Tailwind CSS, IndexedDB
- **Runtime shape**: Custom Node.js server (`server.ts`) hosts Next.js and Socket.IO

## Overview

Modernize the assessed application across dependency health, code quality,
security, operational reliability, offline behavior, and cloud-readiness. Preserve
the current product features and custom real-time server while making the
application safer to update, operate, and package for a persistent hosting
environment.

The assessment reports that the production build and 46 tests pass, while lint
has 84 errors and the dependency audit reports nine vulnerabilities, including
one critical and one high. These are assessment-time findings; rerun the
corresponding checks before and during implementation.

## Migration Impact Summary

| Application | Original Service | New Azure Service | Authentication | Comments |
|-------------|------------------|-------------------|----------------|----------|
| Rdv-Sante | Node.js custom server | Not selected | Existing cookie auth | Hosting target remains open |

No Azure resource provisioning or deployment target is selected in this plan.
The assessment names multiple possible hosts, but the persistent Socket.IO
runtime, WebSocket support, and routing requirements must be resolved before
choosing one.

## Scope and Phases

1. **Dependency baseline** — apply compatible patch/minor updates, then handle
   the identified major toolchain migrations as a separate gated upgrade.
2. **Application hardening** — resolve lint blockers; verify CSRF, real-time
   authentication/origin controls, trusted-proxy rate limiting, production
   configuration, offline conflict handling, and PWA cache coverage.
3. **Operational readiness** — establish health/readiness and observability,
   and make CI validate lint, tests, build, and runtime smoke behavior.
4. **Security gate** — remediate dependency CVEs after dependency and code
   changes, then confirm the final dependency audit and application checks.
5. **Packaging readiness** — containerize the custom server and document a
   persistent hosting topology that supports Socket.IO/WebSockets. Actual
   resource provisioning and deployment are out of scope until the target is
   chosen.

Tasks are intentionally sequenced to avoid concurrent edits to shared
application files. The task-level dependencies and acceptance criteria are in
`.metadata/tasks.json`.

## Validation Approach

Use the existing project checks (`npm run lint`, `npm test`, `npm run build`)
after relevant changes. Add targeted tests for the changed security, runtime
configuration, synchronization, and readiness behavior. Confirm the final
dependency audit is clear of known critical/high advisories and run a smoke
check against the packaged custom-server runtime. Do not treat the assessment's
existing passing build/tests as post-modernization evidence.

## Open Questions & Questionnaire

- [ ] Which persistent Azure hosting target and deployment strategy should be
  used (for example, Container Apps, App Service, or AKS)?
- [ ] Should infrastructure-as-code and actual resource provisioning be added
  after the hosting target, region, and resource ownership are confirmed?
- [ ] What is the approved external-dependency strategy for offline conflict
  resolution and integration/runtime verification?
