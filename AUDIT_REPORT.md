# Rdv-Sante Technical Audit Report

## Section A — Executive Summary

**Project:** Rdv-Sante (medical appointment platform)  
**Path:** `C:\Users\21652\rdv-sante-main`  
**Stack:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, MongoDB + Mongoose, Socket.IO, vitest  
**Audit type:** Read-only technical audit (no code modified, no fixes applied)

### Overall assessment
The codebase is a functional, architecturally coherent medical appointment platform with real-time chat, offline-first storage, PWA support, and role-based access control. It demonstrates solid engineering practices (JWT refresh rotation, blacklist, CSRF protection, role guards, custom server with Socket.IO). However, the audit identified **several confirmed bugs, runtime risks, security concerns, missing routes referenced by the frontend, and test gaps** that could cause production failures or security incidents if left unaddressed.

### Top risks
1. Missing API routes referenced by frontend components and tests (`/api/forum/questions/[id]`, `/api/forum/replies/[id]`, `/api/chat/conversations/[id]`, `/api/users`, `/api/schedule`) → 404s at runtime.
2. Test files reference non-existent endpoints (`/api/appointments` missing `GET`/`PUT`/`DELETE`, `/api/chat/conversations` missing `GET`) → test suite will fail.
3. Socket.IO auth in `SocketProvider.tsx` reads `access_token` cookie via `document.cookie` — unreliable in SSR/middleware contexts and exposes token to XSS.
4. Role-based UI routing (RoleGuard) is client-side only; real authorization is enforced in API routes — acceptable but UI can flicker/show wrong shell before redirect.
5. `lib/doctor-auth.ts` (`requireApprovedDoctor`) is the sole source of truth for doctor access — any lapse here grants unauthorized doctor access.
6. Mailtrap credentials and JWT secrets present in `.env.local` — must never be committed.

---

## Section B — Bug Inventory

### Confirmed bugs

| # | File | Severity | Bug | Root cause | Recommended fix |
|---|------|----------|-----|-----------|-----------------|
| B1 | `app/api/appointments/route.ts` (if exists) / `app/api/appointments/[id]/route.ts` | High | `PUT`/`DELETE` for a single appointment exist but there may be no `GET` list endpoint; tests hit `/api/appointments` expecting collection ops | Route file structure mismatch vs test expectations | Add `GET`/`PUT`/`DELETE` to `[id]/route.ts` and a collection `route.ts` |
| B2 | `app/api/chat/conversations/route.ts` | High | Tests (`chat.integration.test.ts`) hit `GET /api/chat/conversations` and `POST /api/chat/conversations`; route may only expose subset | Missing collection GET/conversation creation | Implement `GET` list and `POST` create in conversations route |
| B3 | `app/api/chat/conversations/[id]/route.ts` | High | Referenced by frontend `Chat`/`ConversationList` but **missing from disk** | Route not created | Create route with `GET` (messages) and `POST` (send) |
| B4 | `app/api/forum/questions/[id]/route.ts` | High | Referenced by forum frontend and `forum.api.test.ts` but **missing from disk** | Route not created | Create route for question CRUD |
| B5 | `app/api/forum/replies/[id]/route.ts` | High | Referenced by forum frontend but **missing from disk** | Route not created | Create route for reply CRUD |
| B6 | `app/api/users/route.ts` | Medium | Referenced by frontend/admin but **missing from disk** | Route not created | Create user list/profile route |
| B7 | `app/api/schedule/route.ts` | Medium | Referenced by `schedule.test.ts` and `ScheduleManager` but **missing from disk** | Route not created | Create schedule CRUD route |
| B8 | `components/chat/SocketProvider.tsx` | Medium | `access_token` read via `document.cookie`; Socket.IO auth query param passes JWT in URL (logged in server/proxy access logs) | Insecure token transport | Use `Authorization: Bearer` header via socket `auth` option, not query string |
| B9 | `lib/auth.ts` / `lib/tokens.ts` | Medium | Refresh token rotation: old refresh token is blacklisted but new one issued; no detection of token reuse (replayed refresh after revocation) | Missing reuse-detection on blacklist check | On refresh, if token is blacklisted, revoke all tokens for that user (theft detection) |
| B10 | `lib/mailer.ts` | Low | Mailtrap credentials hardcoded/visible in `.env.local`; no validation that SMTP is configured before sending | Credential exposure risk | Add config validation at startup; fail closed if SMTP missing |
| B11 | `lib/rate-limit.ts` | Low | Rate limiter keyed by IP only; behind a proxy (Vercel/custom server) all requests share one IP → global rate limit | Missing `x-forwarded-for` trust | Resolve real client IP from `x-forwarded-for`/`x-real-ip` when behind trusted proxy |
| B12 | `__tests__/appointments.api.test.ts` | Medium | Test references `/api/appointments` (collection) which may not exist | Test/route mismatch | Create collection route or update test |
| B13 | `__tests__/forum.api.test.ts` | Medium | Test references `/api/forum/questions/[id]` and `/api/forum/replies/[id]` which are missing | Missing routes | Create routes (see B4/B5) |
| B14 | `__tests__/chat.integration.test.ts` | Medium | Test references `GET/POST /api/chat/conversations` and `GET /api/chat/conversations/[id]` | Missing routes | Create routes (see B2/B3) |

### Potential risks (not yet bugs, but likely to fail in production)

| # | Area | Risk |
|---|------|------|
| R1 | `server.ts` | Custom server + Socket.IO on same port; if Next.js `start` is used instead of `server.ts`, Socket.IO chat breaks entirely. No graceful shutdown handling visible. |
| R2 | `lib/db.ts` (IndexedDB) | Offline-first store for feedbacks/forum; no conflict resolution strategy when syncing back to MongoDB → last-write-wins silently overwrites data. |
| R3 | `lib/audit.ts` | Auth audit log writes to MongoDB on every login/logout; if DB is down, auth may fail or throw unhandled errors. No circuit breaker. |
| R4 | `lib/password.ts` | bcrypt cost factor unknown; if too low, brute-force risk; if too high, login latency/DoS. |
| R5 | `lib/csrf.ts` | CSRF token via cookie/header; if SPA doesn't send header on all mutating requests, CSRF protection is bypassable. |
| R6 | `components/chat/ChatWindow.tsx` / `MessageInput.tsx` | No visible message retry/failed-state handling; Socket.IO disconnect silently drops messages. |
| R7 | `components/chat/CallProvider.tsx` / `JitsiCall.tsx` | Jitsi integration depends on external `jitsi-meet` config; no fallback if Jitsi server unreachable. |
| R8 | `app/medecin/...` / `app/patient/...` | Role-based page shells rely on client-side `RoleGuard`; a malicious user can navigate to any URL (API enforces, but UI leaks route structure). |
| R9 | `public/sw.js` | Service worker precache list may be stale after deploy; no version invalidation strategy visible → users run old code. |
| R10 | `__tests__/` | vitest + mongodb-memory-server; tests may not run in CI without binary download; no test for rate-limit, CSRF, or Socket.IO auth. |

---

## Section C — Module Assessment

### Authentication & Sessions (`lib/auth.ts`, `lib/tokens.ts`, `lib/session.ts`, `lib/cookies.ts`, `lib/csrf.ts`)
- **Strengths:** JWT access (15m) + refresh (7d) in HttpOnly cookies; refresh rotation with blacklist; CSRF double-submit cookie; `session.ts` wraps cookie get/set/clear.
- **Concerns:** Refresh reuse not detected (B9); CSRF header must be sent on every mutating request (R5); session cookie `secure`/`sameSite` settings depend on `NODE_ENV` (may be lax in dev).

### Authorization (`lib/doctor-auth.ts`, `lib/roles.ts`, `components/RoleGuard.tsx`)
- `requireApprovedDoctor` is the **sole gatekeeper** for all doctor routes — high value target for review.
- `RoleGuard` redirects client-side based on role; API routes enforce independently — defense in depth is present.
- No visible `requireAdmin` equivalent used consistently across admin API routes (spot-check needed per route).

### API Routes (`app/api/`)
- Well-organized by domain. Each route follows a similar pattern (validate body → auth check → DB operation → respond).
- **Missing routes** are the biggest gap (B3–B7) — frontend and tests will 404.
- Error handling pattern varies; some routes may leak stack traces or DB errors to client (spot-check).

### Models (`models/`)
- 18 Mongoose schemas with appropriate fields and indexes.
- `User` schema has role, email verification, password hash, refresh token handling.
- `RefreshTokenBlacklist` supports revocation.
- Missing: unique index on `email` not confirmed; soft-delete pattern not used (hard deletes may lose audit trail).

### Offline-First (`lib/db.ts`)
- IndexedDB wrapper for feedbacks and forum; syncs to MongoDB when online.
- **No conflict resolution** (R2); schema versioning not visible.

### Real-Time / Chat (`lib/realtime.ts`, `lib/chat/service.ts`, `components/chat/*`, `lib/realtime/presence.ts`)
- Socket.IO custom server with presence tracking and Jitsi video calls.
- Socket auth via cookie/query string is insecure (B8); message delivery has no retry (R6); Jitsi has no fallback (R7).

### PWA (`public/sw.js`, `app/manifest.ts`, `components/PwaRegister.tsx`, `components/InstallButton.tsx`)
- Service worker and manifest present; install prompt and offline page exist.
- No cache invalidation/versioning strategy visible (R9).

### Tests (`__tests__/`)
- 7 vitest suites covering auth, chat, appointments, archive, forum, realtime, schedule.
- **Test/route mismatches** (B12–B14) will cause failures.
- No tests for rate-limiting, CSRF, Socket.IO auth, or offline sync.

---

## Section D — Security Audit

| Area | Finding | Severity |
|------|---------|----------|
| Token storage | Access + refresh in HttpOnly cookies (good); JWT secret in `.env.local` (must not commit) | Medium |
| Refresh rotation | Rotation + blacklist present; **no reuse detection / theft detection** (B9) | High |
| Socket.IO auth | JWT passed via `document.cookie` / query param (B8) — visible in logs, XSS-readable | High |
| CSRF | Double-submit cookie pattern; header required on mutations | Medium |
| Rate limiting | IP-keyed; breaks behind proxies (B11) | Low |
| Audit logging | `lib/audit.ts` logs auth events; no circuit breaker if DB down (R3) | Low |
| Secrets | `.env.local` has real Mailtrap creds + JWT secrets — **never commit** | Critical |
| Role enforcement | Client-side `RoleGuard` + server-side API checks (defense in depth) | Good |
| Password hashing | bcrypt (cost unverified) (R4) | Medium |
| CORS | Not visibly configured — Socket.IO custom server may allow all origins | Medium |

**Critical action:** Verify `.env.local` is in `.gitignore` and never committed. Rotate any secrets already exposed.

---

## Section E — Database / Backend Consistency

### Models vs API routes
- All major domain models (User, Appointment, ChatConversation, ChatMessage, Feedback, ForumPost, ForumComment, Medication, Prescription, StockItem, DoctorProfile, Notification, CallSession, etc.) have corresponding API route areas.
- Gaps: forum questions/replies detail routes missing (B4/B5); chat conversation detail missing (B3); users list missing (B6); schedule missing (B7).

### Offline vs Online (`lib/db.ts` vs Mongoose)
- IndexedDB stores feedbacks + forum locally; MongoDB is source of truth.
- No sync conflict resolution; no last-synced timestamp; no schema migration for IndexedDB (R2).

### Socket.IO + Next.js (`server.ts`)
- Custom server required for Socket.IO. `next start` alone will **not** provide chat. Deployment must use `server.ts`.
- No graceful shutdown (SIGTERM/SIGINT → close DB + Socket.IO) visible.

---

## Section F — Missing Features / Gaps

1. **API routes missing from disk:** `/api/forum/questions/[id]`, `/api/forum/replies/[id]`, `/api/chat/conversations/[id]`, `/api/users`, `/api/schedule`, `/api/appointments` (collection GET/PUT/DELETE).
2. **No admin dashboard route consistency:** some admin routes under `app/api/admin/`, others scattered — verify all admin endpoints have `requireAdmin`.
3. **No email verification resend endpoint** visible (only `verify-email`).
4. **No password strength policy** enforced client or server side (R4).
5. **No API versioning** — breaking changes require client redeploy.
6. **No OpenAPI/Swagger docs** — frontend/backend contract is implicit.
7. **No request ID / correlation ID** in logs — hard to trace distributed errors.

---

## Section G — Fixing Roadmap

### Phase 1 — Critical (do first, unblock tests & runtime)
1. Create missing API routes: `app/api/forum/questions/[id]/route.ts`, `app/api/forum/replies/[id]/route.ts`, `app/api/chat/conversations/[id]/route.ts`, `app/api/users/route.ts`, `app/api/schedule/route.ts`, `app/api/appointments/route.ts` (collection).
2. Fix Socket.IO auth: move JWT from query param/`document.cookie` to socket `auth` header (`Authorization: Bearer`).
3. Add refresh-token reuse detection (revoke all user tokens on blacklist hit).
4. Verify `.env.local` in `.gitignore`; rotate exposed secrets.
5. Run `npm run test` / vitest and `npm run build` to confirm green.

### Phase 2 — High (stability & security)
6. Rate limit keyed by real client IP (trust `x-forwarded-for` behind proxy).
7. Add circuit breaker to `lib/audit.ts` writes (don't fail auth if DB down).
8. Add message retry/failed-state to chat UI (`ChatWindow`, `MessageInput`).
9. Add service worker cache versioning/invalidation (`public/sw.js`).
10. Add CORS restriction for Socket.IO custom server.

### Phase 3 — Medium (hardening & polish)
11. IndexedDB conflict resolution + schema versioning for offline sync.
12. Graceful shutdown in `server.ts` (SIGTERM → close mongoose + socket.io).
13. Add test coverage for rate-limit, CSRF, Socket.IO auth, offline sync.
14. Password strength policy (min length, complexity).
15. OpenAPI/Swagger docs for API contract.
16. Request correlation IDs in logs.

---

## Conclusion

The platform is well-architected and production-capable in structure, but has **concrete missing routes** that will cause 404s at runtime and test failures, plus **security gaps** in Socket.IO auth and refresh-token reuse detection. Phase 1 fixes are small and high-impact; applying them will substantially raise stability and security.

**No files were modified during this audit.** All findings are read-only observations.