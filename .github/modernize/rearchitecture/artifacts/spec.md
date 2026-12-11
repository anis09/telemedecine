# Feature Specification: Phase Two Feature Parity and Role Modernization

**Feature Branch**: `modernize/rdv-sante-20261201`
**Created**: 2026-12-01
**Status**: Draft
**Input**: Inventory existing features, workflows, screens, and API behavior for Phase Two

## Scope Baseline

- **Discovery method**: Consolidated the existing feature diagnostic, Phase Two and carry-forward plans, clarification decisions, and route/page inventories. Source code was not reinterpreted where prebuilt research already provided the feature evidence.
- **Total items discovered**: 49 interface routes and 56 API route files
- **Items in scope**: 49 interface routes, 56 API route files, and all named clinical, social, real-time, offline, notification, and administration workflows

Assumed visual screenshots remain unavailable, as recorded in the clarification.
The modernized interface must match current behavior rather than invent a new
product flow.

## User Scenarios & Testing

### User Story 1 - Public visitor registers, signs in, and recovers access (Priority: P1)

A public visitor can open the landing, registration, login, password-recovery,
email-verification, account-reset, offline, and verification-status surfaces,
and complete the corresponding account flows.

**Why this priority**: Account entry is prerequisite to every role workflow.

**Independent Test**: In an isolated environment, register and verify an account,
log in, recover a password, log out, and verify denied access to protected routes.

**Acceptance Scenarios**:

1. **Given** a public visitor, **When** they use registration or login, **Then** valid requests expose the appropriate role entry route and invalid requests show actionable errors.
2. **Given** an authenticated or unauthenticated session, **When** a protected route is opened directly, **Then** the system applies the same role and session rules as normal navigation.
3. **Given** email or password recovery, **When** a valid request is submitted, **Then** the available recovery state is clear and no account information is disclosed unnecessarily.

### User Story 2 - Patient manages appointments and clinical information (Priority: P1)

A PATIENT can view the patient dashboard, create, list, inspect, modify pending,
and cancel pending or accepted appointments; review prescriptions; submit,
edit, and track feedback; use forum features; exchange messages/calls; and view
notifications.

**Why this priority**: Patient booking and clinical follow-up are core product
capabilities and must remain complete after UI changes.

**Independent Test**: A synthetic patient completes an appointment lifecycle,
opens prescription information, submits feedback, and visits each patient route.

**Acceptance Scenarios**:

1. **Given** a patient has an available slot, **When** they create an appointment, **Then** the appointment is associated with the patient and exposed through patient and assigned-doctor views.
2. **Given** a pending or accepted appointment, **When** the patient cancels it, **Then** the record remains for history and the active reservation is released.
3. **Given** another user's appointment or prescription, **When** it is requested directly, **Then** access is denied or the resource is not disclosed.

### User Story 3 - Doctor verifies, prescribes, and manages clinical operations (Priority: P1)

A DOCTOR can manage profile and availability, view appointment operations,
create and cancel prescriptions, manage medication catalog and stock, respond
to feedback, use forum/chat/calls, and review notifications.

**Why this priority**: Doctors perform sensitive clinical and operational
actions whose authorization and feature parity are release-critical.

**Independent Test**: A synthetic approved doctor completes profile, schedule,
prescription, stock, feedback, and messaging representative workflows.

**Acceptance Scenarios**:

1. **Given** an approved doctor, **When** they update their schedule or stock, **Then** changes affect only their own resources and remain visible consistently.
2. **Given** a prescription or stock record, **When** the doctor performs a domain action, **Then** historical data is preserved and sensitive operations remain role and ownership restricted.
3. **Given** an unapproved or rejected doctor, **When** they open doctor-only surfaces or mutations, **Then** access follows verification and role rules.

### User Story 4 - Administrator oversees applications and operations (Priority: P1)

An ADMIN can inspect dashboard and activity information; manage users, doctor
applications, doctors, appointments, announcements, feedback, support, chat,
and notifications.

**Why this priority**: Administrative workflows control account state and
regulated business operations.

**Independent Test**: A synthetic administrator loads all admin routes and
performs representative approval, suspension, appointment, announcement,
support, and user-management actions.

**Acceptance Scenarios**:

1. **Given** an admin, **When** they review doctor applications, **Then** approval, rejection, correction, suspension, and reinstatement remain auditable.
2. **Given** a patient or doctor resource, **When** an admin performs a permitted management action, **Then** the update is explicit and does not bypass required business validation.
3. **Given** a patient or doctor user, **When** they open an admin-only route or mutation, **Then** access is denied.

### User Story 5 - Users exchange and retain communication context (Priority: P2)

Users can list conversations, send messages, mark read state, receive
notifications, initiate calls, inspect pending calls, and use real-time presence
and typing behavior when available.

**Why this priority**: Chat/calls connect role workflows but must not weaken
session or ownership boundaries.

**Independent Test**: Two synthetic role accounts exchange messages, perform
read transitions, receive a notification, and use call state endpoints.

**Acceptance Scenarios**:

1. **Given** an authenticated participant, **When** they open a conversation, **Then** only participants receive its messages and stream state.
2. **Given** a notification or call, **When** its state changes, **Then** authorized participants see the updated state and unauthorized users receive no data.

### User Story 6 - Users use forum and offline feedback behavior (Priority: P2)

Patients and doctors can browse and interact with forum content; patients can
create feedback and queue it offline; the app exposes offline/PWA behavior
without presenting queued forum records as centrally synchronized.

**Why this priority**: Offline behavior is existing product functionality and
the current forum/server mismatch must remain explicit until corrected.

**Independent Test**: Synthetic users create feedback with network loss and
then restore connectivity; forum behavior is validated according to the
documented local-versus-server state.

**Acceptance Scenarios**:

1. **Given** feedback is entered offline, **When** connectivity returns, **Then** queued feedback synchronizes once and does not duplicate records.
2. **Given** forum records exist locally, **When** “sync” is selected, **Then** the user is not falsely led to believe those records are shared server data.

## Edge Cases

- Expired or revoked sessions must not permit direct-route access or mutation.
- Wrong-role and wrong-owner requests must not disclose matching resource data.
- Invalid input must preserve form state, show actionable feedback, and make no partial mutation.
- Loading, empty, success, and failure states must remain perceivable and keyboard accessible.
- Deep links must resolve to the correct role state or an appropriate denied/unauthorized state.
- Partial or lost network connectivity must not create duplicate appointments, feedback, prescriptions, or stock movements.
- Clinical or operational history must not be destroyed by cancellation or catalog cleanup.
- External email, Jitsi, and real-time services may be unavailable; the UI must expose isolated or degraded behavior.

## Requirements

### Functional Requirements

- **REQ-001**: The system MUST provide all 49 existing interface routes with a clear public, PATIENT, DOCTOR, or ADMIN role surface.
- **REQ-002**: Public entry surfaces MUST preserve registration, login, logout, email verification, password reset, and current-session behavior.
- **REQ-003**: Every public and role interface MUST use a consistent MUI design system and responsive layouts.
- **REQ-004**: Every interface MUST provide accessible labels, semantics, keyboard operation, visible focus, and loading/empty/error states compatible with WCAG 2.1 AA.
- **REQ-005**: The PATIENT interface MUST preserve appointment, prescription, feedback, forum, chat, call, notification, and offline behavior.
- **REQ-006**: The DOCTOR interface MUST preserve verification, profile, schedule, appointment, prescription, medication, stock, feedback, forum, chat, call, and notification behavior.
- **REQ-007**: The ADMIN interface MUST preserve dashboard, activity, user, doctor, application, appointment, announcement, support, chat, and notification behavior.
- **REQ-008**: A responsive redesign MUST NOT remove an inventoried capability.
- **REQ-009**: All 56 API route files and every supported HTTP method MUST have deterministic automated authorization coverage.
- **REQ-010**: API behavior MUST distinguish public, authenticated, role-restricted, and ownership-scoped access.
- **REQ-011**: Mutating requests MUST reject unauthorized callers and invalid input without partial data changes.
- **REQ-012**: Authentication endpoints MUST preserve login, refresh, logout, registration, email verification, password recovery, reset, and current-session behavior.
- **REQ-013**: Appointment consultation and cancellation MUST remain owner-scoped to the patient or assigned doctor and cancellation MUST preserve the appointment record.
- **REQ-014**: Doctor verification, profile, schedule, prescription, medication, and stock workflows MUST enforce verification, role, and ownership boundaries.
- **REQ-015**: Feedback, forum, chat, calls, and notifications MUST enforce the applicable author, participant, role, and read-state rules.
- **REQ-016**: Administrative list and transition operations MUST preserve audit or operational history and reject unauthorized role access.
- **REQ-017**: Forum behavior MUST remain honest about local IndexedDB persistence; a record may not be described as centrally synchronized while no server-backed forum CRUD exists.
- **REQ-018**: Stock deletion MUST not destroy append-only movement history; medication and prescription history MUST remain resolvable.
- **REQ-019**: The solution MUST preserve the custom Node.js, Next.js, and Socket.IO runtime shape and PWA/offline behavior.
- **REQ-020**: Docker/IaC work MUST be review-only in this phase unless later authorization explicitly permits provisioning or deployment.
- **REQ-021**: TypeScript 7 adoption MUST remain gated until ecosystem compatibility and explicit approval are demonstrated.
- **REQ-022**: Verification MUST use synthetic isolated identities and data, never production accounts or data.

### Key Entities

- **User**: Authenticated identity with role and account state.
- **Doctor Application**: Verification and review state, audit transitions, and associated doctor data.
- **Appointment**: Patient/doctor relationship, schedule, status, and cancellation history.
- **Prescription**: Doctor-issued clinical record with patient/medication context.
- **Medication**: Doctor-managed catalog entry whose history must remain resolvable.
- **Stock Item and Movement**: Inventory quantity/batch state and append-only history.
- **Feedback**: Patient-submitted issue, optional doctor response, status, and offline queue state.
- **Forum Question/Reply**: Existing browser-local social records and explicit sync state.
- **Conversation/Message/Call**: Role participants, message and read state, and call state.
- **Notification**: User-targeted event, read state, and deletion behavior.

## Success Criteria

### Measurable Outcomes

- **SC-001**: Every inventoried public and role route renders its expected role surface and has no unhandled missing capability.
- **SC-002**: 100% of API route files and their supported methods have automated public/authenticated/role/ownership cases where applicable.
- **SC-003**: PATIENT, DOCTOR, and ADMIN deep-link and cross-role denial scenarios are all demonstrably blocked or redirected.
- **SC-004**: Existing appointment, verification, prescription, medication, stock, feedback, forum/offline, chat/call, notification, and admin workflows remain accessible.
- **SC-005**: Browser verification completes at desktop and mobile viewport sizes and reports no keyboard or visible-focus blocker.
- **SC-006**: Lint, unit/API, browser, and production-build verification return pass results or explicitly evidenced external blockers.
- **SC-007**: Docker/IaC review identifies any runtime, secret, WebSocket, health, scaling, or networking blocker without provisioning or data changes.
- **SC-008**: TypeScript 7 is unchanged unless the compatibility gate is met and approval is recorded.
