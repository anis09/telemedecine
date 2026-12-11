# t1 — Feature and Workflow Inventory

## Summary

PM inventory for Phase Two. It identifies 49 interface routes across public,
PATIENT, DOCTOR, and ADMIN surfaces; 56 API route files; and the workflows that
must retain feature parity during modernization.

## Deliverables

- [spec.md](./spec.md) — feature specification and acceptance inventory
- [requirements-checklist.md](./requirements-checklist.md) — requirement quality and traceability checklist

## Upstream Artifacts Consumed

- `rdv-sante-phase-2-20261201/plan.md` — Phase Two scope and validation outcomes
- `.github/modernize/rearchitecture/clarification.md` — resolved accessibility, framework, routing, parity, SLA, and out-of-scope decisions
- `.github/modernize/assessment/reports/report-20261120152227/feature-diagnostic.md` — existing feature/API/domain evidence
- `rdv-sante-modernization-20261201/plan.md` — carry-forward modernization context
- `rdv-sante-modernization-20261201/.metadata/tasks.json` — carry-forward task scope

## Evidence Mapping

- Feature diagnostic `Feature coverage` and `Highest-priority findings` → `spec.md` functional domains and parity requirements
- Feature diagnostic `Appointment behavior added in this pass` → `REQ-013` owner-scoped detail/cancellation behavior
- Phase Two plan `MUI interface modernization and feature parity` → `REQ-001` through `REQ-008`
- Phase Two plan `API, authorization, and workflow verification` → `REQ-009` through `REQ-016`
- Clarification `Accessibility: WCAG 2.1 AA`, `Component library: MUI`, `Routing: App Router` → UI and success criteria
- Clarification `Out of scope: IaC and hosting provisioning` → Docker/IaC as review-only Phase Two outcome
