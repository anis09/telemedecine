# RDV Santé Feature Diagnostic

## Scope and method

This is a source-level functional inventory of the current application: 44 App Router pages, 43 API route files, 18 Mongoose models, and the related client services and components. It records feature coverage and implementation gaps; it is not a penetration test, production-data review, or end-to-end browser certification.

## Executive summary

- The application has working feature slices for appointment booking, doctor verification and scheduling, feedback, medication catalog, stock, prescriptions, chat/calls, notifications, and a forum.
- CRUD coverage is uneven. Several domains already have create/read/update/delete or domain-specific equivalents; other features intentionally use workflows such as cancel, approve, respond, or mark-read rather than generic CRUD.
- The forum is the largest functional gap: questions and replies are stored in browser IndexedDB. Its “sync” function only marks local records as synced; the only forum API route is photo analysis. Forum content is therefore not a shared server-backed source of truth.
- Two delete paths risk erasing operational history: stock deletion also deletes all stock movements, and medication deletion removes catalog records referenced by prescriptions.
- Appointment consultation was implemented by loading the full list and finding the record client-side. This pass adds an owner-scoped single-record endpoint and a DELETE endpoint that cancels, rather than physically removes, an appointment.
- The repository has focused unit and integration tests, but no broad authenticated browser-flow suite was identified during this inventory.

## Feature coverage

| Feature | Current operations and behavior | Diagnostic |
|---|---|---|
| Authentication and account | Registration, login, refresh, logout, email verification, password reset, and current-session lookup are implemented. | No self-service account/profile update or account-closure flow was identified. |
| Patient appointments | Patients can create and list appointments, consult details, edit pending appointments, and cancel pending or accepted appointments. | Added `GET /api/appointments/[id]`, scoped to the current patient or doctor, and `DELETE /api/appointments/[id]` as a soft cancellation. Accepted appointments remain non-reschedulable; cancellation retains the record and releases the active reservation status. |
| Doctor directory and availability | Doctor listing and availability are read endpoints. Approved doctors can read/update their own profile and work schedule. | No profile deletion exists; that is appropriate for a verified professional record. Schedule changes can affect upcoming appointments and already report appointments outside the new schedule. |
| Doctor verification and administration | Admin pages list applications/doctors and support state transitions such as approval, rejection, correction request, suspension, and reinstatement. Dashboard statistics/activity are read-only. | Verification is a controlled workflow, not generic CRUD. Application and user history should remain auditable. |
| Feedback and complaints | Patients create and edit feedback; doctors respond and advance complaint status; authorized authors/admins can delete. A local offline queue synchronizes feedback with the server. | CRUD is substantially present. The admin listing UI is absent, and the list API currently filters non-doctors as though they were patients, so the admin “all feedback” view is not backed by an all-feedback query. |
| Forum | The client service supports creating, reading, updating, and deleting questions/replies with ownership and role rules. | Data is local-only in IndexedDB. `syncPendingForum()` only changes local status; there is no server persistence or cross-device synchronization for posts/replies. Forum Mongoose models exist but are not used by forum CRUD routes. |
| Prescriptions | Doctors create prescriptions; patients/doctors can list and consult them; doctors can cancel prescriptions. | No edit endpoint exists. Issued prescriptions should remain immutable; corrections should be represented as a documented amendment/reissue rather than overwriting the clinical record. |
| Medication catalog | Approved doctors can list/create/read/update/delete catalog entries; the doctor UI exposes these actions. | Delete currently physically removes a medication even when a prescription refers to it. Prefer deactivation/archiving so historical prescriptions remain resolvable. |
| Doctor stock | Approved doctors can list/create/read/update/delete stock items, adjust quantities and batches, and read movement history. | Delete physically removes the item and all movement records. This conflicts with the stock-movement model’s append-only journal contract and should be replaced with archival that preserves movement history. |
| Chat, calls, presence | Conversations and messages support list/create/read/send; calls support initiation and state updates. Authenticated presence and delivery/read behavior have focused tests from the prior work. | Generic message edit/delete is not present. That is a reasonable default for a clinical communication history; any removal policy should be an explicit, audited workflow. |
| Notifications | Users can list, mark one/all as read, and delete their notifications. | Domain-appropriate actions are present; generic editing is not needed. |
| Offline/PWA | The app includes PWA registration/offline-related pages and IndexedDB storage for feedback/forum data. | Feedback has a server sync path; forum does not. The word “synced” for forum records currently does not mean server synchronization. |

## Highest-priority findings

1. **High — Forum data is not persisted centrally.** Implement server-backed question/reply storage and reconcile offline changes before presenting forum content as synced across users/devices.
2. **High — Stock deletion destroys the movement journal.** Archive stock items without deleting their movement records; preserve a clear restore/re-entry behavior.
3. **High — Medication deletion can break prescription history.** Deactivate catalog entries instead of deleting referenced medication records.
4. **Medium — Admin feedback access is incomplete.** Add an explicit admin list route/query and UI only if an admin moderation workflow is required.
5. **Medium — Patient account management is missing.** Define editable profile fields and account closure/retention rules before adding these actions.
6. **Medium — Prescription corrections need a workflow.** Preserve issued records and add amendments/reissues only after the clinical and authorization rules are specified.
7. **Low — Appointment record retrieval was list-dependent.** Addressed in this pass with an owner-scoped detail endpoint; both appointment deletion and the existing cancel controls now use soft cancellation.

## Appointment behavior added in this pass

- `GET /api/appointments/[id]` returns a record only to its patient or assigned doctor and returns 404 for another user's record.
- `DELETE /api/appointments/[id]` uses the existing cancellation transition, notification, and availability-update path. It does not delete the MongoDB document.
- Patient cancellation controls call the DELETE endpoint. The optional patient-provided cancellation reason is retained.
- Focused API tests cover owner-only consultation and cancellation without physical deletion.

## Validation boundaries

The inventory is based on source inspection. It does not verify production credentials/data, all role combinations in a browser, external email delivery, actual camera/microphone behavior, or multi-device forum behavior. Run the project test/build checks before release and add browser flows for the business-critical appointment, prescription, stock, and forum journeys.

## Checks run for this pass

- `npm test`: passed, 42 tests across 5 files.
- `npx tsc --noEmit`: passed.
- Targeted ESLint on changed application/test files: passed.
- `npm run build`: exited successfully. Next.js printed request-dependent route prerender diagnostics for authenticated API routes.
- `npm run lint`: failed repository-wide with 88 errors and 33 warnings. The reported errors are outside the files changed in this pass; they were not expanded into unrelated cleanup.
