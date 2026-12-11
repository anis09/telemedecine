---
schema: clarification-answers/v1
status: submitted
generated_at: "2026-12-01T15:35:31.316Z"
scope: [frontend, backend, generic]
questions_file: clarification-questions.json
---

# Rearchitecture Clarification Answers

## 🖥️ Frontend

- **F1** Which target frontend framework and version should the rewrite use?
  - answer: Next.js 16 / React 19 / TypeScript
  - source: user
- **F2** What target component or UI library should the modernized frontend use?
  - answer: MUI
  - source: user
- **F3** Where are screenshots, recordings, or live URLs for the current UI?
  - answer: _none_
  - source: skipped (required, no default — blocking gap)
- **F4** What design system or design-token source should guide the rewrite?
  - answer: Create a new design system
  - source: user
- **F5** Which accessibility standard should the modernized frontend target?
  - answer: WCAG 2.1 AA
  - source: user
- **F6** Which browser and runtime targets must be supported?
  - answer: Modern evergreen
  - source: user
- **F7** What responsive or adaptive layout strategy should be used?
  - answer: Match current layout exactly
  - source: user
- **F8** Which locales are in scope?
  - answer: Preserve current locales
  - source: user
- **F9** What client-side state management preference should the rewrite use?
  - answer: Preserve existing pattern
  - source: user
- **F10** Which routing library or strategy should the rewrite use?
  - answer: Next.js App Router
  - source: user

## ⚙️ Backend

- **B1** Which target backend framework and version should run the server and Socket.IO integration?
  - answer: Preserve custom Node.js/Socket.IO server
  - source: user
- **B2** Must existing REST, Socket.IO, payload, route, and status-code contracts remain unchanged?
  - answer: must preserve
  - source: user
- **B3** How should MongoDB/Mongoose data be migrated or preserved?
  - answer: in-place
  - source: user
- **B4** What authentication and authorization mechanism must the rewrite preserve or adopt?
  - answer: Preserve existing auth mechanism
  - source: user
- **B5** What latency, throughput, availability, or other SLA targets must the migration meet?
  - answer: match current production baseline; no regression
  - source: default applied

## 📋 General

- **G1** What outcome defines successful completion?
  - answer: Feature parity with preserved existing behavior
  - source: user
- **G2** Which components or behaviors must not be changed?
  - answer: IaC and hosting provisioning are out of scope until concrete target configuration is confirmed
  - source: user
- **G3** What must be true of the existing test suite after migration?
  - answer: must pass
  - source: user
- **G4** Where should the rewritten code be produced?
  - answer: in-place
  - source: user
- **G5** Are there any other requirements, exclusions, dependencies, compliance rules, or operational constraints we should account for?
  - answer: None beyond the decisions listed in this specification.
  - source: user
