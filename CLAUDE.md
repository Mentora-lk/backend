# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Node.js/Express backend for Mentora, a tutoring platform. No ORM — all database access is raw SQL via the `pg` `Pool`. PostgreSQL is the only datastore.

## Commands

```bash
npm install       # install dependencies
npm run dev        # start with nodemon (auto-reload) — normal dev loop
npm start          # start without reload (production mode)
```

Run `npm test -- --runInBand` for Jest and `npm run test:coverage -- --runInBand` for coverage. The app has no lint or build script.

Server listens on `http://localhost:5000` by default (`PORT` env var). Health check: `GET /api/health`. There's also a live DB check at `GET /api/db-status` and a debug endpoint `GET /api/debug/check-user/:email` — but see the `app.js` caveat below, both are currently dead code and unreachable.

### Environment

Config is read directly from `process.env` in [src/config/env.js](src/config/env.js) and [src/config/db.js](src/config/db.js), loaded via `dotenv` from a `.env` file at the repo root (gitignored, not committed). Variables in use: `PORT`, `DATABASE_URL` (if set, used as the Postgres connection string with `ssl: { rejectUnauthorized: false }`, otherwise falls back to `DB_HOST`/`DB_PORT`/`DB_USER`/`DB_PASSWORD`/`DB_NAME`), `JWT_SECRET`, `JWT_EXPIRES_IN`, `CLOUDINARY_CLOUD_NAME`/`CLOUDINARY_API_KEY`/`CLOUDINARY_API_SECRET`, `EMAIL_USER`/`EMAIL_PASS` (Gmail SMTP via nodemailer), `FRONTEND_URL`, `GOOGLE_CLIENT_ID` (Google OAuth login, read directly in `googleAuthService.js` rather than via `env.js`), `CLIENT_URL` (Socket.io CORS origin, defaults to `*`).

## Architecture

**Layering:** Routes register paths and authentication, authorization, and upload middleware. Controllers pass request inputs to services and send their results. Services call validators at the point in each workflow where the inputs are needed. Repositories own application SQL and share the PostgreSQL pool in `src/config/db.js`. `src/middleware/endpoint.js` maps application errors to HTTP responses. See [README.md](README.md#refactor-map) for the migration map.

**Entry point / boot sequence:** [src/server.js](src/server.js) loads env, connects to Postgres (`connectDatabase`, exits process on failure), creates a raw `http.Server` wrapping the Express `app` (so Socket.io and Express share one port), calls `initSocket(httpServer, app)`, then starts listening.

**App wiring:** [src/app.js](src/app.js) mounts the routers, the root and health endpoints, then the generic 404. The singular `/api/tutor` and `/api/student` prefixes serve community routes. The plural `/api/tutors` and `/api/students` prefixes serve tutor and student account routes. The generic 404 precedes the two legacy diagnostic GET routes, so those paths still return 404. The Express error middleware handles errors passed via `next(error)`.

**Auth:** JWT-based. `protect` (in [src/middleware/authMiddleware.js](src/middleware/authMiddleware.js)) reads `Authorization: Bearer <token>`, verifies with `JWT_SECRET`, and attaches the decoded `{ id, role }` payload as `req.user`. Role gating exists in two parallel forms — `authorize(...roles)` (also in authMiddleware.js) and `restrictTo(...roles)` (in [src/middleware/roleMiddleware.js](src/middleware/roleMiddleware.js)) — both do the same thing; different route files pick one or the other, so match whichever the surrounding route file already uses. Some routers apply `protect` but never call `authorize`/`restrictTo` at all (e.g. enrollment status updates), so any authenticated user of any role can hit them — check each route file's middleware chain rather than assuming role-gating exists just because `protect` is present. Tokens are minted with `generateToken(id, role)` in [src/utils/jwtHelper.js](src/utils/jwtHelper.js).

**Google OAuth login:** `POST /api/auth/google` → `loginWithGoogle` in `authController.js` → `authService.js` → [src/services/googleAuthService.js](src/services/googleAuthService.js). Verifies the Google ID token via `google-auth-library`, then either logs in a matching existing user by email or — if a `role` (`'student'`|`'tutor'`) is supplied — creates a new account with a random unused password hash plus a minimal profile. Throws `GoogleAccountNotFoundError` (map to 404) when no account exists and no role was given, so the frontend can prompt for a role and retry.

**Real-time (Socket.IO):** [src/socket.js](src/socket.js) initializes Socket.IO on the HTTP server and requires a session JWT. Each authenticated socket joins its `user:<id>` room and can join community rooms. Controllers pass the socket server from `app.locals.io` to service workflows that emit events. The notification service persists notifications before emitting them.

**File uploads:** Routes configure multer memory storage for their accepted fields and limits. Services upload files through [cloudinaryUpload.js](src/utils/cloudinaryUpload.js) and persist the resulting Cloudinary URL. Tutor registration accepts named fields, while tutor-community posts accept the first uploaded file for compatibility.

**Database access:** [src/config/db.js](src/config/db.js) exports the existing pool, query wrapper, and startup connection check. Application SQL lives under `src/repositories/`. The payment repository exposes operations scoped to one PostgreSQL transaction client. Root scripts such as [db-update.js](db-update.js), [schema_check.js](schema_check.js), the `check_*.js` scripts, and `scratch/` are standalone database maintenance and diagnostic scripts.

**Profile endpoints are triplicated — check all three before changing "my profile" behavior.** There are three independent, inconsistent implementations of "get/update the logged-in user's profile":
- `GET/PUT /api/users/profile` ([userRoutes.js](src/routes/userRoutes.js) → `userController.js`, `protect` only, no role restriction) — the user service branches on the authenticated role and calls the appropriate profile operations in the user repository. The update endpoint accepts profile-picture uploads.
- `GET/PUT /api/students/profile` ([studentRoutes.js](src/routes/studentRoutes.js) → [studentController.js](src/controllers/studentController.js), `protect + authorize('student')`) — uses the student repository, different field names than userController (`name`/`grade` vs `fullName`/`gradeLevel`), and returns richer live stats (`classesEnrolled`, `activeClasses`, `pendingApprovals`, `sessionsAttended`, `subjectsStudying`, `avgRatingGiven`) computed via subqueries against `enrollments`/`reviews`/`courses`.
- `GET/PUT /api/tutors/profile` ([tutorRoutes.js](src/routes/tutorRoutes.js) → `tutorController.js`, `protect + authorize('tutor')`) — the tutor-side analog, also independent of userController's tutor branch.

All three read/write the same `student_profiles`/`tutor_profiles` tables but with different field sets and different response shapes, so a fix to one does not propagate to the others. Confirm which endpoint the frontend actually calls before touching profile logic — don't assume `/api/users/profile` is authoritative just because it's role-generic.

**Enrollment quirks worth knowing before touching `enrollmentController.js`:** `POST /api/enrollments/test-email` is a real, unauthenticated route (a Postman testing leftover). `GET /me` and `GET /mine` are duplicate aliases for the same handler (as are `/schedule` and `/me/schedule`) because the frontend has two divergent service files calling different paths. `PATCH /:id` (status update) has no ownership or tutor-role check — any authenticated user can update any enrollment. New enrollments are inserted with status `'requested'`, not `'pending'` — match this exactly if adding status-dependent logic, since there's a DB `CHECK` constraint tied to it.

**Community feature split:** "Community" functionality is split into two independent route, controller, service, and repository modules by role — `tutorCommunityController`/`tutorCommunityRoutes` (mounted at `/api/tutor`) for tutors managing communities, posts, membership requests, and deadlines, and `studentCommunityController`/`studentCommunityRoutes` (mounted at `/api/student`, uses `restrictTo('student')`) for the student-facing side (discover/request/cancel membership, feed, reactions, deadline submissions). They are not a shared module — check both when a change should apply to both roles. On the tutor side, `router.use(protect)` is applied globally but `authorize('tutor')` is commented out as a TODO, so any authenticated user (including students) can currently hit tutor-community endpoints.

## Compatibility notes

- The three profile API variants have different request fields and response shapes. Check each variant when changing profile behavior.
- Routes use two role-checking middleware functions with distinct error responses. Admin routes require a JWT carrying the `admin_session` purpose.
- PayHere initiation and publication are transactional. Some older multi-query workflows, such as course deletion and user registration, still use separate statements.
