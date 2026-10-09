# Security checklist — Phase B18 (written 2026-10-09)

The 110 lines of the owner's security guide (`Resources/PairDrop_files_20261002_2232/10-CHECKLIST.md`),
each with one of three answers: **PASS**, **FAIL**, **NOT TESTED** (with the reason). "Not applicable" means
HireLens has no such feature. Environment tested: **localhost and the Neon test branch** — nothing here was
run against the live site (that is B19).

Proof is named by test file (`server/test/…`) or by the probe done by hand on 2026-10-08. Accepted risks
are listed at the end.

## Before you start

| Line | Result | Note |
|---|---|---|
| Servers up | PASS | `health.test.ts`; local API + built client run for the browser passes |
| Accounts ready | PASS | Amit (admin), Neha / Priya / Rohan (recruiters, candidates), a second company (Threadline), the super-admin, a guest |
| Tokens fetched and length checked | PASS | Sessions minted with `signSession`; the cookie was checked non-empty each time |
| Route table built | PASS | `routes/index.ts → API_MOUNTS`; `hardening.test.ts` reads it and checks every route |
| Auth / authorization source read | PASS | `lib/session.ts`, `middleware/requireAuth.ts`, `services/login.ts`, `services/gate.ts`, `services/passwords.ts` |
| Environment confirmed | PASS | localhost + Neon **test** branch; tests never point at dev |
| Where file storage points | PASS | Tests use a fake storage; local runs use `STORAGE_PREFIX=test` |

## 02 · Authentication and sessions

| # | Result | Proof |
|---|---|---|
| 1 MFA | FAIL — **accepted risk** | No second factor, for the super-admin either (owner, 2026-10-08). The gate (passphrase + robot check + 10 tries / 15 min) is the only extra step |
| 2 Enumeration, login | PASS | `auth.login.test.ts` (unknown email, wrong password and the super-admin get the same 401); `hardening.test.ts` ("an email nobody has is asked the same way") |
| 3 Enumeration, reset | PASS | `passwords.test.ts` "nothing tells an account from thin air" (unknown, disabled and unverified accounts get the same answer) |
| 4 Timing under 50 ms | PASS | `auth.login.test.ts` "an unknown email takes about as long as a wrong password" |
| 5 Reset token long and random | PASS, with a note | It is a 6-digit code (`randomInt`, stored as an HMAC), not a link token. Guesses are limited: 5 wrong tries lock it (`passwords.test.ts`), and the code dies after 5 |
| 6 Single-use | PASS | `passwords.test.ts` "a code works once" |
| 7 Expires | PASS | `passwords.test.ts` "an expired code is refused with the same answer as a wrong one" |
| 8 Cannot reset another account via the body | PASS | The code is bound to the email's own row (`lib/codes.ts` looks it up by user id); `passwords.test.ts` |
| 9 Old sessions killed after reset | PASS | `passwords.test.ts` "old sessions are logged out"; reset bumps `tokenVersion` |
| 10 Rejected after logout | PASS | `auth.session.test.ts` "the old token is dead on the server" |
| 11 Short expiry | PASS | One-day `exp` in the token (`lib/session.ts`); "expired" token refused in `auth.session.test.ts` |
| 12 Cookie flags | PASS | `httpOnly`, `sameSite: lax`, `secure` when on Vercel (`lib/session.ts`). **Secure is NOT TESTED until the live site (B19)** |
| 13 Session rotates on login | PASS (not applicable as fixation) | Sessions are signed tokens, not server ids: every login mints a new one and there is no pre-login session to fix |
| 14 Demoting invalidates the token | PASS | `auth.session.test.ts` "the role and company in the token are NOT trusted — the database decides"; "disabled … mid-session: the next request is refused" |
| 15 No secrets in repo or history | PASS | `.env` never committed; no key-shaped strings (Google, Neon, Groq, private keys) in the working tree or in the text files of all 50 commits (scanned 2026-10-09). Binary documents in history were not scanned |
| 16 Tampered token | PASS | `auth.session.test.ts`; curl probe 2026-10-08 → 401 |
| 17 `alg: none` | PASS | `auth.session.test.ts`; curl probe → 401 |
| 18 Issuer / audience | PASS | `auth.session.test.ts` "wrong issuer/audience" |
| 19 Default credentials on live | NOT TESTED | Needs the live site (B19). Demo accounts exist only in dev and preview data |
| 20 Supporting services protected | NOT TESTED | The database is Neon (credentials only; no public console of ours). Check Neon's IP and role settings in B19 |

## 03 · Access control

| # | Result | Proof |
|---|---|---|
| 21 IDOR, GET | PASS | `idor.test.ts` — every id route, every verb, five kinds of attackers, victim rows identical before and after (about 590 probes, plus a control test that the owners get 200). Browser round on the test branch |
| 22 IDOR, PUT / PATCH / DELETE | PASS | Same test; replayed writes in the browser answered 403 / 404 / 400 |
| 23 No token → 401 | PASS | `hardening.test.ts` "every route that isn't on the public list answers 401" |
| 24 Nested routes | PASS | `idor.test.ts` (job → applicants → evaluations; board of a job that is not yours) |
| 25 Tenant id in the body | PASS | `idor.test.ts` "ids and privileges sent in the body or the query are ignored" |
| 26 Tenant id in the query | PASS | Same describe ("a list can't be widened to another company") |
| 27 Bulk operations | PASS | Applicant stage moves and template lists are checked per item (`idor.test.ts`, `approvals.test.ts`). Not a separate bulk-delete anywhere |
| 28 Mass assignment | PASS | `idor.test.ts` "a candidate can't make themselves staff through their profile"; unknown fields are stripped by Zod |
| 29 Every route 401 without a token | PASS | See 23 |
| 30 Admin routes reject low privilege | PASS | `ai.test.ts` "RBAC"; `idor.test.ts`; every route's role guard exercised by the route-table test and the per-feature tests |
| 31 `/metrics`, `/debug`, docs not public | PASS | curl probes on localhost → 404 for `/metrics`, `/.env`, `/.git/config`, `/debug`, `/graphql`, `/docs` |
| 32 Negative and zero values | PASS | Zod ranges on the shared schemas (vacancies, salary, limits); `ai.test.ts` "bad limits answer 400". Not every field probed one by one |
| 33 Impossible dates | NOT TESTED | Date fields (closing date) are validated by Zod, but no probe round was done on them |
| 34 Steps cannot be skipped | PASS | Login → verify → approve order in `auth.login.test.ts`, `signup.test.ts` (an unverified or pending account cannot log in); setup ticket needs the code |
| 35 Once-only actions | PASS | `passwords.test.ts` code works once; `applications.test.ts` one application per job; `hardening.test.ts` + `signup.test.ts` for codes |
| 36 Totals reconcile | NOT TESTED | No probe round on counters/analytics after abuse; `analytics.test.ts` checks the sums against rows in normal use |
| 37 Payment, price recomputed | Not applicable | No payments |
| 38 Negative quantity | Not applicable | No payments |
| 39 Success URL unlocks nothing | Not applicable | No payments |

## 04 · Input and injection

| # | Result | Proof |
|---|---|---|
| 40 Probe set, no 500s | PASS | curl probes 2026-10-08 (injection strings on search, odd ids, huge bodies); `hardening.test.ts` "a crash, a bad body and an unknown address are the plain error shape" |
| 41 Wrong JSON types | PASS | Zod `.strict` parsing: `hardening.test.ts` "anything but true or false is refused"; `text/plain` bodies → 415 |
| 42 XSS renders as text | NOT TESTED | React escapes by default and nothing uses raw HTML (44), but no payload round was run through every page |
| 43 XSS in exports and emails | NOT TESTED | Email templates escape their values (`eventEmails.test.ts` covers the templates); no hostile-payload round was run. There are no PDF / Excel exports |
| 44 `dangerouslySetInnerHTML` | PASS | None in `client/src` (searched 2026-10-09) |
| 45 CSRF | PASS | A cross-site write with a valid cookie → 403 (curl probe); JSON-only bodies; `SameSite=Lax` |
| 46 SameSite; no state-changing GET | PASS | Cookie `lax`; `auth.session.test.ts` "logout is not reachable with GET" |
| 47 Path traversal | PASS | `auth.session.test.ts` "hostile ids: traversal, encodings and SQL fragments"; curl probes → 404 / 400. Storage keys are generated server-side |
| 48 SSRF, internal addresses | Not applicable | The server never fetches a URL a user gives it (Gemini, Groq, Resend, Backblaze have fixed addresses) |
| 49 SSRF, redirects | Not applicable | Same |
| 50 Upload type by content | PASS | `files.rules.test.ts` "the first bytes decide the type" |
| 51 Filename generated server-side | PASS | Keys are random (`logos/<companyId>/<random>.webp`, resume keys likewise); display names are cleaned (`files.rules.test.ts`) |
| 52 Size capped | PASS | `files.rules.test.ts` ("at most" limit); PDF 5 MB / 5 pages (B6) |
| 53 `nosniff` / `attachment`, SVG | PASS | `helmet` sets `nosniff`; logos are re-encoded to WebP (`files.rules.test.ts` "a payload glued after the image doesn't survive"); SVG is not accepted; `Content-Disposition` safe for any name |
| 54 Open redirect, allow-list | PASS | The only redirect target (`from` after login) lives in in-memory router state set by the app's own code; it cannot come from a link. The file redirects point at Backblaze links the server signs |
| 55 `//evil.com`, `javascript:` | PASS | Same: no URL parameter feeds a redirect |

## 05 · API and transport

| # | Result | Proof |
|---|---|---|
| 56 Origin not reflected | PASS | curl probe: no CORS header for any origin |
| 57 `Allow-Credentials` | PASS | No CORS headers at all (same origin on Vercel) |
| 58 Near-miss domains | PASS | Same: nothing is allowed, so nothing near-matches |
| 59 Login limited | PASS | `auth.login.test.ts` (5 tries lock an email; 60 lock a network); `hardening.test.ts` burst tests |
| 60 Reset, signup, upload, AI limited | PASS | `passwords.test.ts` (10 asks / hour), `signup.test.ts`, `uploads.test.ts`, `ai.test.ts` "limits"; `hardening.test.ts` "every public write without a rule of its own is counted" |
| 61 `X-Forwarded-For` rotation | PASS locally | `auth.login.test.ts` "rotating X-Forwarded-For doesn't reset the count" (the header is ignored off Vercel). **On Vercel the app trusts the proxy header as a whole** — NOT TESTED until B19 (see the dependency note on `proxy-addr`) |
| 62 GraphQL introspection | Not applicable | No GraphQL |
| 63 GraphQL limits | Not applicable | |
| 64 WebSocket | Not applicable | No WebSockets (the bell polls every 60 s) |
| 65 Supabase RLS | Not applicable | Postgres on Neon through our own API only; no client-side database access |
| 66 Race, 20 parallel | PASS | `hardening.test.ts` "tries sent at the same instant can't outrun the count" (12 simultaneous wrong logins); `auth.login.test.ts` simultaneous tries; "send a code" locks the row so two requests send one code; password change claimed on `tokenVersion` |
| 67 Mixed operations | NOT TESTED | No cancel + confirm style race round beyond 66 (upload confirm vs discard is protected by the same claim pattern, not raced) |
| 68 Outbound timeouts | PASS | Resend, Gmail, Backblaze and AI calls have timeouts (B18, `lib/email.ts`, `lib/storage.ts`) |
| 69 `statement_timeout` | PASS | 30 s set by migration `20261008230000_b18_statement_timeout`. Re-checked 2026-10-09 through both the direct and the pooled test address: `show statement_timeout` → `30s` on both. The client cap (`query_timeout` 30 s in `lib/db.ts`) applies as well |
| 70 No jobs stuck in `running` | PASS | Scoring runs are retried by the sweep (`ai.test.ts` "the nightly retry fills the score in"); no long-lived job table |
| 71 Fail open | PASS | A failed AI or email call never turns into success; `health.test.ts`; AI busy → "Scoring is busy" (`ai.test.ts`). Database down → 500 with the plain error shape (it does not answer 200) |
| 72 Malformed tokens → 401 | PASS | `auth.session.test.ts`; `hardening.test.ts` "a forged or tampered cookie is no session either" |

## 06 · Webhooks

All lines (73–81): **Not applicable** — HireLens receives no webhooks (Resend and Cloudflare are called by
us, never call us).

## 07 · Exposure and leaks

| # | Result | Proof |
|---|---|---|
| 82 No hashes or tokens in responses | PASS | Response shapers list fields explicitly; `idor.test.ts` reads whole bodies; code and ticket values appear only in the reply meant for them |
| 83 Errors generic, no stack | PASS | `hardening.test.ts` "answers never carry a stack trace or the server's name"; `x-powered-by` off |
| 84 Exports hide columns | Not applicable | No exports |
| 85 No log endpoint | PASS | No such route (`/logs`, `/metrics` → 404) |
| 86 No passwords or tokens in logs | PASS | `middleware/requestLog.ts` logs the path only and masks the email-view token; `ai.test.ts` "no key in any answer or log"; the gate logs nothing for a bad try |
| 87 `.log` files ignored | PASS | `.gitignore` has `*.log`; `git ls-files` lists no `.log` or `.env` file |
| 88 Source maps 404 | PASS locally | Build output has no `.map` files (0 in `client/dist/assets`). Live check in B19 |
| 89 Preview not public | FAIL until B19 | Vercel Previews are public and use the dev database with demo accounts. **B19 item: turn on Deployment Protection** |
| 90 DB port from the internet | NOT TESTED | Neon exposes TLS with credentials, as designed; IP allow-list not set. Review in B19 |
| 91 `/.git/config`, `/.env` | PASS locally | curl probes → 404. **Live domain: NOT TESTED (B19)** |
| 92 No tokens in `localStorage` | PASS | The session is an `httpOnly` cookie. `localStorage` only holds the command palette's recent items; `sessionStorage` only the signup form drafts and intro flags (searched 2026-10-09) |
| 93 Cleared on logout | PASS | `lib/recent.ts` clears the palette's recents on sign-out; the signup drafts are in `sessionStorage` (gone when the tab closes) and reset on submit |
| 94 No service-role key in the client | PASS | Only `VITE_` values in the client: API address and the Turnstile **site** key (public by design) |

## 08 · Build and CI/CD

| # | Result | Proof |
|---|---|---|
| 95–100 | Not applicable until B19 | There is no `.github` folder and no CI pipeline yet. When CI is added: no `pull_request_target`, read-only permissions, actions pinned to a commit, no `curl \| bash` |
| 97 Branch protection | NOT TESTED | GitHub setting; check on the repository in B19 |
| 101 Lockfile committed; CI uses a frozen install | PASS / not applicable | `bun.lock` committed in `client/`, `server/`, `shared/`; the project uses **bun**, not npm (`bun install --frozen-lockfile` when CI exists) |
| 102 No `*` or `latest` | PASS | None in the three `package.json` files (searched 2026-10-09) |
| 103 Audit reviewed | NOT TESTED — waiting for the owner | `bun audit` 2026-10-08: server — `proxy-addr` critical (IP spoofing through a trusted subnet; the app trusts Vercel's proxy as a whole, so likely not reachable), `qs` moderate, `mysql2` and `deepmerge-ts` (Prisma tooling only); client — `react-router` high (RSC mode, not used), the rest build tools. All have in-range fixes through `bun update`. Decision pending |

## 09 · AI-specific

| # | Result | Proof |
|---|---|---|
| 104 Parsed in try/catch, schema-validated | PASS | `ai.test.ts` "an answer that isn't JSON, or isn't the asked shape, leaves the score empty" |
| 105 Malformed / oversized | PASS | `ai.test.ts` (score clamped to 0–100, feedback cut to 3 points; unparsable → empty, retried) |
| 106 Prompt injection doesn't change the result | PASS | `ai.test.ts` "the resume is passed as data: fenced, and a closing tag typed inside it can't end the fence"; `aiQuality.test.ts` and the `ai:eval` bar (90 % + every injection case) from B13c; "injection" badge shown to recruiters |
| 107 Generated content labelled | PASS | Match scores, summaries, strengths and gaps are shown as AI output; the AI-text badge (B13c) |
| 108 No service-role key on the AI path | PASS | The AI path only gets resume text and the job description; keys are in the database, encrypted, and never in answers (`ai.test.ts`) |
| 109 Human approval for consequential actions | PASS | The AI only scores; it never moves, rejects or hires anyone — recruiters do |
| 110 Context scoped to the tenant | PASS | A match prompt holds one resume and one job; the blind match leaves out the name and photo (B13c); `idor.test.ts` checks no cross-company reads |

## Closing out a round

| Line | Result |
|---|---|
| Every changed record restored and verified | PASS — victim tables compared before and after in `idor.test.ts` and the browser round |
| XSS payloads deleted | Not applicable — no XSS payload round was run (42, 43 are NOT TESTED) |
| Uploaded test files deleted | PASS — tests use a fake storage; browser runs used the test prefix |
| Test orders or leads removed | Not applicable |
| Temp files deleted | PASS — scratch files of the earlier chat deleted; this chat's removed after use |
| Findings recorded | See below |
| Findings labelled local-only | Yes — every PASS above was proven on localhost / test branch |
| Severity assigned | See below |

## Findings

| Finding | Severity | Status |
|---|---|---|
| A login try without a robot-check token, arriving when the count was one below the limit, locked the email although it was turned away (found in the inline security review) | Low | **Fixed 2026-10-09** (`services/login.ts`; test in `hardening.test.ts`) |
| Login tries were checked before they were counted, so 12 simultaneous wrong logins all got a password check | Medium | **Fixed** (`countTry`); tested |
| Kanban board stayed on its skeleton forever when the job failed to load | Low | **Fixed**; guarded by a new test in `KanbanBoard.test.tsx` (fails without the fix) |
| Previews are public and use the dev database | Medium | Open — B19 (Deployment Protection) |
| No strict content security policy | Low | Open — B19 (needs a Vercel Preview) |
| Dependency advisories (103) | See 103 | Waiting for the owner's decision |

## Accepted risks (owner, 2026-10-08)

- No second factor for the super-admin (line 1).
- Signup says "this email already has an account" (a person can learn whether an email is registered; the helpful message was kept; the form is behind the robot check and the per-network limits).
- After 15 minutes a network that is locked out blocks everyone on it; the limits were raised for shared Wi-Fi instead.
- A logo stays visible in browsers that already loaded it for up to 1 hour after its company is disabled.

## NOT TESTED — to do on the live site in B19

Default credentials (19), cookie `Secure` flag (12), `X-Forwarded-For` behind Vercel (61), source maps (88),
`/.env` and `/.git/config` on the live domain (91), preview deployments (89), database network access (90),
branch protection (97).
