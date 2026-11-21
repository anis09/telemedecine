# Rdv-Sante — Audit Revalidation & Fixing Plan

**Status:** Revalidation complete. No source files modified.  
**Method:** Every finding from the initial audit was traced to actual implementation. Frontend API calls were matched against route files on disk. Test files were read to confirm expected endpoints.

---

## Step 1 — Revalidation of All Prior Findings

### Bug Inventory Revalidation (B1–B14)

| ID | Original Finding | Revalidation | Classification | Evidence |
|----|-----------------|--------------|----------------|----------|
| B1 | `app/api/appointments/route.ts` missing GET/PUT/DELETE collection ops | **Route EXISTS** with GET (list), POST (create). `[id]/route.ts` EXISTS with GET, PATCH, DELETE. | **FALSE POSITIVE** | `app/api/appointments/route.ts:15-116`, `app/api/appointments/[id]/route.ts:40-239`. Frontend `lib/useAppointments.ts:26,50,62,71` calls these exact endpoints. |
| B2 | `app/api/chat/conversations/route.ts` missing GET/POST | **Route EXISTS** with GET (list) and POST (create). | **FALSE POSITIVE** | `app/api/chat/conversations/route.ts:5-59`. Frontend `components/chat/ChatApp.tsx:41,108` calls these. |
| B3 | `app/api/chat/conversations/[id]/route.ts` missing | Base `[id]/route.ts` does **NOT exist**, but sub-routes exist: `[id]/messages/route.ts` (GET/POST), `[id]/read/route.ts` (POST), `[id]/stream/route.ts` (GET), `[id]/call/route.ts` (POST/PATCH). Frontend only calls sub-routes, never the base. | **FALSE POSITIVE** (no functional gap) | `app/api/chat/conversations/[id]/messages/route.ts`, `[id]/read/route.ts`, `[id]/stream/route.ts`, `[id]/call/route.ts`. Frontend calls match these exactly (`ChatWindow.tsx:129,145,266`, `CallProvider.tsx:86,122,147`). |
| B4 | `app/api/forum/questions/[id]/route.ts` missing | **Route EXISTS** with GET, PUT, DELETE. | **FALSE POSITIVE** | `app/api/forum/questions/[id]/route.ts:18-150`. Test `__tests__/forum.api.test.ts:11-14` imports it. |
| B5 | `app/api/forum/replies/[id]/route.ts` missing | **Route EXISTS** with PUT, DELETE. | **FALSE POSITIVE** | `app/api/forum/replies/[id]/route.ts:18-120`. Test imports it at line 15. |
| B6 | `app/api/users/route.ts` missing | **Route does NOT exist.** No `app/api/users/` directory. However, no frontend or test code references `/api/users`. The `.next/dev/types/routes.d.ts` mentions `/api/users/[id]` as a template comment but it is not a generated route. | **NOT VERIFIED** (no caller found) | Grep for `/api/users` in `app/`, `components/`, `lib/` found zero references. |
| B7 | `app/api/schedule/route.ts` missing | `app/api/schedule/route.ts` does **NOT exist**, but `app/api/doctor/schedule/route.ts` EXISTS with GET/PUT. `schedule.test.ts` only tests `lib/schedule` functions, not an API route. | **PARTIALLY CONFIRMED** (route at wrong path) | `app/api/doctor/schedule/route.ts:10-57`. `__tests__/schedule.test.ts` imports only `defaultSchedule`, `slotsForDate`, `validateSchedule` from `@/lib/schedule`. |
| B8 | Socket.IO auth via `document.cookie` / query param (JWT in URL) | **FALSE POSITIVE.** `SocketProvider.tsx` uses `io(url, { withCredentials: true })` — no query param, no `document.cookie`. Server `server.ts:131` reads `access_token` from `socket.handshake.headers.cookie`. Token is never in URL. | **FALSE POSITIVE** | `components/chat/SocketProvider.tsx:130-134`, `server.ts:130-143`. |
| B9 | No refresh-token reuse / theft detection | **PARTIALLY CONFIRMED — already implemented.** `app/api/auth/refresh/route.ts:37-50` detects blacklisted token, logs `TOKEN_REFRESH_FAILED` with `token_reuse_detected`, returns 401, invalidates session. Minor issue: line 40 deletes the blacklist entry after detection, so a *second* reuse with the same hash would pass the blacklist check (but the token is already invalid/expired). | **PARTIALLY CONFIRMED** (mostly implemented, minor flaw) | `app/api/auth/refresh/route.ts:37-50`. |
| B10 | Mailtrap credentials hardcoded/visible in `.env.local` | **PARTIALLY FALSE POSITIVE.** `lib/mailer.ts:4-8` reads from `process.env.MAILTRAP_*` with fallbacks. If unset, falls back to demo mode (`console.log`). Credentials are in `.env.local` (not source code) and `.env.local` should be gitignored. Not hardcoded in source. | **PARTIALLY CONFIRMED** (env file risk, not source risk) | `lib/mailer.ts:1-21`. |
| B11 | Rate limiter keyed by IP only; breaks behind proxy | **PARTIALLY CONFIRMED.** `lib/rate-limit.ts:84-93` (`getClientIp`) already checks `x-forwarded-for` and `x-real-ip`. However, there is no "trusted proxy" allowlist — it blindly trusts these headers, which can be spoofed when not behind a known proxy. | **PARTIALLY CONFIRMED** | `lib/rate-limit.ts:84-93`. |
| B12 | `__tests__/appointments.api.test.ts` references `/api/appointments` collection | **FALSE POSITIVE.** Collection route exists with GET/POST. Test only imports `DELETE, GET` from `[id]/route.ts` (detail route). | **FALSE POSITIVE** | `app/api/appointments/route.ts:15-29` (GET list), `app/api/appointments/route.ts:32-116` (POST create). |
| B13 | `__tests__/forum.api.test.ts` references missing forum routes | **FALSE POSITIVE.** All referenced routes exist: `questions/route.ts`, `questions/[id]/route.ts`, `replies/[id]/route.ts`. | **FALSE POSITIVE** | Test imports at lines 10-15 match existing files. |
| B14 | `__tests__/chat.integration.test.ts` references missing chat routes | **FALSE POSITIVE.** Test does NOT call HTTP routes — it imports `sendMessage`, `markMessagesAsRead` from `@/lib/chat/service` directly and uses MongoMemoryServer. No route references. | **FALSE POSITIVE** | `__tests__/chat.integration.test.ts:7` imports from `@/lib/chat/service`, not from routes. |

### Potential Risks Revalidation (R1–R10)

| ID | Original Risk | Revalidation | Classification |
|----|--------------|--------------|----------------|
| R1 | Custom server + Socket.IO; `next start` breaks chat; no graceful shutdown | **CONFIRMED.** `server.ts` is required for Socket.IO. No SIGTERM/SIGINT handler to close mongoose + Socket.IO. `next start` would not start Socket.IO at all. | **CONFIRMED RISK** |
| R2 | IndexedDB no conflict resolution; last-write-wins sync | **CONFIRMED.** `lib/forum/service.ts:478-485` deletes local synced entries not in remote (last-write-wins). No version vectors or conflict detection. | **CONFIRMED RISK** |
| R3 | Audit log writes may fail auth if DB down | **PARTIALLY CONFIRMED — mitigated.** `lib/audit.ts:37-52` wraps in try/catch, logs error but does not block main flow. Non-blocking by design. | **PARTIALLY CONFIRMED** (mitigated) |
| R4 | bcrypt cost factor unknown; brute-force / DoS risk | **FALSE POSITIVE.** `lib/password.ts:3` uses `SALT_ROUNDS = 12`. Password strength validation exists (`validatePasswordStrength`, line 16-21) and is enforced in register (line 78-90) and reset-password (line 37-48). | **FALSE POSITIVE** |
| R5 | CSRF token not sent on all mutating requests | **POTENTIAL RISK (unverifiable without runtime).** `lib/csrf.ts` exists with `csrfProtection` middleware, but no API route actually calls it. CSRF protection is defined but not wired into any route handler. | **CONFIRMED GAP** |
| R6 | Chat no message retry / failed-state handling | **PARTIALLY CONFIRMED.** `components/chat/MessageInput.tsx:46-51` catches send errors and shows `sendError`. `retryMessageRef` (line 19) enables retry with same `clientMessageId` (idempotency). Basic retry exists. | **PARTIALLY CONFIRMED** (partial handling exists) |
| R7 | Jitsi no fallback if server unreachable | **CONFIRMED.** `components/chat/JitsiCall.tsx:37-39` rejects with error if script load fails. No fallback provider. Error displayed to user but call cannot proceed. | **CONFIRMED RISK** |
| R8 | Client-side RoleGuard leaks route structure | **CONFIRMED RISK.** `lib/roles.ts` maps URL segments to roles. `components/RoleGuard.tsx` (client-side) redirects based on role. API routes enforce independently (defense in depth), but UI reveals route structure. | **CONFIRMED RISK** |
| R9 | SW precache stale; no version invalidation | **PARTIALLY CONFIRMED — mitigated.** `public/sw.js:1` uses `CACHE = "rdv-sante-v2"`. Activate handler (line 21-34) deletes all caches not matching current version. Version bump invalidates old cache. | **PARTIALLY CONFIRMED** (versioning exists) |
| R10 | Tests may not run in CI (mongodb-memory-server); no rate-limit/CSRF/Socket tests | **CONFIRMED.** Tests use `mongodb-memory-server` (requires binary download). No tests for rate-limit, CSRF, Socket.IO auth, or offline sync. | **CONFIRMED GAP** |

---

## Step 2 — Newly Discovered Findings (not in original audit)

### New Bugs & Gaps

| ID | Severity | Finding | Affected Files | Root Cause |
|----|----------|---------|----------------|------------|
| N1 | Medium | **CSRF middleware defined but never used.** `lib/csrf.ts` exports `csrfProtection`, `generateCsrfToken`, `issueCsrfToken`, but zero API routes import or call it. State-changing endpoints (login, register, appointments, chat messages, forum posts, etc.) have no CSRF protection. | `lib/csrf.ts`; all `app/api/**/route.ts` | Middleware written but not integrated into any route handler. |
| N2 | Medium | **`getCurrentUser` silently skips blacklist check on DB error.** `lib/auth.ts:46-56` catches blacklist DB errors and continues, allowing a revoked refresh token to still validate the access token. | `lib/auth.ts:46-56` | `try/catch` swallows blacklist lookup failure. |
| N3 | Low | **`requireApprovedDoctor` isActive check is a no-op.** `lib/doctor-auth.ts:38` casts `user` (which only has `id`, `name`, `role` from `getCurrentUser`) and checks `user.isActive !== false`. Since `getCurrentUser` only selects `name role`, `isActive` is `undefined`, so `undefined !== false` is always `true`. | `lib/doctor-auth.ts:38-41` | `getCurrentUser` does not include `isActive` in its projection; the check is dead code. |
| N4 | Medium | **Double DB connection in `getCurrentUser`.** `lib/auth.ts:48` connects for blacklist check, then `lib/auth.ts:59` connects again for user lookup. Inefficient but not incorrect. | `lib/auth.ts:48,59` | Two separate `connectDB()` calls. |
| N5 | Medium | **No `requireAdmin` on admin routes; inline checks inconsistent.** `app/api/chat/admin/targets/route.ts:12-14` does an inline `user.role !== "ADMIN"` check instead of using `requireAdmin` from `lib/doctor-auth.ts`. Need to verify other admin routes. | `app/api/chat/admin/targets/route.ts`; other `app/api/admin/*` routes | Inconsistent authorization pattern. |
| N6 | High | **`server.ts` has no graceful shutdown.** No SIGTERM/SIGINT handler to close mongoose connection and Socket.IO server. On process termination, in-flight requests may be dropped abruptly. | `server.ts:115-322` | No process signal handlers. |
| N7 | Medium | **Socket.IO has no auth fallback if cookies are blocked.** `SocketProvider.tsx:130` relies solely on `withCredentials: true`. If 3rd-party cookies are blocked, the socket connection succeeds but authentication middleware fails (`server.ts:133-135`), and the client never gets an authenticated socket. No error recovery or fallback auth (e.g., query param or handshake auth). | `components/chat/SocketProvider.tsx:130-134`; `server.ts:130-143` | Single auth mechanism with no fallback. |
| N8 | Low | **Service worker precaches only a subset of pages.** `public/sw.js:5-11` precaches patient/medecin forum and feedback pages but not login, register, chat, or doctor profile pages. Those pages won't work offline. | `public/sw.js:5-11` | Incomplete PRECACHE list. |
| N9 | Low | **`lib/mailer.ts` has no startup validation.** No check that SMTP is configured before attempting to send. In production with missing credentials, emails silently fail (demo mode). | `lib/mailer.ts:12-50` | No config validation at module load or startup. |
| N10 | Medium | **`lib/auth.ts` `getCurrentUser` returns null on blacklist check failure but does not distinguish "token revoked" from "DB error".** Both cases return null, making it impossible to tell the client why auth failed. | `lib/auth.ts:46-56` | Ambiguous error handling. |

### Module-by-Module Assessment (Revalidated)

| Module | Status | Key Observations |
|--------|--------|------------------|
| **Authentication** (`lib/auth.ts`, `tokens.ts`, `cookies.ts`, `session.ts`) | Sound | JWT access (15m) + refresh (7d) in HttpOnly cookies. Refresh rotation + blacklist with reuse detection. `setAuthCookies`/`clearAuthCookies` use `next/headers` cookies API. `getCurrentUser` checks blacklist but swallows DB errors (N2). |
| **Registration** (`app/api/auth/register/route.ts`) | Sound | Public registration cannot create ADMIN or DOCTOR directly. DOCTOR role → creates PATIENT account + `DoctorVerificationApplication` (PENDING). Password strength validated. Email verification required before login. |
| **Login** (`app/api/auth/login/route.ts`) | Sound | Rate-limited. Checks email verification, doctor approval status, `isActive`. Logs auth events. Returns 403 for unverified email with helpful message. |
| **Refresh** (`app/api/auth/refresh/route.ts`) | Sound | Reuse detection implemented (B9 mostly resolved). Rate-limited. Blacklists old token, issues new pair. |
| **Logout** (`app/api/auth/logout/route.ts`) | Sound | Blacklists refresh token, clears cookies, logs audit event. |
| **Forgot/Reset Password** | Sound | Rate-limited. Password strength validated on reset. Token-based, 1-hour expiry. Never reveals if email exists (forgot-password always returns ok). |
| **Verify Email** | Sound | Token-based, 24-hour expiry. Issues new session on success. |
| **Doctor Approval** (`lib/doctor-auth.ts`, `app/api/admin/doctor-applications/`) | Mostly sound | `requireApprovedDoctor` checks 6 conditions but `isActive` check is dead code (N3). Used by doctor profile, schedule, appointments detail routes. |
| **Appointments** (`app/api/appointments/`) | Sound | Collection GET/POST and detail GET/PATCH/DELETE exist. Status transitions validated. Doctor must be approved. Real-time notifications on status change. |
| **Chat** (`app/api/chat/`, `lib/chat/service.ts`) | Sound | Conversations GET/POST, messages GET/POST, read receipts, notifications, admin targets, call signaling. `canUserChatWith` enforces appointment-based access (patients can only chat with doctors they have accepted appointments with). |
| **Socket.IO** (`server.ts`, `SocketProvider.tsx`) | Mostly sound | Auth via HttpOnly cookie (not query string — B8 false positive). Presence tracking. Jitsi integration. No graceful shutdown (N6). No auth fallback (N7). |
| **Forum** (`app/api/forum/`, `lib/forum/service.ts`, `lib/db.ts`) | Sound | All routes exist. Offline-first IndexedDB with background sync. Conflict resolution is last-write-wins (R2). AI photo analysis endpoint exists. |
| **Feedback** | Sound | Routes exist. Offline-first IndexedDB. |
| **Stock / Medications / Prescriptions** | Sound | Routes exist. Soft-delete (archive) pattern. `requireApprovedDoctor` enforcement. |
| **Admin** (`app/api/admin/`) | Partially sound | Doctor applications, doctors, dashboard routes exist. CSRF not applied (N1). Inconsistent admin check patterns (N5). |
| **Rate Limiting** (`lib/rate-limit.ts`) | Partially sound | `getClientIp` checks `x-forwarded-for`/`x-real-ip` but no trusted proxy allowlist (B11 partially confirmed). |
| **CSRF** (`lib/csrf.ts`) | GAP | Middleware exists but is not used by any route (N1). |
| **Audit Logging** (`lib/audit.ts`) | Sound | Non-blocking try/catch. Comprehensive event types. |
| **PWA / Service Worker** (`public/sw.js`) | Partially sound | Versioned cache (`rdv-sante-v2`). Old caches deleted on activate. Incomplete precache list (N8). |
| **Offline-First** (`lib/db.ts`, `lib/forum/service.ts`) | Sound architecture | IndexedDB v4 with schema migration. Background sync. No conflict resolution (R2). |

---

## Step 3 — Fixing Roadmap

### Phase 1 — Authentication & Security (highest priority)

| Fix | Priority | Root Cause | Affected Files | Dependencies | Implementation | Tests Required |
|-----|----------|------------|----------------|--------------|----------------|----------------|
| P1.1 | Critical | CSRF middleware defined but never used (N1). State-changing endpoints are vulnerable to CSRF. | `lib/csrf.ts`, all `app/api/**/route.ts` | None | Wire `csrfProtection` into POST/PUT/PATCH/DELETE route handlers. Issue CSRF token on `/api/auth/me` or a dedicated `/api/csrf/token` endpoint. Frontend must send `x-csrf-token` header on mutations. | Unit test: POST without CSRF header returns 403. POST with valid header returns 200. |
| P1.2 | High | `getCurrentUser` skips blacklist check on DB error (N2). Revoked tokens may still validate. | `lib/auth.ts:46-56` | None | On blacklist DB error, fail closed (return null) instead of silently passing. Log the error via audit. | Unit test: mock DB error on blacklist lookup → `getCurrentUser` returns null. |
| P1.3 | Low | `requireApprovedDoctor` `isActive` check is dead code (N3). | `lib/doctor-auth.ts:38-41` | None | Remove dead check or fix by including `isActive` in `getCurrentUser` projection. | Unit test: verify `isActive: false` user is rejected. |
| P1.4 | Medium | No trusted proxy allowlist for rate limiting (B11 partial). | `lib/rate-limit.ts:84-93` | None | Add `TRUSTED_PROXY_IPS` env config. Only honor `x-forwarded-for`/`x-real-ip` when request comes from a trusted proxy. | Unit test: `getClientIp` with trusted proxy → returns real IP. Without trusted proxy → returns connection IP. |
| P1.5 | Medium | Mailer has no SMTP config validation (N9). | `lib/mailer.ts:12-21` | None | Add `validateMailerConfig()` called at startup. Fail closed or log warning if SMTP not configured in production. | Unit test: missing `MAILTRAP_USER`/`MAILTRAP_PASS` in production → warning logged. |

### Phase 2 — Backend APIs & Database Consistency

| Fix | Priority | Root Cause | Affected Files | Dependencies | Implementation | Tests Required |
|-----|----------|------------|----------------|--------------|----------------|----------------|
| P2.1 | Low | `app/api/users/route.ts` not found but may be needed (B6 not verified). | None (new file) | None | If frontend/admin needs a users list/profile endpoint, create `app/api/users/route.ts` with `requireUser` + `requireAdmin` for list, `requireUser` for own profile. | Integration test: GET `/api/users` as ADMIN returns list; as PATIENT returns 403. |
| P2.2 | Low | `app/api/schedule/route.ts` missing; exists at `/doctor/schedule` (B7 partial). | `app/api/doctor/schedule/route.ts` | None | Optionally create `app/api/schedule/route.ts` as alias or update frontend to use `/api/doctor/schedule`. | Verify no frontend references `/api/schedule` (grep found none). |
| P2.3 | Low | `getCurrentUser` double `connectDB()` (N4). | `lib/auth.ts:48,59` | None | Refactor to single `connectDB()` call before both blacklist and user lookups. | No test needed (refactor). |
| P2.4 | Medium | No conflict resolution for offline sync (R2). | `lib/forum/service.ts:478-485`, `lib/db.ts` | None | Add `lastModifiedAt`/`syncVersion` to IndexedDB records. On sync, compare timestamps; resolve conflicts by last-write-wins with user notification, or field-level merge. | Integration test: concurrent local+remote edit → conflict detected and resolved. |
| P2.5 | Medium | No graceful shutdown (N6). | `server.ts` | None | Add `process.on('SIGTERM')` / `process.on('SIGINT')` handlers to close `mongoose.connection` and `io.close()`, then `process.exit(0)`. | Integration test: send SIGTERM → server closes connections cleanly, exits 0. |

### Phase 3 — Patient, Doctor, Administrator Functionality

| Fix | Priority | Root Cause | Affected Files | Dependencies | Implementation | Tests Required |
|-----|----------|------------|----------------|--------------|----------------|----------------|
| P3.1 | Medium | Inconsistent admin authorization (N5). | `app/api/chat/admin/targets/route.ts:12-14`, other `app/api/admin/*` | `lib/doctor-auth.ts` (`requireAdmin`) | Replace inline `user.role !== "ADMIN"` checks with `requireAdmin(req)` across all admin routes. | Unit test: each admin route returns 403 for non-ADMIN, 200 for ADMIN. |
| P3.2 | Low | Service worker incomplete precache (N8). | `public/sw.js:5-11` | None | Add login, register, chat, doctor profile, and other key pages to PRECACHE list. | No unit test possible (browser-only). Manual verification. |
| P3.3 | Low | No email verification resend endpoint (from original F3). | `app/api/auth/verify-email/route.ts` | None | Add `POST /api/auth/verify-email/resend` that regenerates and re-sends the verification email, rate-limited. | Integration test: resend endpoint returns 200, sends email. |

### Phase 4 — Real-Time Messaging & Notifications

| Fix | Priority | Root Cause | Affected Files | Dependencies | Implementation | Tests Required |
|-----|----------|------------|----------------|--------------|----------------|----------------|
| P4.1 | Medium | Socket.IO no auth fallback if cookies blocked (N7). | `components/chat/SocketProvider.tsx:130-134`, `server.ts:130-143` | None | Add `auth` option to `io()` call passing token via socket.io `auth` field (not query string). Server middleware checks `socket.handshake.auth.token` as fallback to cookie. | Integration test: socket connects with cookie auth; socket connects with `auth` fallback when cookie absent. |
| P4.2 | Low | Jitsi no fallback (R7). | `components/chat/JitsiCall.tsx` | None | Add error UI with fallback message and option to retry or switch to chat-only mode. | No unit test possible (browser-only). |
| P4.3 | Low | Chat message retry UX partial (R6 partial). | `components/chat/MessageInput.tsx` | None | Enhance retry UI: show "Échec d'envoi — Réessayer" button per failed message, preserve `clientMessageId` for idempotent retry. | Unit test: failed send shows error; retry with same `clientMessageId` succeeds idempotently. |

### Phase 5 — Voice & Video Calls

| Fix | Priority | Root Cause | Affected Files | Dependencies | Implementation | Tests Required |
|-----|----------|------------|----------------|--------------|----------------|----------------|
| P5.1 | Low | Jitsi external dependency with no fallback (R7, P4.2). | `components/chat/JitsiCall.tsx` | P4.2 | Same as P4.2 — error UI + retry. | Manual verification. |
| P5.2 | Low | Call timeout/expiry handling depends on client polling (`/api/chat/calls/pending`). | `components/chat/CallProvider.tsx:239-261` | None | Already implemented (client polls pending calls on mount). Socket `call:ended` events handle cleanup. | Integration test: expired call returns 410 from PATCH endpoint. |

### Phase 6 — PWA, Offline Sync, Performance

| Fix | Priority | Root Cause | Affected Files | Dependencies | Implementation | Tests Required |
|-----|----------|------------|----------------|--------------|----------------|----------------|
| P6.1 | Low | SW cache versioning exists but precache incomplete (R9 partial, N8). | `public/sw.js` | P3.2 | Bump `CACHE` version when adding precache entries. Activate handler already clears old caches. | Manual verification. |
| P6.2 | Medium | IndexedDB no conflict resolution (R2, P2.4). | `lib/db.ts`, `lib/forum/service.ts` | P2.4 | Same as P2.4. | Integration test. |
| P6.3 | Low | No `next start` compatibility — chat requires `server.ts` (R1). | `server.ts`, `package.json` scripts | None | Document deployment requirement: must use `server.ts` (or `npm run start` if it points to `server.ts`). Add startup check that fails loudly if Socket.IO cannot bind. | Check `package.json` `start` script points to `server.ts`. |

### Phase 7 — Automated Testing & Production Readiness

| Fix | Priority | Root Cause | Affected Files | Dependencies | Implementation | Tests Required |
|-----|----------|------------|----------------|--------------|----------------|----------------|
| P7.1 | Medium | No CSRF tests (R10). | `__tests__/` | P1.1 | Add `csrf.test.ts`: verify CSRF protection on mutation endpoints. | New test file. |
| P7.2 | Medium | No Socket.IO auth tests (R10). | `__tests__/` | P4.1 | Add `socket.auth.test.ts`: verify cookie-based and fallback auth. | New test file. |
| P7.3 | Medium | No offline-sync tests (R10). | `__tests__/` | P2.4 | Add `offline-sync.test.ts`: verify IndexedDB sync and conflict handling. | New test file. |
| P7.4 | Low | `mongodb-memory-server` may not run in CI (R10). | `__tests__/*.test.ts` | None | Add CI configuration to download MongoDB binary, or use `mongodb-download-url`. Provide mock-based fallback for CI without binary. | CI pipeline runs tests green. |
| P7.5 | Low | No rate-limit tests beyond unit (R10). | `__tests__/` | P1.4 | Add rate-limit integration test: exceeded limit returns 429 with `Retry-After`. | New test file. |

---

## Step 4 — Final Deliverable

### Corrected Bug Inventory

**Confirmed bugs (actionable):**

1. **N1 — CSRF middleware unused.** `lib/csrf.ts` exists but no route calls it. All mutating endpoints lack CSRF protection.
2. **N2 — `getCurrentUser` fails open on blacklist DB error.** `lib/auth.ts:46-56` swallows DB errors, allowing revoked tokens to validate.
3. **N3 — `requireApprovedDoctor` `isActive` check is dead code.** `lib/doctor-auth.ts:38-41` always passes because `isActive` is not projected.
4. **R1 — No graceful shutdown in `server.ts`.** Process termination drops in-flight connections.
5. **R2 — Offline sync uses last-write-wins with no conflict detection.** `lib/forum/service.ts:478-485`.
6. **R5 (confirmed gap) — CSRF defined but not wired.** Same as N1.
7. **R10 (confirmed gap) — Missing test coverage** for CSRF, Socket.IO auth, offline sync, rate limiting.

**Partially confirmed:**

8. **B9 (partial) — Refresh reuse detection implemented** but blacklist entry deleted after detection (minor).
9. **B11 (partial) — Rate limit gets IP from headers** but no trusted proxy allowlist.
10. **R3 (partial) — Audit logging** already non-blocking (mitigated).
11. **R9 (partial) — SW versioning** exists (`rdv-sante-v2`) but precache list incomplete.
12. **R6 (partial) — Chat retry** partially implemented via `retryMessageRef` + idempotency keys.

**False positives (no action needed):**

13. **B1, B12 — Appointments routes exist.** Collection GET/POST + detail GET/PATCH/DELETE all present.
14. **B2 — Chat conversations route exists.** GET/POST both present.
15. **B3 — Chat conversation detail base route missing but unused.** Sub-routes (`/messages`, `/read`, `/stream`, `/call`) cover all frontend needs.
16. **B4, B5 — Forum question/reply routes exist.** All present and tested.
17. **B8 — Socket.IO auth is cookie-based**, not query string/`document.cookie`.
18. **B10 — Mailtrap not hardcoded.** Reads from env vars with demo fallback.
19. **R4 — Password strength** validated (12 salt rounds, complexity rules enforced).

**Not verified (no caller found):**

20. **B6 — `app/api/users/route.ts` missing.** No frontend or test code references `/api/users`. May not be needed.

### Newly Discovered Bugs (not in original audit)

- **N1:** CSRF middleware never used (Critical gap).
- **N2:** `getCurrentUser` fails open on blacklist DB error.
- **N3:** `requireApprovedDoctor` `isActive` check is dead code.
- **N4:** Double `connectDB()` in `getCurrentUser` (minor inefficiency).
- **N5:** Inconsistent admin authorization (inline checks vs `requireAdmin`).
- **N7:** Socket.IO no auth fallback if cookies blocked.
- **N8:** SW precache list incomplete.
- **N9:** Mailer no startup SMTP validation.

### Recommended Order of Execution

**Phase 1 (Security — do first):**
1. P1.1 — Wire CSRF into all mutating routes
2. P1.2 — Fail closed on blacklist DB error
3. P1.3 — Fix/remove dead `isActive` check in `requireApprovedDoctor`
4. P1.4 — Add trusted proxy allowlist for rate limiting
5. P1.5 — Add mailer SMTP config validation

**Phase 2 (Backend consistency):**
6. P2.3 — Refactor double `connectDB()` in `getCurrentUser`
7. P2.4 — Add offline sync conflict resolution
8. P2.5 — Add graceful shutdown to `server.ts`
9. P2.1/P2.2 — Evaluate `users` and `schedule` routes (only if callers are confirmed)

**Phase 3 (Role functionality):**
10. P3.1 — Standardize admin authorization with `requireAdmin`
11. P3.2 — Complete SW precache list
12. P3.3 — Add email verification resend endpoint

**Phase 4 (Real-time):**
13. P4.1 — Add Socket.IO auth fallback
14. P4.2 — Enhance chat message retry UX
15. P4.3 — Jitsi error fallback UI

**Phase 5 (Calls):**
16. P5.1/P5.2 — Covered by P4.2/P4.3 and existing call expiry handling

**Phase 6 (PWA/Offline):**
17. P6.1 — Bump SW cache version with new precache entries
18. P6.2 — Same as P2.4 (conflict resolution)
19. P6.3 — Document `server.ts` deployment requirement

**Phase 7 (Testing):**
20. P7.1 — CSRF tests
21. P7.2 — Socket.IO auth tests
22. P7.3 — Offline-sync tests
23. P7.4 — CI MongoDB binary configuration
24. P7.5 — Rate-limit integration tests

### Acceptance Criteria

Before any phase is considered complete:

- [ ] `npm run build` succeeds without errors
- [ ] `npm run test` (vitest) passes all suites
- [ ] No credentials or secrets committed to git (`.env.local` in `.gitignore`)
- [ ] All mutating API routes return 403 without valid CSRF token
- [ ] Refresh token reuse is detected and session invalidated
- [ ] `requireApprovedDoctor` correctly rejects `isActive: false` doctors
- [ ] Graceful shutdown test passes (SIGTERM → clean exit)
- [ ] Offline sync conflict resolution behaves predictably
- [ ] CSRF, Socket.IO auth, offline-sync, rate-limit test files exist and pass

**No source files were modified during this revalidation.** All findings are read-only observations. Implementation requires separate authorization per phase.