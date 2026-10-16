# HireLens — B19 readiness report (answers `checklist_for_deploy.md`)

**Checked:** 2026-10-11 · **Code:** `main` at `d6bf984` (PR #23) · **Checked by:** Claude (read-only: no code changed, no database written, no server test run)
**Method:** every item of [checklist_for_deploy.md](checklist_for_deploy.md) was judged from the code, from commands run today, from the Neon console (read-only) and from the existing test names. Secret values were never printed.

## Status words

| Word | Meaning |
|---|---|
| **PASS** | Checked today, with the evidence on the line. |
| **PASS-T** | Proved by a named existing test (or the project's own record) and the code was read; the test was **not re-run today**. Last full server run: 2026-10-11 (804 pass, 0 fail, 46 min on the Neon test branch). |
| **FAIL** | Checked today and it is wrong. |
| **TODO-B19** | B19 itself builds this; nothing to judge before. |
| **NOT VERIFIED** | Needs the live site, a dashboard login, a real inbox or a decision. Listed again, in order, in [b19-human-checklist.md](b19-human-checklist.md). |

## 0. What changed since the checklist was written

The checklist assumed "the doc stops at B13b". The code is at B18 + audit fixes + UI polish. The answers to checklist §17 are at the end of this file.

## Headline

| | |
|---|---|
| **P0 blockers found today (all are B19 work, none is a hidden bug)** | (1) no root `vercel.json` — `client/vercel.json` rewrites **everything** (including `/api`) to `/index.html`; (2) `server/api/index.ts` is not wired to any Vercel route; (3) production database has **0 tables** (migrations never run there); (4) no cron entry for the sweep; (5) email links still `/#/…` (router switch); (6) production detection (`NODE_ENV` unset on Vercel → "development"). |
| **New small findings** | **Client lint fails: 2 errors** (`ErrorBoundary.tsx:40`, `SignupKit.tsx:31` — fast-refresh rule; the docs say 0 errors). Neon `production` branch is **not protected**. No CI. `system.test.ts` named in the checklist does not exist (the whole-system run is covered by feature tests). |
| **Safe to deploy privately?** | Not yet — items 6.3, 6.8 and 2.1/2.3 must be built and proven on a Preview first. Nothing found suggests a security hole in the code itself. |

---

## 1. Secrets & environments

| Item | Pri | Status | Evidence |
|---|---|---|---|
| 1.1 No secrets in git | P0 | **PASS** | Scanned every patch on every branch (`git log --all -p -G`) for Google/Groq/Resend key shapes, Neon URLs with a password and private-key headers: only `USER:PASSWORD@ep-xxxx` placeholders. Plain-text secrets with no fixed shape (the JWT secret, an SMTP password) cannot be pattern-searched — the earlier 52-commit review (security-checklist #15) agrees. *Outside git:* `../Resources/Gemini API key.txt` holds a key in plain text — keep it out of any archive you share; rotate if it was ever shared. |
| 1.2 `.env` ignored | P0 | **PASS** | `git ls-files` lists only `client/.env.example` and `server/.env.example`. |
| 1.3 No secret in the browser bundle | P0 | **PASS** | `bun run build` + `scripts/checkBundle.mjs` passed; `dist` has 0 `.map` files, no `localhost`, no key-shaped strings. Only variable *names* appear, as help text on super-admin pages (`GEMINI_API_KEYS`, `SMTP_USER`, `KEYS_SECRET`); the only key-like value is the **public** Turnstile site key `0x4AAA…`. |
| 1.4 Production has its own values | P0 | NOT VERIFIED | Vercel dashboard. Required list in `b19-human-checklist.md` §C. |
| 1.5 Three Neon branches | P0 | **PASS** (local) / human (protect) | Neon console: `production` (primary), `dev`, `test` exist. Local `server/.env`: `DATABASE_URL`/`DIRECT_URL` → the **dev** endpoint, `TEST_*` → the **test** endpoint; the production endpoint host is not in any local `.env`. `production` is **not protected** and its restore window is 6 h (`history_retention_seconds` 21600). |
| 1.6 No demo accounts in production | P0 | **PASS** (for now) | Neon: `production` has **0 tables**. Re-check after the base seed (6 rows of super-admin only). `DEMO_PASSWORD` must stay out of Vercel (human). |
| 1.7 Only base seed in production | P0 | **PASS-T** | `prisma/seed/guard.ts` refuses on `NODE_ENV=production` **or** the `environment=production` row; `test/seed.guard.test.ts`. |
| 1.8 Super-admin safe | P0 | NOT VERIFIED | After the seed + gate hash. Temporary passphrase plan in the human checklist. |
| 1.9 Server refuses to start with a missing setting | P0 | **PASS** | `loadConfig` run with an empty `JWT_SECRET` → "Invalid server environment … JWT_SECRET: must be at least 32 characters", no start. |
| 1.10 Secrets inventory | P1 | NOT VERIFIED | Human (§H in the human checklist has the table). |
| **new** Production detection | P0 | **FAIL → decided** | `NODE_ENV` is unset on Vercel, so `config.nodeEnv` = "development" there (audit GA-007). Effects: `lib/codes.ts:164` / `lib/email.ts:434` print codes/events to logs when email is off. Owner decision 2026-10-11: derive production from `VERCEL_ENV` in `config.ts` (one change + one test). |

## 2. Database

| Item | Pri | Status | Evidence |
|---|---|---|---|
| 2.1 Migrations from zero | P0 | TODO-B19 | 12 migrations in `server/prisma/migrations`. `server/test/migrate.test.ts` + `db.schema.test.ts` cover the shape on the test branch. Run `db:deploy` on a **fresh throw-away branch** first (human step in §D). |
| 2.2 pgvector | P0 | **PASS-T** | `20261004120000_b13b_embeddings` runs `CREATE EXTENSION IF NOT EXISTS vector` (Neon allows it). Prove with one search after deploy. |
| 2.3 Base data | P0 | TODO-B19 | `db:seed:base` writes super-admin, industries, 8 templates (one default), lookups, settings. Count after running (query in §D). |
| 2.4 Pooled vs direct | P0 | **PASS-T** | `prisma.config.ts` reads `DIRECT_URL`; `lib/db.ts` the pooled `DATABASE_URL`. Both must be set in Vercel (the **build** needs `DIRECT_URL` only if migrations run there — they will not; see plan). |
| 2.5 Backup / restore | P0 | NOT VERIFIED | Free plan, window 6 h. One manual restore test + a snapshot before seeding — human. |
| 2.6 Dangerous scripts blocked | P0 | **PASS-T** | Same guard covers `db:reset:dev`, demo seed, `db:seed:files`, test helper. |
| 2.7 Speed at 100 resumes/job | P1 | NOT VERIFIED | Needs a loaded Preview/live run. |
| 2.8 Indexes | P2 | NOT VERIFIED | After real traffic (audit already added `EmailLog.sentAt` etc. is open: GA-020). |

## 3. Build & test gates

| Item | Pri | Status | Evidence |
|---|---|---|---|
| 3.1 Clean clone | P0 | **PASS** (partly) | `bun.lock` in `client/`, `server/`, `shared/`; no `package-lock.json`. A literal fresh-clone install was not repeated today; PR #23 shows the owner's Vercel build resolving the client lockfile. |
| 3.2 Client gates | P0 | typecheck **PASS** · build **PASS** (+ bundle check) · tests **PASS (484/484)** · **lint FAIL** | `bun run lint`: 2 errors, 7 warnings. Errors: `components/ui/ErrorBoundary.tsx:40` and `features/auth/signup/SignupKit.tsx:31` (`react-refresh/only-export-components` — a dev-only rule, no runtime effect, ~5-minute fix).  |
| 3.3 Server gates | P0 | typecheck **PASS** · tests **not re-run** | Rule 4: `bun test` wipes the Neon test branch (~46 min). Last full green run 2026-10-11. Re-run once on the final commit before deploy (human confirms branch). |
| 3.4 No `.only`/`.skip` | P0 | **PASS** | Search of `client/src`, `server/test`, `shared`: none. |
| 3.5 Prod build behaves like dev | P0 | TODO-B19 | Preview deploy + live scenarios. |
| 3.6 Dependencies | P1 | **PARTIAL** | `bun audit`: server 5 (2 high, 3 moderate) — `mysql2`, `deepmerge-ts` come only through the Prisma **CLI** (dev dependency, not in the function); `qs` (moderate, via Express `body-parser`) **is runtime**, no upstream fix yet; client 9 (7 high) — build/lint tooling only. SheetJS is on the CDN tarball 0.20.3 ✓. Owner's yes on leaving `qs` still open. |
| 3.7 Node 20.19+ on Vercel | P1 | NOT VERIFIED | Vercel project setting; use 22.x. |
| 3.8 CI | P2 | **FAIL → decided** | No `.github`. Owner chose: minimal CI workflow + branch-protection steps. |

## 4. Login, roles & access

All of these are **server rules proved on localhost and the test branch**; the live site adds only the cookie/HTTPS/Turnstile-hostname facts.

| Item | Pri | Status | Evidence |
|---|---|---|---|
| 4.1 Cookie flags | P0 | PASS-T / live NOT VERIFIED | `lib/session.ts:68` — `httpOnly`, `sameSite: lax`, `secure` when `VERCEL` is set; 1 day. Look at it once in DevTools on the live domain. |
| 4.2 HTTPS + Helmet | P0 | **PASS** (Helmet) / live NOT VERIFIED | `app.ts: app.use(helmet())`. Vercel redirects http→https itself. |
| 4.3 Same-origin check | P0 | **PASS-T** | `middleware/sameOrigin.ts`: Origin must equal the request host or `CLIENT_URL`'s host. On Production `CLIENT_URL` must be the exact live domain; Preview falls back to `VERCEL_URL`. |
| 4.4 Every account state | P0 | PASS-T | `auth.login.test.ts`, `signup.test.ts`, `auth.setup.test.ts`, `approvals.test.ts`. |
| 4.5 Lockout / no enumeration | P0 | PASS-T | `auth.login.test.ts` (5 tries lock an email 15 min; unknown email = same 401 and same time), `hardening.test.ts`. Accepted risk: signup says "already has an account". |
| 4.6 Logout everywhere | P0 | PASS-T | `auth.session.test.ts` (`tokenVersion`). |
| 4.7 Disabled = disabled now | P0 | PASS-T | `auth.session.test.ts` "the database decides". |
| 4.8 RBAC matrix | P0 | PASS-T | `idor.test.ts` (~590 probes, 5 attackers) + `hardening.test.ts` (every route 401 without a cookie). Caveat from the audit (GE-006): path lists are hand-written; the audit-export route has its own tests (`audit.filters.export.test.ts`). |
| 4.9 Company isolation | P0 | PASS-T | `idor.test.ts`. |
| 4.10 Owner rules | P0 | PASS-T | `jobs.test.ts`, `applications.test.ts`, `exams.test.ts`. |
| 4.11 No escalation at signup | P0 | PASS-T | `idor.test.ts` "ids and privileges sent in the body are ignored"; `signup.test.ts`. |
| 4.12 Super-admin gate | P0 | PASS-T / live manual | `auth.gate.test.ts`; "super-admin can't read candidates" in `idor.test.ts`. The gate's robot check refuses automated browsers → **hand check only**. |
| 4.13 Hashes never leave | P0 | PASS-T | `idor.test.ts` reads whole bodies. |
| 4.14 Email code rules | P0 | PASS-T | `signup.test.ts`, `hardening.test.ts`; codes stored as HMAC. |
| 4.15 Password reset | P0 | PASS-T | `passwords.test.ts`. **Link format changes in B19** (router switch) — re-test live. |
| 4.16 Turnstile | P0 | TODO-B19 + human | Server verify is real (`lib/turnstile.ts`; an empty secret fails every check). Needs the live hostname added in Cloudflare and the production site/secret pair in Vercel. |
| 4.17 Public-write limits | P0 | PASS-T | `limits.atomic.test.ts`, `hardening.test.ts` ("every public write without a rule is counted"). |
| 4.18 Temp password never logged | P1 | NOT VERIFIED | Check in Vercel logs during the live team scenario. |

## 5. Data privacy

| Item | Pri | Status | Evidence |
|---|---|---|---|
| 5.1 Zero evaluation leakage | P0 | PASS-T | `idor.test.ts`, `applications.test.ts` (candidate answers). |
| 5.2 Scoped search | P0 | PASS-T | `search.test.ts` (37). |
| 5.3 Private bucket | P0 | NOT VERIFIED | Open a raw B2 URL in a private window (human step). |
| 5.4 File access | P0 | PASS-T | `files.rules.test.ts`, `uploads.test.ts`. |
| 5.5 Upload checks server-side | P0 | PASS-T | `files.rules.test.ts` ("the first bytes decide the type"). Safety-net lifecycle rule on `prod/tmp/` is a human step. |
| 5.6 Errors don't leak | P0 | PASS-T | `hardening.test.ts`. |
| 5.7 Clean logs | P1 | **PARTIAL** | Request log is path-only. **Open (audit GE-014):** a 500 prints the whole error object — on Vercel that lands in function logs and can carry a SQL fragment. Fix is small; decide in B19. |
| 5.8 Audit log has no candidate data | P1 | NOT VERIFIED | Read the audit rows after the live run. |
| 5.9–5.11 Privacy page, Gemini terms, deletion requests | P1 | NOT VERIFIED | Human decisions; "Delete Account" is **not built** (UML deviation #10, still true). |
| 5.12 Camera hero opt-in | P2 | NOT VERIFIED | Live. |

## 6. Vercel deployment setup

| Item | Pri | Status | Evidence |
|---|---|---|---|
| 6.1 Health check | P0 | PASS-T / TODO-B19 | `routes/health.ts` → 200/503; `health.test.ts`. Live after deploy. |
| 6.2 Env vars in Production scope | P0 | NOT VERIFIED | Human; the exact list and values source is in the human checklist §C. |
| 6.3 Same origin, `/api` routed | P0 | **FAIL (to build)** | No root `vercel.json`. `client/vercel.json` rewrites `/(.*)` → `/index.html`, so `/api/*`, `/robots.txt`, `/sitemap.xml` would all return the app. `server/api/index.ts` is wired to nothing. |
| 6.4 B2 CORS | P0 | **FAIL (to do)** | Only `http://localhost:5173` is allowed (env-setup §2.7). Add the live origin(s). |
| 6.5 Preview never uses production | P0 | NOT VERIFIED | By design Preview = dev branch (env-setup §6); confirm in the dashboard that no Production secret is scoped to Preview. Preview is public and has demo accounts → turn on Deployment Protection. |
| 6.6 Slow routes fit the time limit | P1 | NOT VERIFIED | Facts (Vercel docs, checked today): Hobby with Fluid compute: default and **maximum 300 s**; body 4.5 MB; function 250 MB uncompressed. Sweep budget is 240 s + a step's own limits → set `maxDuration` 300. |
| 6.7 Region | P1 | **PASS** (DB) / TODO | Neon project is `aws-ap-southeast-1` (Singapore). Function region `sin1` must be set in the output config. |
| 6.8 Cron + secret | P1 | **FAIL (to build)** | No cron entry anywhere. Route `/api/internal/sweep` accepts GET and POST and answers 404 without `Bearer CRON_SECRET` (`routes/internal.ts`). Hobby cron: **once a day, fires anywhere inside the scheduled hour**. |
| 6.9 CSP | P1 | TODO-B19 | Only `frame-ancestors 'none'` + the safe headers exist. The strict policy is a Preview job (Turnstile, Google Fonts, B2 uploads, B2 image/logo redirects). |
| 6.10–6.13 | P1/P2 | NOT VERIFIED | Human. Vercel Hobby = personal, non-commercial use. |

## 7. Email

| Item | Pri | Status | Evidence |
|---|---|---|---|
| 7.1–7.3 Inbox placement, sender safety, limits | P0/P1 | NOT VERIFIED | Human with real inboxes. Code facts: Gmail pool, tiers 300/400/480 a day, notice per failed email. |
| 7.4 Failure never breaks the action | P1 | PASS-T | `signup.test.ts`, `eventEmails.test.ts`, `emailHealthKeys.test.ts`; `EmailLog` rows. |
| 7.5 Links work | P1 | **FAIL until B19** | `lib/email/layout.ts:136` and `lib/emailView.ts:39` build `…/#/…`. Both change with the BrowserRouter switch; tests in `eventEmails.test.ts` and `signup.test.ts` assert the old form and must change with them. |
| 7.6 Email text clean | P1 | NOT VERIFIED | Human reads each. **Pictures:** 15 files (2.4 MB) travel inside every email and Gmail shows them as attachments until `EMAIL_ASSETS_URL` points at a hosted folder (plan: serve them from the site's `/email/`). |
| 7.7 Support address | P2 | NOT VERIFIED | `VITE_SUPPORT_EMAIL` placeholder is `support@hirelens.app` — a mailbox you must really have, or change it. |

## 8. AI scoring

| Item | Pri | Status | Evidence |
|---|---|---|---|
| 8.1 Works in production | P0 | NOT VERIFIED | Run `bun run ai:check` against production's keys, then one real resume; `bun run ai:eval` once (your 2026-10-08 note). |
| 8.2 AI failure never blocks | P0 | PASS-T | `ai.test.ts`. |
| 8.3 Quota | P1 | NOT VERIFIED | Human: AI Studio limits + `/super/ai`. |
| 8.4 Key pool / backup | P1 | PASS-T | `ai.test.ts`, `ai:check --real`. The doc was silent: yes, a pool (`GEMINI_API_KEYS`) + Groq backup + keys added from `/super/ai` (needs `KEYS_SECRET`). |
| 8.5–8.9 | P1 | PASS-T | `ai.test.ts`, `aiQuality.test.ts` (ai:eval bar 90 % + all 11 injection cases). |
| 8.10 Scores to the right people | P2 | PASS-T | `idor.test.ts`. |

## 9. Business flows — all **NOT VERIFIED** until the live URL exists

Server rules behind each: `signup.test.ts`, `approvals.test.ts`, `team.test.ts`, `jobs.test.ts`, `applications.test.ts`, `exams.test.ts` (+ the 41-file kit in `../Resources/Testing Docs/OCR test`), `templates.audit.notifications.test.ts`, `analytics.test.ts`. The checklist's `system.test.ts` does not exist; 9.16 is the live smoke list in the human checklist §G.

## 10. Mock layer gone

| Item | Pri | Status | Evidence |
|---|---|---|---|
| 10.1 Data survives reload | P0 | NOT VERIFIED (B16 done) | Live. |
| 10.2 No demo data in bundle | P0 | **PASS** | `checkBundle.mjs` passed today (demo company/user/email strings absent). |
| 10.3 No demo logins | P0 | **PASS** | No demo-login / role-switcher code in `client/src` outside tests. |
| 10.4 No unfinished text | P1 | **PASS** | Searched UI source for "coming soon", "not built", "Dev inbox", TODO, FIXME, lorem: none. |

## 11–13 (devices, monitoring, beta people)

All **NOT VERIFIED** — human (see the human checklist). Facts that help: image weights — `public/photoes/logo.png` 3.8 MB, `noBgColor.png` 106 KB and four unused files are still in `client/`; the biggest JS file is 554 KB (178 KB gzipped) + `xlsx` 492 KB loaded only on import.

---

## 17. Answers to the checklist's open questions (owner, 2026-10-11)

| # | Question | Answer |
|---|---|---|
| 1 | Domain | Free `*.vercel.app` for now (`hire-lens-wheat.vercel.app`, replacing the frozen demo). |
| 2 | Vercel plan | Hobby (Neon is `free_v3`). |
| 3 | Email provider | Gmail SMTP pool (Resend later with a domain). |
| 4 | AI | Key pool + Groq backup, free tiers — human fills the exact number of keys. |
| 5 | Super-admin | Same inbox/name as the dev `.env`; temporary production passphrase until the owner rotates it at the end. Who approves companies in beta: **open — human**. |
| 6 | What B14–B18 added | Env: `KEYS_SECRET`, `SMTP_BACKUPS`, `EMAIL_ASSETS_URL`, `SUPPORT_EMAIL`, `GROQ_*`, `GEMINI_EMBED_MODEL`; tables 29 (`Embedding`, `AiKey`); `vector` extension; 12 migrations. |
| 7 | Features still not built | Save Job, Schedule Interview, Email Candidate, Export (candidates), Delete Account; D4 (the six wizard fields are asked and discarded). Change Password **is** built (B17). |

## Tests (run today)

| Run | Result |
|---|---|
| Client `bun run test` | **484 passed, 0 failed, 42 files** |
| Client `bun run typecheck` | pass |
| Client `bun run build` + bundle check | pass |
| Client `bun run lint` | **fail — 2 errors, 7 warnings** (see 3.2) |
| Server `bun run typecheck` (src, test, prisma) | pass |
| Server `bun test` | **not run** (rule 4; last full run 2026-10-11 green) |

---

## Vercel project scan (read-only, through the Vercel API, 2026-10-11)

Project `hire-lens` (`prj_0573…`), team `cppraja5722-gmailcoms-projects`, **Hobby**, GitHub `BuiltWith-Jaydeep/HireLens`, production branch `main`. Nothing was changed.

| Setting | Found | Meaning for B19 |
|---|---|---|
| Framework / Root Directory | `vite` / `client`, "include files outside root" **on** | Must become the repo root with preset *Other* when the packaging branch lands (not before). |
| Build / install command, output dir | all empty (`client/vercel.json` supplies the install command) | Replaced by the root `vercel.json` + build script. |
| Node version | **24.x** | Fine (LTS). Checklist 3.7 wanted 20.19+. |
| Function region / compute | `sin1`, Fluid compute **on** | Matches the Singapore database. Hobby max duration 300 s. |
| Deployment Protection | `all_except_custom_domains` (Vercel Authentication) | **Previews are already protected** — an anonymous request to the latest preview answers `302` (login). The production address is public (`200`). Security-checklist #89 can move to PASS. |
| Fork protection / system env vars | on / on | Good. |
| Crons | **none defined** | To add with the packaging (daily sweep). |
| Firewall | enabled; one custom rule **"Block all traffic" (inactive)**; managed rules: only `gen` and `rce` ruleset in *log* mode | The inactive rule is a ready-made **pause button** (checklist 13.8): turn it on to deny every request. |
| Web Analytics / Speed Insights | project ids exist, **no script in the client** (Speed Insights `hasData: false`) | Free on Hobby within limits; needs a package or script to collect anything. Optional. |
| Last deploys | production `d6bf984` READY; two earlier production builds (`985e19b`, `e128ae9`) **ERROR** — the react-router/`cookie` clash fixed by PR #23 | The client build works on Vercel now. |
| Anonymous probe of the live site | `/` 200; `/api/health` **200 text/html** and `/robots.txt` **200 text/html** | Confirms 6.3: the SPA rewrite swallows `/api`. The live site has no backend today. |
| Response headers on `/` | HSTS (2 y, preload), `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `nosniff`, referrer + permissions policy | Safe headers present; strict CSP still to do. |

**Environment variables (47 entries; names only):** present for Production and Preview — `JWT_SECRET`, `JWT_EXPIRES_IN`, `DATABASE_URL`, `DIRECT_URL`, `S3_*` (5), `STORAGE_PREFIX`, `EMAIL_MODE`, `EMAIL_PROVIDER`, `EMAIL_FROM`, `SMTP_USER`, `SMTP_PASS`, `RESEND_API_KEY`, `GEMINI_API_KEY`, `GEMINI_API_KEYS`, `GEMINI_MODEL`, `TURNSTILE_SECRET_KEY`, `VITE_TURNSTILE_SITE_KEY`, `VITE_API_BASE_URL`, `CRON_SECRET`; Production only — `CLIENT_URL`.
**Missing for production:** `SUPERADMIN_EMAIL`, `SUPERADMIN_NAME`, `SUPERADMIN_PASSPHRASE_HASH`, `KEYS_SECRET`, `EMAIL_ASSETS_URL`, `VITE_SUPPORT_EMAIL`, `SUPPORT_EMAIL`, `SMTP_BACKUPS` (if used), `GROQ_API_KEYS` (if used), `GEMINI_EMBED_MODEL` (default is fine).
**Good:** no `NODE_ENV`, no `DEMO_PASSWORD`, no `VITE_SUPERADMIN_PASSPHRASE_SHA256`, no `TEST_*`.
**Cannot be proven from here:** that Production and Preview values differ (sensitive values are write-only). `CRON_SECRET` exists in **Preview** too — checklist 6.5 says Preview must not hold production secrets; either delete it from Preview or give it a different value.
