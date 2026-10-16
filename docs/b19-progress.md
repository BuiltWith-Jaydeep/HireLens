# B19 work log — where the session stopped (resume from here)

**Paused:** 2026-10-15 · **Branch:** `b19-deploy` (cut from `origin/main` d6bf984, no upstream set, nothing committed, nothing pushed)
**Read with:** [phases.md](phases.md) "B19 — owner decisions and the execution plan" · [b19-readiness-report.md](b19-readiness-report.md) · [b19-human-checklist.md](b19-human-checklist.md)

## Owner decisions taken in this session (2026-10-15)

| Topic | Decision |
|---|---|
| Scope | B19 code steps (1–4, 8) **+ all four audit-fix groups** (below) **+ D4** (store the 6 wizard fields). **B20 is NOT in scope.** |
| Production writes | Claude does them through Neon MCP / Vercel CLI, **asking right before each write**. |
| Support address | `support@hirelens.app` (owner's choice). ⚠ The domain is not owned, so mail to it bounces — raise this again before go-live. |
| Audit fixes | Must-have: GE-014, GB-016, CL-020, GE-004 (/64 for IPv6), GB-008 · AI: GC-001, GC-002, GC-003 · Races: GB-005, GB-007, GB-009, GD-015 · Indexes: GA-020 (`EmailLog.sentAt`), GB-013 (board text search) — **in the same migration as D4**. |
| D4 visibility | The candidate + the recruiters/admins of jobs they applied to see the 6 fields; **never sent to the AI** (blind match stays). |
| D4 photo | Stored in B2 like a logo: PNG/JPG/WebP ≤ 1 MB → WebP, served through `/api/files` with an access check, replaceable on the profile. |
| Setup writes approved | Protect Neon production · add the live origin to B2 CORS · browser login (visible Chrome via chrome-devtools MCP) for Cloudflare Turnstile + Sentry. |
| Never | Commit without the owner's review; push without asking. |
| CL-020 (2026-10-15, round 3) | Quietly retry the first session check 3 times (~1 s, 2 s, 4 s); if it still fails, a full-page "Can't reach HireLens right now" with Retry — never treated as signed out. |
| D4 salary | Whole rupees **per year**, digits only (Rule 19), 0 – 1,00,00,000, label "Expected salary (₹ per year)", shown formatted (₹6,00,000 a year). |
| D4 where shown | Recruiters/admins: **only the candidate side panel** (from a Kanban card / application); the photo is the avatar there. Find candidates unchanged. |
| Approved | Delete the unused images (done, `git rm`); the share image as made; email pictures copied into `/email/` at build time. |

## What the access check found (2026-10-15)

| Service | Access | State |
|---|---|---|
| Neon (MCP, ADMIN) project `odd-grass-63184550` | ✅ | `production` = `br-sparkling-poetry-azq033hg`, **0 tables**; dev = `br-dry-bar-azf3dvfj`; test = `br-frosty-grass-azi2xiko`. Restore window 6 h. |
| Vercel CLI (logged in, team `cppraja5722-gmailcoms-projects`, project `hire-lens`) | ✅ | Root Directory is still `client`. Env vars: see readiness report; still missing for Production: `SUPERADMIN_EMAIL`, `SUPERADMIN_NAME`, `SUPERADMIN_PASSPHRASE_HASH`, `EMAIL_ASSETS_URL`, `SUPPORT_EMAIL`, `VITE_SUPPORT_EMAIL`, `SMTP_BACKUPS`/`GROQ_*` (if used), `SENTRY_DSN`/`VITE_SENTRY_DSN`. `KEYS_SECRET` and `CRON_SECRET` exist (Production only). Use `vercel env ls --project hire-lens` from a folder **outside** the repo (the repo isn't linked). |
| Backblaze B2 (keys in `server/.env`) | ✅ | The `prod/tmp/` 1-day lifecycle rule **already existed**. |
| GitHub (`gh`, account BuiltWith-Jaydeep) | ✅ | No `.github`, no branch protection yet. |
| Cloudflare Turnstile, Sentry | ❌ | Need the owner to log in in a visible browser window. |

## Done in this session

**Setup (outside the repo)**
- ✅ **B2 CORS:** origins are now `http://localhost:5173` + `https://hire-lens-wheat.vercel.app` (PUT/GET/HEAD, header `content-type`, expose `etag`, 3600 s). Verified by reading it back.
- ❌ **Neon protect `production`:** refused, `HTTP 422 maximum number of protected branches for your current plan` (free plan = 0). Fallback: a manual snapshot before seeding + the existing seed guard. **Write this into env-setup.md / human checklist §B1.**

**Step 1 — lint, production detection, GE-014** ✅
- Lint 0 errors: `isChunkLoadError` → new `client/src/components/ui/chunkError.ts`; `jumpToFirstError` → `client/src/features/auth/signup/signupHelpers.ts` (imports updated in the 3 signup forms).
- `server/src/config.ts`: new `VERCEL_ENV`; `nodeEnv` = test if `NODE_ENV=test`, else production when `VERCEL_ENV=production`, else `NODE_ENV` (GA-007). Test added to `server/test/errors.test.ts`.
- GE-014: `describeError()` in `server/src/lib/errors.ts` — a 500 logs the name, `[code]`, the first line of the message (emails → `<email>`, ≤ 300 chars) and ≤ 8 stack frames, never the whole object. Test added. `bun test test/errors.test.ts` → **15 pass**.

**Step 2 — normal URLs** ✅ (code) · server tests for it NOT run yet
- `client/src/main.tsx`: `BrowserRouter` + a shim that turns `/#/x` into `/x` before the router reads it (old emails and bookmarks).
- `client/src/lib/utils/jobLink.ts` → `${origin}/jobs/:id`; `server/src/lib/email/layout.ts appLink` → `${linkBase}${path}`; `server/src/lib/emailView.ts` → `/email/<token>`; comments in `navigation.ts`, `LegalDocument.tsx`.
- Tests changed to the new form: `server/test/eventEmails.test.ts`, `server/test/signup.test.ts` (one assertion each place) — **not yet run** (they use the Neon test branch).

**Step 3 — search engines** ✅ (except the two items below)
- `client/src/hooks/usePageMeta.ts` (title + meta description + canonical for public pages; others get the default description and no canonical). Used by the 7 public pages (`/` uses `DEFAULT_DESCRIPTION`), `/jobs` (new), NotFound, RoleSelector, CandidateSignupForm, `AuthLayout`, `SignupShell`. Every public page has exactly one `<h1>`; the footer links all seven (no orphans).
- `client/index.html`: title, description, Open Graph + Twitter tags pointing at `https://hire-lens-wheat.vercel.app/og-image.png`.
- `client/public/robots.txt`, `client/public/sitemap.xml` (7 URLs), `client/public/og-image.png` (1200×630, 209 KB, generated with sharp from the logo — **owner to approve**).
- Logo: `client/public/photoes/logo.webp` (1200×310, 32 KB, from `noBgColor.png` 106 KB); the 6 places now use it with `width={1200} height={310}`.
- ⏸ **Not done — deletion was blocked by the permission check, needs the owner's OK:** delete `client/public/photoes/logo.png` (3.8 MB), `whiteBgColor.png`, `noBgColor.png` (now unused), `client/src/assets/hero.png`, `hirelens_logo.jpg`, `react.svg`, `vite.svg`. Nothing references them (checked with grep; `HowMuchDone.md` mentions some by name — update the text). `client/public/icons.svg` is unused too but was not in the plan's list — ask.

**Step 4 — packaging** ✅ (built and smoke-tested locally; not yet on a Preview)
- `vercel.json` (root): `framework: null`, install = frozen `bun install` in client, shared, server; build = `node scripts/vercel-build.mjs`.
- `scripts/vercel-build.mjs`: client `bun run build` → `.vercel/output/static` (+ email pictures copied to `static/email/` from `server/src/lib/email/heroes/`, so `EMAIL_ASSETS_URL=https://hire-lens-wheat.vercel.app/email`; chosen over duplicating 2.4 MB in `client/public/email/` — tell the owner) → `bun build server/api/index.ts --target=node --format=esm --external sharp` → `functions/api.func/index.mjs` (858 modules, 13.1 MB; Prisma 7 is JS + wasm-base64 and bundles fine) + heroes beside it + `sharp`, `detect-libc`, `semver`, `@img/*` copied into its `node_modules` → `.vc-config.json` (`nodejs22.x`, `launcherType: Nodejs`, `shouldAddHelpers: false`, `maxDuration: 300`, `regions: ["sin1"]`) → `config.json` (safe headers on all, 1-year cache on `/assets/*`, filesystem, `/api(…)` → function, missing `/assets/*` → 404, SPA fallback `/index.html`; cron `/api/internal/sweep` at `0 20 * * *` UTC). Ends by loading sharp from inside the function.
- Local run: build OK; function 36 MB, static 9.4 MB. Smoke test (`node --env-file=server/.env scratchpad/smoke.mjs …/index.mjs`, dev DB): `/api/health` 200 `db: up`, `/api/jobs` 200, `/api/nope` 404 with the error shape.
- `client/vercel.json` removed (`git rm`); `.gitignore` gained `.vercel/`.

**Tests**
- Client `bun run lint` 0 errors (7 old warnings), `bun run typecheck` pass.
- Client `bun run test` (after steps 1–4): 483 / 484 in the full run; the one failure (`authFlows.test.tsx` "registers the company…", a 15 s time-out under load) passes alone — the file's 16 tests all green. Same load time-out as recorded before.

**Audit fixes done (round 2, 2026-10-15)** — each with a test; server test files not all run yet
- **GB-016:** `PublicJob` type in `shared/types/job.ts` (Job minus `postedByRecruiterId`, `closeRequestedAt`, `capacityNotifiedAt`); `toPublicJob()` in `server/src/services/hiring.ts`; used by `listPublicJobs`, `getJob` for a non-member, smart board results and `jobsNear` (similar / recommended). `RecommendedJobs.jobs`, client `JobPage.items`, `getSimilarJobs`, `JobCard` and `ApplyModal` props typed `PublicJob`; the test fake server's board strips the three fields too. Tests: `jobs.test.ts` new privacy test; `applications.test.ts` reads the capacity marker as the owner (amit); `client/src/test/system.test.ts` filters by job ids.
- **GB-008:** new email kind `company-enabled` (shared `EmailKind`, `layout.ts` look with the "approved" hero, `superadmin.ts`, `scripts/emailSamples.ts`, fake server). `EmailLog.kind` is a plain string — no migration. Test in `approvals.test.ts`.
- **CL-020:** `client/src/app/QueryProvider.tsx` retries the start-up `getSession()` 3× (1 s, 2 s, 4 s), then `sessionStore.unreachable = true` → `client/src/app/ServerUnreachable.tsx` full page with "Try again" (the cookie is never treated as gone). Test replaced in `client/src/routes/session.test.tsx` (13 pass).
- **GE-004:** `network(ip)` in `server/src/lib/rateLimit.ts` — IPv6 counted per /64, IPv4-mapped as IPv4; used by all 7 `*Ip` keys. `server/test/network.test.ts` (2 pass, no DB).
- **GC-001:** `keyProblem()` in `server/src/lib/ai.ts` — a Gemini 400 with `API_KEY_*` reason or `FAILED_PRECONDITION` rests the key a day and the next key is tried (both the scoring and the embedding loops). Two tests in `ai.test.ts` "the key pool".
- **GC-002:** `resumeText()` in `services/embeddings.ts` no longer swallows storage errors: `embedResume` answers `busy` (nothing stored), `fillResumeTexts` stops for this run. Test in `search.test.ts` "stored numbers".
- **GC-003:** `judgeResume()` in `services/scoring.ts` refunds the candidate's daily analysis when the AI gave no usable answer. Test in `ai.test.ts` "limits".
- **GB-005:** `addEvaluation` (`services/evaluations.ts`) runs under `lockJobShared` and re-reads the job inside the transaction. Race test in `applications.test.ts`.
- **GB-007:** `lockAccounts()` in `services/team.ts` locks the disabled/deleted account and the receiver in id order before anything else (disable + delete). Crossed-disable test in `team.test.ts` (expects 200 + 400).
- **GB-009:** apply and the company logo claim the upload atomically (`updateMany … claimedAt: null`, count must be 1 → 404 "We couldn't find that upload."), claim moved ahead of the resume row in apply. New `copyUpload()` in `services/uploads.ts` (a failed copy of an already-claimed upload = the same 404, not a 500), used at all 6 copy sites (apply, company logo, profile, exams, 2× signup). Race test in `applications.test.ts`.
- **GD-015:** `setEmailGroupSwitch` (`services/emailUsage.ts`) makes sure the `mailUpdatesOff` row exists, then reads + writes it under `FOR UPDATE` in one transaction. Race test in `emailHealthKeys.test.ts`.
- The first background run (jobs, applications, search, eventEmails, signup) gave 138/139; the one failure ("every sample … links to real pages") passed alone — files were being edited mid-run (GB-008). A second run of all 13 touched files was started after GD-015 (output `tasks/` id in the session).
- A server run of `jobs, applications, search, eventEmails, signup` was started in the background (output `tasks/bdufou7zp.output`) before GC-001…GC-003 — **re-run those plus `ai`, `approvals`, `errors`, `network` at the end.**

## D4 build plan (written 2026-10-15, before building)

- **Migration** `20261015120000_b19_d4_profile_fields` (hand-written like the others): `CandidateProfile` + `fatherName TEXT NULL` (≤ 80), `experienceLevel "ExperienceLevel" NULL` (enum `fresher`, `y1_2`, `y3_5`, `y5_plus` ↔ API `"fresher" | "1-2" | "3-5" | "5+"`), `preferredLocation TEXT NULL` (≤ 120), `expectedSalary INTEGER NULL` (CHECK 0 – 10,000,000, ₹ per year), `workPreference "WorkPreference" NULL` (`remote`, `hybrid`, `onsite`), `photoKey TEXT NULL`; `UploadKind` + `photo`; `CREATE EXTENSION IF NOT EXISTS pg_trgm` + GIN trigram indexes on `Job.title`, `Job.description`, `Job.location`, `Company.name` (GB-013); `EmailLog(sentAt)` index (GA-020). Declared in `schema.prisma` too.
- **Shared:** `CandidateProfile` type gets the six (photo as `hasPhoto`/`photoUrl`), labels for the two choices, validation in `candidateSignupSchema` (+ `photoKey`) and `profileInputSchema`; `UploadKind` + `"photo"` with the logo's limits (PNG/JPG/WebP ≤ 1 MB).
- **Server:** photo upload pipeline = the logo's checks + compression to WebP, final key `photos/<userId>/<random>.webp`; signup stores the fields + claims the photo; `GET/PUT /api/me/profile` read/write them; `PUT /api/me/photo` / `DELETE` (replace/remove); `GET /api/files/photo/:userId` (self, the owner recruiter of a job they applied to, that company's admin; `no-store`); `GET /api/applications/:id/candidate` → the six fields for the panel (same access as evaluations). Closed unverified signups and the sweep also delete the photo (`services/signupFiles.ts`). Never in an AI prompt.
- **Client:** wizard sends the fields + uploads the photo like the resume; profile page edits them + photo replace/remove; `EvaluationPanel` shows them under the candidate's name, photo as the avatar; salary input numeric (Rule 19), shown "₹6,00,000 a year". Fake server + MSW handlers + tests.

**D4 progress:** migration written — `server/prisma/migrations/20261015120000_b19_profile_fields_and_indexes/migration.sql` (enums `ExperienceLevel` '1-2' style values, `WorkPreference`; `UploadKind` + `photo`; 6 columns + unique `photoKey`; 4 CHECKs; `EmailLog_sentAt_idx`; `pg_trgm` + 4 GIN indexes). **Not yet applied anywhere; `schema.prisma` not yet changed.** `test/migrate.test.ts` CHECK count 71 → 75. `pg_trgm` 1.6 is available on Neon (checked on dev). Held back server/shared edits until the background server run of 13 files finishes (editing mid-run broke the first run).

**D4 BUILT (2026-10-16)** — migration applied to Neon **dev** and **test** (`db:deploy`, `db:deploy:test`), Prisma client regenerated.
- Server: `schema.prisma` (enums `ExperienceLevel`, `WorkPreference`, `UploadKind.photo`, 6 columns, trigram + `sentAt` indexes); `src/services/candidateDetails.ts` (`detailsData` / `toDetails`); `lib/enums.ts` maps; `services/uploads.ts` photo kind (logo's check, candidate or guest only); `services/signup.ts` stores the fields + claims the photo (`photos/<user>/<random>.webp`); `services/signupFiles.ts` deletes the photo of an abandoned signup; `services/profile.ts` GET/PATCH fields + `setPhoto`; `routes/me.ts` `PUT|DELETE /api/me/photo`; `services/files.ts` + `routes/files.ts` `GET /api/files/photos/…` (candidate, owner recruiter, company admin; never cached); `services/evaluations.ts` + `routes/applications.ts` `GET /api/applications/:id/candidate`; IDOR matrix lists the new route (5 places). Test `server/test/candidateDetails.test.ts` — **10 pass**. `migrate.test.ts` CHECK count 75.
- Shared: `CandidateDetails`, `ExperienceLevel`, `WorkPreference`, `EXPERIENCE_LEVELS`, `WORK_PREFERENCES`, `MAX_EXPECTED_SALARY` in `shared/types/user.ts`; `candidateDetailsShape` in `shared/validation/signup.ts` (signup + `profileInputSchema`); form fields in `profileSchema`; `UploadKind` + `photo`, `photoProblem`, `MAX_PHOTO_BYTES` in `shared/validation/upload.ts`.
- Client: wizard uploads the photo on pick (`useFileUpload("photo")`), salary digits-only "(₹ per year)", sends the fields via `wizardDetails()` (`signupHelpers.ts`); profile page "More about you" block + "Photo" card (`photoSrc()` in `lib/api/upload.ts`, `useProfilePhoto`); `EvaluationPanel` shows the facts + photo avatar (`useCandidateDetails`, `getCandidateDetails`); fake server: photo kind, `fakeSetPhoto`, `fakeGetCandidateDetails`, signup keeps the fields. Test `client/src/pages/candidate/candidateDetails.test.tsx` — **5 pass**. Typecheck + lint clean both sides.
- search.test.ts: two order-dependent checks made robust (resume-text check looks for the resume's own text; the GC-002 test deletes its embedding row so the corpus average is unchanged).

**Step 8 (partly, 2026-10-16):**
- CI: `.github/workflows/ci.yml` — frozen installs, client + server typecheck, client lint, client tests, `node scripts/vercel-build.mjs`. (The shared package's own `tsc` fails on `company/normalize.ts:48` `URL.href` — pre-existing, not in the green bar; left out of CI.) Branch protection on `main` not set yet (needs `gh`, ask first).
- CSP: `scripts/vercel-build.mjs` now sends `Content-Security-Policy-Report-Only` (self + Turnstile + Google Fonts + B2 from `S3_ENDPOINT` + `*.backblazeb2.com`, inline styles allowed); `frame-ancestors 'none'` stays enforced. Switch to enforcing after the Preview is quiet. Add Sentry's ingest host to `connect-src` when Sentry is added.
- Client test fixes: `uploadUi.test.tsx` now picks the resume input (`:not(#profile-photo)`). Full client run after D4: 483/489 → the 5 upload failures fixed (11 pass); the 1 aiQuality failure passes alone (load time-out).

**Browser logins + Sentry (2026-10-16):**
- Google refuses sign-in inside a tool-driven Chrome ("This browser or app may not be secure") — the owner does dashboard steps in their **own** Chrome; Claude checks the result with the Vercel CLI (`vercel env ls --project hire-lens`; the repo is not `vercel link`ed — always pass `--project hire-lens`).
- **Turnstile:** the owner added `hire-lens-wheat.vercel.app` to the widget "HireLens" (beside `localhost`). Vercel already had the right pair since 2026-09-29: Production = real site key (`0x4A…0Nuyq`) + real secret (sensitive); Preview = Cloudflare's always-pass test pair. Nothing changed in Vercel.
- **Sentry:** org `hirelens-qi` (US region), project `node-express` (platform Express, error monitoring only — no replay/tracing/logs). DSN `https://47d7…70a4@o4512266778443776.ingest.us.sentry.io/4512266786242560` (not a secret). Vercel: `SENTRY_DSN` (Secret) and `VITE_SENTRY_DSN` (Config) on Production + Preview (owner's choice); value verified.
- **Sentry code (owner chose the official `@sentry/node`):**
  - Client: `@sentry/browser` 11.8.0; `client/src/lib/monitoring.ts` (`startMonitoring()` from `main.tsx`, only a PROD build with `VITE_SENTRY_DSN`; dynamic import of `lib/sentryClient.ts` → an 89 kB / 31 kB gz chunk after the page; `dataCollection` all off, no DOM breadcrumbs, `scrubEvent`/`scrubUrl` (no user, request = URL without query, `/email/<token>`, emails masked), chunk-load errors dropped; `reportError()` used by `ErrorBoundary`). `VITE_APP_ENV` = `VERCEL_ENV` passed by `scripts/vercel-build.mjs` (environment tag). Test `client/src/lib/monitoring.test.ts` (2 pass).
  - Server: `@sentry/node` 11.8.0 (v11 needs no OpenTelemetry hooks; `enableRuntimeChannelInjection: false`, `defaultIntegrations: false` + uncaught/unhandled/linkedErrors/dedupe, `dataCollection` off, `scrubEvent` = message first line ≤ 300 chars, emails masked, no request/user/breadcrumbs). `server/src/lib/monitoring.ts` — `startMonitoring()` in `api/index.ts`; `reportError(err, tags)` (+ `waitUntil(flush)`) in the 500 handler (`lib/errors.ts`), `lib/background.ts`, both sweep step catches (`services/sweep.ts`), the weekly health check (`services/health.ts`). `config.ts`: `SENTRY_DSN` → `sentryDsn`, `deployEnv` (`VERCEL_ENV || nodeEnv`). `.env.example` both sides. Test in `server/test/errors.test.ts` (16 pass).
  - CSP `connect-src` gains the DSN's ingest origin (from `VITE_SENTRY_DSN` at build).
  - Local `node scripts/vercel-build.mjs` passes (API bundle 14.25 MB); the bundle run under Node with a dummy DSN: health 200, jobs 200, unknown 404.
- The earlier full server run (task bfdo27alk) **hung for ~13 h** with no output (5 min CPU) and was killed. A new full run writes to scratchpad `server-suite.log`.

**Commit, CI, Preview (2026-10-16 evening):**
- Full server suite: 827/837 — 5 stale expectations fixed (D4 profile shape ×3 in `uploads.test.ts`, enums + CHECK 75 in `db.tables.platform.test.ts`, GE-004 key in `hardening.test.ts`), 5 load flakes (approvals ×3, PipelineTemplate P2028, signup.identity GA-006) — all green on re-run. Client 490/491 (JobForm flake, passes alone).
- Commit `1b72662` on `b19-deploy`, pushed; draft PR **#24** (https://github.com/BuiltWith-Jaydeep/HireLens/pull/24). `docs/b19-human-checklist.md` is **gitignored** (holds the temporary passphrase). CI run 38944653343 **green** (CI runs only on PRs / main).
- **Branch protection refused:** GitHub free plan + private repo → HTTP 403 ("Upgrade to GitHub Pro or make this repository public"). Not done; ask the owner later (public repo or Pro).
- **Vercel Root Directory switched** (owner-approved): `rootDirectory: null`, `framework: null` via `MSYS_NO_PATHCONV=1 vercel api /v9/projects/hire-lens -X PATCH`. From now on a push to main builds from the root — nothing may go to main before PR #24 merges.
- **Automation bypass key** created on the project (owner-approved) for checking the protected Previews; kept only in scratchpad `vercel-bypass.txt` (header `x-vercel-protection-bypass`). Revoke after go-live checks.
- **Preview** `https://hire-lens-9r3copjan-cppraja5722-gmailcoms-projects.vercel.app` (redeploy of the branch, Ready in 56 s): health 200 (db up), robots/sitemap 200, `/about` + `/jobs` 200, `/api/nope` 404 JSON, `/assets/nope.js` 404, email picture 200 `image/gif`, safe headers + report-only CSP present, login (amit) 200 with cookie, `/#/about` → `/about` on a fresh load (title, canonical OK), sweep without the secret → 404. **B2 CORS** allows `https://hire-lens-wheat.vercel.app` and localhost (200) but not Preview origins (403) — upload test happens on the live site.
- CSP report-only console: only Vercel's Preview toolbar (`vercel.live`) and **Zod v4's eval probe** (`humanizeError` chunk) — before enforcing, set `z.config({ jitless: true })` in the client.

## Where it stopped — the exact next action

**B19 is live (2026-10-17).** PR #24 merged (`3e6e91d`) → production Ready; live checks passed; Sentry test error received (tagged `production`); bypass key revoked. Follow-up branch `b19-finish`: Zod jitless (`client/src/zodSetup.ts` + a `zod` chunk in `vite.config.ts`) and the docs (README, FRONTEND-GUIDE, architecture, env-setup §6 + Sentry vars, phases.md "B19 — as built", memory.md) — PR to be merged by the owner (the merge to main is refused to Claude by the safety check).

## Still to do

- **Owner (hand checks, b19-human-checklist §E/§F):** gate → `/super`; cookie flags; a real resume upload on the live site; each email kind to Gmail/Outlook/Yahoo; phones; Turnstile on a phone; WhatsApp/Slack preview; Lighthouse mobile on `/` and `/jobs`; the 10-minute smoke list. Trigger the sweep once from Vercel → Settings → Cron Jobs → Run (or wait for 01:30 India) and check its log.
- **Owner:** Search Console + sitemap; uptime monitor on `/api/health`; Neon restore test (6 h window) to a throw-away branch; §G beta readiness; **§I rotate the super-admin passphrase** before inviting anyone; decide on `support@hirelens.app` (no mailbox); GitHub branch protection (needs a public repo or Pro); delete the `b19-deploy` branch if wanted.
- **Claude, after the owner's signed-in pass shows no CSP violations:** switch `Content-Security-Policy-Report-Only` to `Content-Security-Policy` in `scripts/vercel-build.mjs` (keep the B2, Turnstile, Sentry and Google Fonts sources).
