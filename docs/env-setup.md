# HireLens — Environment setup (backend phase)

> How to create every outside account the backend needs, and exactly which value goes
> into which env variable. Companion to [architecture.md](architecture.md) and [memory.md](memory.md).
> **Last updated:** 2026-10-11 (the sweep's schedule and test counts) · 2026-10-04 (B15b: `KEYS_SECRET`) · 2026-10-04 (B15: `SMTP_BACKUPS`, `SUPPORT_EMAIL`, where email links point) · 2026-10-04 (B13b: `GEMINI_EMBED_MODEL`, the `vector` extension, `bun run ai:embed`; B13: `GROQ_API_KEYS`) · 2026-10-03 (B8: no new variable; the daily sweep also clears old read notifications) · 2026-10-03 (B7: `EMAIL_MODE` / `EMAIL_PROVIDER`, `CRON_SECRET`, Turnstile now checked, `GEMINI_API_KEYS` pool) · 2026-10-03 (B6: §2 CORS rule set, the `tmp/` lifecycle rule to add, `db:seed:files`, storage variables now required) · 2026-10-03 (B5: §7 the gate's hash moved to the server — `SUPERADMIN_PASSPHRASE_HASH`, `bun run gate:hash`; the client variable is gone) · 2026-10-02 (B3: §8 database commands and seeds; `DEMO_PASSWORD`, `SUPERADMIN_EMAIL`, `SUPERADMIN_NAME`) · 2026-09-29

**Never paste a secret into chat, a commit or a screenshot.** Put values only into
`server/.env` / `client/.env` (both git-ignored). `*.env.example` files hold names and dummy values only.

---

## 0. Decisions behind this setup (2026-09-29)

| Topic | Choice | Why |
|---|---|---|
| Hosting | **Vercel for frontend AND backend** (Hobby), function region **Singapore `sin1`**, Express on the **Node runtime** | One platform and one push; same domain, so the auth cookie is first-party with no proxy; no Render-style 1-minute sleep. Replaces Render. Hobby = non-commercial use only. |
| Database | **Neon**, one project `HireLens`, region **AWS Singapore**, PostgreSQL 18, branches `production` (live) + `dev` (localhost + Vercel Preview) + `test` (server tests only — wiped on every run; added 2026-10-02) | Closest Neon region to India (no Mumbai), next to the `sin1` functions. Tests reset the `dev` branch, never `main`. |
| ORM connection | **Prisma 7 + `@prisma/adapter-pg`** | Prisma 7 requires a driver adapter. App uses the **pooled** URL (many function instances → pooling matters), migrations the **direct** URL (the pooler breaks migration locks). |
| Runtime | **bun** for installs, scripts, local dev and tests; **Node** in production on Vercel | Vercel's Bun runtime is still Beta. So the server code avoids Bun-only APIs (`Bun.s3`, `Bun.password`). |
| File storage | **Backblaze B2**, region **EU Central (Amsterdam)**, one private bucket with `dev/` and `prod/` prefixes | 10 GB free with **no card**; S3-compatible; presigned URLs + CORS supported. No Asia region exists — Amsterdam is closest. Replaces Cloudflare R2 (needs a card). |
| S3 client | **AWS SDK v3** (`@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner`) | Works on Node (Vercel) and Bun (local). |
| Vercel limits the design follows | Files never pass through the API (4.5 MB body limit): the signup score preview and exam PDF/OCR first upload to B2, then the server reads them from B2. Rate-limit and lockout counters live in **Postgres** (functions don't share memory). Emails sent after the response use `waitUntil`. | |
| Email | **Gmail SMTP** now (§3b, decided later on 2026-09-29); Resend once a domain is verified (`EMAIL_PROVIDER=gmail\|resend`). `EMAIL_MODE=log` in tests | Without a verified domain Resend's test sender only delivers to your own account email, and it can't send as `@gmail.com`. |
| AI | **Gemini `gemini-3.5-flash-lite`** (model name in `GEMINI_MODEL`) | `gemini-2.0-flash-lite` (old docs) was shut down 2026-06-01. A Google AI Pro subscription does **not** add Gemini API quota — the API free tier is separate. |
| Session | JWT in an httpOnly cookie, **1 day** | Plus bcrypt, rate limits (IP + email), same error for wrong email/password, account lockout, `tokenVersion` logout-everywhere, strong password rule. |
| CAPTCHA | **Cloudflare Turnstile** on login, signup, forgot password, recruiter access request | Free; test keys work on localhost with no setup. |
| API URL | `VITE_API_BASE_URL=/api` everywhere: Vite proxy → `localhost:5000` in dev, same Vercel domain in production | Same-origin in both, so cookies behave the same. |
| Mocks | Left the app in B16; they live on as the client tests' fake server behind **MSW** (`bun run build` fails if any reaches the bundle) | Server rules are tested with `bun test` + Supertest. |

---

## 1. Neon (database) → `DATABASE_URL`, `DIRECT_URL`

1. Sign in at **console.neon.tech**.
2. **New project** → Name `hirelens` → Postgres version: the default → Region **AWS Asia Pacific (Singapore)** → Create.
   *The region can't be changed later.*
3. Left menu **Branches**: the default branch (`main` / `production`) is production. Click **Create branch** → name `dev` → parent: the default branch → Create.
4. Open the project **Dashboard → Connect**:
   - Branch: **dev** · Database: `neondb` · Role: `neondb_owner`.
   - **Connection pooling ON** → copy the string (hostname contains `-pooler`) → paste as `DATABASE_URL` in `server/.env`.
   - **Connection pooling OFF** → copy again (no `-pooler`) → paste as `DIRECT_URL`.
   - **Three branches, three jobs** (2026-10-02):

     | Branch | Used by | Variables | Wiped? |
     |---|---|---|---|
     | `production` | the live site (Vercel Production) | Vercel only | never |
     | `dev` | your localhost (`bun run dev`, seeds, Studio) + Vercel Preview | `DATABASE_URL`, `DIRECT_URL` | only by `db:reset:dev` |
     | `test` (parent: `dev`, id `br-frosty-grass-azi2xiko`) | `bun test` (you or an AI agent) | `TEST_DATABASE_URL`, `TEST_DIRECT_URL` | on **every** test run |

     The `test` branch was created with the Neon CLI: `bunx neonctl branches create --project-id odd-grass-63184550 --name test --parent dev`, then `bunx neonctl connection-string test --project-id … [--pooled]` for the two strings. **After every new migration run `bun run db:deploy:test`** (applies it to the `test` branch) — the tests only empty and re-seed the tables, they don't migrate.
5. Do **not** put the **production** branch's strings in your local `.env`. They go into Vercel only, at deployment. (If one ever lands there by mistake, the seeds, the reset and the tests refuse a database marked production — §8.)

## 2. Backblaze B2 (files) → `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`

1. Sign up at **backblaze.com → B2 Cloud Storage → Sign up**. On the sign-up form choose region **EU Central**. *Fixed per account.* No card needed for the first 10 GB.
2. Verify your email.
3. **Buckets → Create a Bucket**: name e.g. `hirelens-files-jaydeep` (must be globally unique) → Files in bucket: **Private** → Default encryption: Enable → Object Lock: Disable → Create.
   Paste the name as `S3_BUCKET`.
4. On the bucket card, read **Endpoint** (e.g. `s3.eu-central-003.backblazeb2.com`). If the number after `eu-central-` differs from `003`, change **both** `S3_ENDPOINT` and `S3_REGION` to match.
5. **Application Keys → Add a New Application Key**: name `hirelens-server` → Allow access to bucket: **only your bucket** → Type of access: **Read and Write** → file name prefix and duration: leave empty → Create.
   - `keyID` → `S3_ACCESS_KEY_ID`
   - `applicationKey` → `S3_SECRET_ACCESS_KEY` — **shown only once**; copy it immediately.
   - Never use the *Master Application Key*.
6. **Lifecycle Settings → "Keep only the last version of the file"** → Update Bucket. The default ("Keep all versions") only *hides* deleted files, so deleted resumes (personal data) would stay stored and keep using the 10 GB.
7. **Bucket CORS** (B6 — so the browser can PUT straight to the bucket). Set through the S3 API with the app key on 2026-10-03; it reads:
   `AllowedOrigins: http://localhost:5173 · AllowedMethods: PUT, GET, HEAD · AllowedHeaders: content-type · ExposeHeaders: ETag · MaxAge: 3600`.
   At deployment (B19) add the Vercel domain(s) to `AllowedOrigins` (Bucket Settings → CORS Rules, or the same API call). `server/test/storage.b2.test.ts` checks it.
8. **Lifecycle rule for uploads nobody claimed — owner step.** Every upload lands under `<prefix>/tmp/` first; the app deletes refused and cancelled ones at once and the daily sweep (B7) the rest, but add a safety net: **Buckets → Lifecycle Settings → Use custom lifecycle rules → Add**: file name prefix `dev/tmp/`, *days from uploading to hiding* **1**, *days from hiding to deleting* **1**; the same for `prod/tmp/` (and `test/tmp/`). The S3 API can't set this on B2.
9. **Demo files** (dev only): `cd server && bun run db:seed:files` uploads one generated PDF for each demo resume row, so demo applicants' resumes open (add-only — re-running uploads nothing new).

## 3. Resend (email) → `RESEND_API_KEY`

1. Sign up at **resend.com** with the email you want test emails delivered to.
2. **API Keys → Create API Key**: name `hirelens-dev` → Permission **Sending access** → Create → copy `re_…` → `RESEND_API_KEY`.
3. Leave `EMAIL_FROM=HireLens <onboarding@resend.dev>` and `EMAIL_MODE=log` for now.
4. Later (before the demo): buy/verify a domain under **Domains** (DNS records), then change `EMAIL_FROM`.

## 3b. Gmail SMTP (the email actually used now) → `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`

Resend can't send *as* an `@gmail.com` address (gmail.com's DMARC policy is quarantine), and without a domain it only mails you. Gmail SMTP sends from your Gmail to anyone (500 recipients/day), so `EMAIL_PROVIDER=gmail` until a domain exists.

1. In the sending Google account: **Security → 2-Step Verification → Turn on** (App Passwords don't exist without it).
2. Open **myaccount.google.com/apppasswords** → App name `HireLens` → **Create** → copy the 16 letters (no spaces) → `SMTP_PASS`.
3. `SMTP_USER` and the address in `EMAIL_FROM` must be that same Gmail address — Gmail rewrites any other sender.

## 4. Google Gemini (AI) → `GEMINI_API_KEY`

1. Go to **aistudio.google.com** → **Get API key** → **Create API key** (in a new or existing Google Cloud project).
2. Copy it → `GEMINI_API_KEY`.
3. **Several keys (owner decision 2026-10-03):** keys from different Google accounts go into `GEMINI_API_KEYS`, comma-separated, in the order they should be tried; from B13 the server moves to the next key when one is out of quota or refused. Put the least trusted account's key last. Add the same variable in Vercel (Production and Preview, Sensitive) by hand.
4. Leave billing off, so you stay on the free tier. AI Studio's **Rate limits** page shows your exact quota for `gemini-3.5-flash-lite`.
5. Read Google's Gemini API terms for the free tier: free-tier prompts may be used to improve Google products. That matters because resumes contain personal data.
6. **Backup provider — Groq (B13):** create a key at **console.groq.com** → **API Keys** and put it in `GROQ_API_KEYS` (several keys comma-separated, same rules as above). Groq is asked only when no Gemini key can answer, and only for text (a scanned PDF waits for Gemini). `GROQ_MODEL` must be a model your account lists (`openai/gpt-oss-120b` today — the free tier allowed 1,000 requests a day and 8,000 tokens a minute per key on 2026-10-04).
7. **Check the keys:** `cd server && bun run ai:check` asks every key one small question and prints its position and the result (never a key). `bun run ai:check --real` puts each key, alone, through the real scoring work (3–4 requests per key).

## 5. Cloudflare Turnstile (CAPTCHA) → `VITE_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`

The files already hold Cloudflare's **always-pass test keys**, so this step is optional until deployment.

1. Create a free Cloudflare account at **dash.cloudflare.com** (no card needed for Turnstile).
2. **Application security → Turnstile → Add widget manually** (not "Set up with Spin", which has an AI agent write the integration code): name `HireLens` → Hostnames: `localhost` (add the Vercel domain later) → Widget mode: **Managed** → Create.
3. **Site Key** → `VITE_TURNSTILE_SITE_KEY` in `client/.env`; **Secret Key** → `TURNSTILE_SECRET_KEY` in `server/.env`. Always swap both together.

## 6. Vercel (deployment)

The variables are **already set** in Vercel → Project → Settings → Environment Variables (2026-09-29, see memory.md): Production uses the Neon **`production`** branch strings, its own `JWT_SECRET`, `STORAGE_PREFIX=prod`, `EMAIL_MODE=send`, `CLIENT_URL` and the real Turnstile keys; Preview uses the Neon `dev` strings, `STORAGE_PREFIX=dev`, `EMAIL_MODE=log` and the Turnstile test keys. **`NODE_ENV` is deliberately NOT set in Vercel** (it would skip devDependencies and break the Vite build).

**Done at deployment (B19, 2026-10-16/17):**
- Root Directory = the repository root, framework "Other". The root `vercel.json` runs `scripts/vercel-build.mjs`, which writes `.vercel/output` (client static files, the API bundled into one Node 22 function in `sin1`, the safe headers and the report-only CSP, the daily cron `0 20 * * *` = 01:30 India for `/api/internal/sweep`).
- Production also has `SUPERADMIN_EMAIL`, `SUPERADMIN_NAME`, `SUPERADMIN_PASSPHRASE_HASH` (temporary phrase — rotate it, b19-human-checklist §I), `CRON_SECRET`, `KEYS_SECRET`, `GEMINI_API_KEYS`, `SUPPORT_EMAIL`, `VITE_SUPPORT_EMAIL`, `EMAIL_ASSETS_URL=https://hire-lens-wheat.vercel.app/email` (the build copies the email pictures to `/email`), `SENTRY_DSN` and `VITE_SENTRY_DSN` (also on Preview). `DEMO_PASSWORD` is never set.
- Production `VERCEL_ENV` makes the server treat itself as production (`config.ts`) — `NODE_ENV` stays unset.
- Link previews (UI polish Phase 10): `client/scripts/writePreviewPages.mjs` (run by `bun run build`) writes `about.html`, `jobs.html` … beside `index.html`, and the build adds a route for each exact path. After a deploy, check one with `curl -A "WhatsApp/2.23" https://<address>/stories` (look at `og:title`); chat apps cache a preview, so test a new link with `?v=2`, or LinkedIn Post Inspector.
- The production database was migrated (`db:deploy`, 13 migrations) and seeded with `NODE_ENV=production bun run db:seed:base` after a rehearsal on a throw-away branch; it carries the production marker (§8).
- B2 CORS allows `https://hire-lens-wheat.vercel.app` and localhost — not the random Preview addresses, so uploads are tested on the live site.
- Previews are behind Vercel's login (Deployment Protection). A tool that must check one needs a "Protection Bypass for Automation" key (Project → Settings → Deployment Protection); revoke it afterwards.
- From the repository root, the Vercel CLI needs `--project hire-lens` (the folder is not linked). In Git Bash, prefix `vercel api /v…` calls with `MSYS_NO_PATHCONV=1`.

---

## 7. Hidden super-admin gate (passphrase)

The super-admin logs in only through the gesture on `/login` (docs/signup-and-approval-flow.md §11).
Since B5 the passphrase is checked **on the server** against a bcrypt hash.
**Never write the passphrase in a file.** Put only its hash in `server/.env`:

```bash
cd server
bun run gate:hash        # asks for the passphrase (12+ characters), prints one line
```

Paste the printed line — `SUPERADMIN_PASSPHRASE_HASH=…` — into `server/.env`, then **restart
`bun run dev`** in `server/` (the server reads `.env` only at start-up). How to use the gate, step
by step: [signup-and-approval-flow.md §11.1](signup-and-approval-flow.md).

- Empty or missing = the gate never opens (the app still starts).
- The value is the bcrypt hash **base64-encoded**. A raw bcrypt hash is full of `$`, which `.env`
  loaders expand as variables (bun turns it into an empty string), so the script encodes it. A raw
  hash is also accepted where nothing expands it (Vercel's dashboard).
- A value that isn't a bcrypt hash stops the server at start-up with a message naming the variable.
- Production (B19) gets its **own** passphrase and hash, set in Vercel — not the local one.
- `VITE_SUPERADMIN_PASSPHRASE_SHA256` no longer exists: delete the line from your `client/.env`
  if it is still there, and from Vercel at B19.

## 8. Database commands and seeds (from phases.md B3)

All from `server/`, all with **bun**. The Prisma CLI reads the **direct** URL (`DIRECT_URL`); the app and the seeds use the **pooled** `DATABASE_URL`. Both must point at the Neon **`dev`** branch locally.

| Command | What it does |
|---|---|
| `bun install` | also runs `prisma generate` (the client lands in `src/generated/prisma`, git-ignored) |
| `bun run db:migrate` | `prisma migrate dev` — create/apply a migration while developing. **Interactive: run it yourself in a terminal** (Prisma refuses it from a non-interactive shell) |
| `bun run db:deploy` | `prisma migrate deploy` — apply existing migrations (production, B19) |

**A merge that carries a migration:** production does not migrate on deploy. Apply the migration to the production Neon branch by hand **before or with the merge**, and say so in the PR (UI polish Phase 6's migration was missed for a day while its code was live, so a column was missing).
| `bun run db:seed` | base + demo seed (dev only; needs `DEMO_PASSWORD`) |
| `bun run db:seed:base` | base seed only — the one production gets |
| `bun run db:reset:dev` | empties every table (schema stays). Refuses production |
| `bun run db:studio` | Prisma Studio (browse the tables) |
| `bun run gate:hash` | prints the `SUPERADMIN_PASSPHRASE_HASH=…` line for the hidden gate (§7) |
| `bun run db:seed:files` | (B6, dev) uploads a generated PDF for every demo resume row that has no file yet, under `dev/` — needs the whole `server/.env` (storage keys) |
| `bun run db:seed:files --refresh` | (B13b, dev) writes the generated demo resumes again — each demo candidate now has a background of their own. Follow with `bun run ai:embed --reread` |
| `bun run ai:check` · `--real` | (B13) asks every AI key one small question · puts each key alone through the real scoring work |
| `bun run ai:eval` · `--groq` · `--only=<text>` · `--pdfs` | (B13c) does the AI judge **well**? Sends 22 made-up resumes (32 resume–job pairs with a known band) and 11 prompt-injection cases to the real model through the app's own scoring code; passes at 90% in band and every injection held. About 50 requests from the day's budget. The report goes to `Resources/Testing Docs/AI eval/`. `--groq`: the same set on the backup · `--only`: the cases whose id holds the text · `--pdfs`: write the PDFs and stop (no AI). **Run it after every change to a prompt** (and raise `PROMPT_VERSION`). |
| `bun run ai:embed` | (B13b) reads every published job and every resume that has no numbers yet for search by meaning — run once after the B13b migration and after changing `GEMINI_EMBED_MODEL`. It also keeps the text of resumes read before the exact-word match existed (no AI call). `--check` asks every Gemini key for one embedding; `--reread` reads every resume again |
| `bun test` | server tests (804 in 38 files on 2026-10-11, about 45 minutes from Singapore — run the files you touched one by one) — **they empty and re-seed the Neon `test` branch** (`TEST_DATABASE_URL` + `TEST_DIRECT_URL` in `server/.env`; `test/helpers/env.ts`, preloaded through `bunfig.toml`, swaps them in). Your `dev` data is never touched. Without both variables — or if they equal `DATABASE_URL` / `DIRECT_URL` — the tests refuse to start (owner decision 2026-10-02; before that they wiped `dev`). One file: `bun test test/db.tables.hiring.test.ts`. After a run, `bun run db:reset:dev && bun run db:seed` gives a clean demo world again |
| `bunx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` | drift check — must print "This is an empty migration" |

**Variables the seeds read** (`server/.env`, git-ignored):

- `DEMO_PASSWORD` — one password for **every demo account** (also Rajesh's temporary password). Since B5 this is what you **type** on `/login` with a demo email (e.g. `amit@hirelens.com`) — the 1-click demo buttons are gone. 8+ characters, a number, a symbol. The demo seed refuses to run without it. To change it: edit the value, then `bun run db:reset:dev && bun run db:seed` (the seed is add-only, so a plain re-seed keeps the old hashes).
- `SUPERADMIN_EMAIL`, `SUPERADMIN_NAME` — the seeded super-admin (`u-super-1`, no password — the hidden gate is its only door). Optional locally: falls back to `rhea@hirelens.app` / Rhea Menon. Set them to your own inbox before B7. **Required in production** — the base seed refuses without both. Re-running the base seed updates the super-admin's email and name.

**Production safety.** The base seed run with `NODE_ENV=production` writes `PlatformSetting environment = "production"`. The demo seed, `db:reset:dev` and the test helper refuse to run when `NODE_ENV=production` **or** that row exists — so a production URL pasted into a local `.env` can't be wiped or filled with demo data.

**Notes**
- Both seeds are idempotent and add-only: a re-run adds missing rows and never overwrites (a super-admin's edits survive; a deleted global template comes back).
- `pg` warns that `sslmode=require` will change meaning in pg v9; the server asks for `sslmode=verify-full` itself (`src/lib/pgUrl.ts`), which is what `require` means today — leave Neon's URLs as copied.
- `prisma migrate reset` needs your explicit consent when an AI agent runs it. `bun run db:reset:dev` is the everyday way to empty dev.
- If a `bun install` is interrupted (terminal closed mid-install), bun's cache can keep half-written files and later installs break with `Invalid package config`. Fix: `bun pm cache rm`, delete `node_modules`, `bun install`.

## 9. Google Cloud project "HireLens" — Google Drive (planned B21) → `VITE_GOOGLE_CLIENT_ID`, `VITE_GOOGLE_PICKER_API_KEY`, `VITE_GOOGLE_APP_ID`

**Owner decisions (2026-10-16):** 100% free — **no billing account, no card, ever**. One new project
"HireLens" under `cppraja5722@gmail.com` for both Drive (this section) and push (§10); not one of the
Gemini-key projects. Places, Geocoding, Model Armor and Sign in with Google were dropped (Places and
Geocoding allow 1 request a day without billing).

Facts checked 2026-10-16 (sources in phases.md B21):
- `drive.file` is a **non-sensitive** scope: the person picks one file and the app sees only that file
  (and files it created). With only non-sensitive scopes Google verification is **optional**: no
  "unverified app" screen, no 100-user cap once the app is **published**. Without *brand verification*
  the consent screen shows the site's address instead of the name "HireLens" — acceptable.
- Drive API standard use is free (no billing account); far below the daily threshold.
- Exact-origin rule: each address is listed by hand, no wildcards → **Vercel Preview links don't work**;
  test on localhost and the live site. Changes can take 5 minutes to a few hours to apply.
- An OAuth client unused for six months is deleted automatically (Google emails 30 days before).

Steps (done by the owner in their own Chrome — Google refuses sign-in in a tool-driven browser):

1. **console.cloud.google.com** → project picker → **New project** → name `HireLens`, location
   "No organization" → Create. If it asks for billing: **skip**. (If the Firebase project of §10 was
   created first, select that one instead — it is the same kind of project.)
2. On the project's **Dashboard** copy the **Project number** (digits) → `VITE_GOOGLE_APP_ID`.
3. **APIs & Services → Library** → enable **Google Picker API** and **Google Drive API**.
4. **Google Auth Platform** (left menu; "Get started" the first time):
   - **Branding:** app name `HireLens`, user support email `cppraja5722@gmail.com`, homepage
     `https://hire-lens-wheat.vercel.app`, privacy `…/privacy`, terms `…/terms`, authorized domain
     `hire-lens-wheat.vercel.app`, developer contact `cppraja5722@gmail.com`. No logo (a logo asks for
     brand verification).
   - **Audience:** External → **Publish app** → confirm.
   - **Data Access → Add or remove scopes:** only `https://www.googleapis.com/auth/drive.file` → Save.
5. **Clients → Create client** → type **Web application**, name `HireLens web` → Authorized JavaScript
   origins: `http://localhost`, `http://localhost:5173`, `https://hire-lens-wheat.vercel.app`
   (no redirect URIs) → Create → copy the **Client ID** → `VITE_GOOGLE_CLIENT_ID`. The client secret is
   not used by a web page — ignore it.
6. **APIs & Services → Credentials → Create credentials → API key** → **Edit**: name `HireLens Picker` →
   Application restrictions **Websites**: `http://localhost:5173/*`, `https://hire-lens-wheat.vercel.app/*`,
   `https://docs.google.com/*` (the picker window lives there; without it: "API developer key is
   invalid") → API restrictions **Restrict key** → only **Google Picker API** → Save → copy →
   `VITE_GOOGLE_PICKER_API_KEY`. Keep it separate from the Firebase key (§10).

All three values are public (they ship in the browser) and go in `client/.env` (and Vercel, Production +
Preview, at B21).

## 10. Firebase Cloud Messaging — push (planned B23) → `VITE_FIREBASE_*`, `FCM_*`

Facts checked 2026-10-16: FCM is no-cost on every plan; the **Spark** plan needs no payment details. Our
own server sends through the FCM HTTP v1 API with a service account — no Cloud Functions (those need the
paid plan). A personal Gmail project has no organization, so creating a service-account key is allowed.
Firebase web config values are non-secret identifiers; the **service-account file is a secret**.

1. **console.firebase.google.com** → **Create a project** → choose **"Add Firebase to Google Cloud project"**
   and pick `HireLens` (§9) — or create it here first and use it in §9. Turn **off** Google Analytics and
   Gemini in Firebase. Stay on **Spark** (never upgrade).
2. **Project overview → Add app → Web (</>)** → nickname `HireLens web`, **no** Firebase Hosting →
   Register → from the `firebaseConfig` shown copy `apiKey` → `VITE_FIREBASE_API_KEY`, `projectId` →
   `VITE_FIREBASE_PROJECT_ID`, `messagingSenderId` → `VITE_FIREBASE_MESSAGING_SENDER_ID`, `appId` →
   `VITE_FIREBASE_APP_ID`.
3. **Project settings (gear) → Cloud Messaging → Web configuration → Web Push certificates → Generate
   key pair** → copy the public key → `VITE_FIREBASE_VAPID_KEY`. (Check that "Firebase Cloud Messaging
   API (V1)" shows **Enabled** on the same tab.)
4. **Project settings → Service accounts → Generate new private key** → a `.json` downloads. **Never paste
   it in chat or commit it.** From it: `project_id` → `FCM_PROJECT_ID`, `client_email` →
   `FCM_CLIENT_EMAIL`, `private_key` base64-encoded → `FCM_PRIVATE_KEY_B64` (server/.env; Vercel
   Production + Preview, Sensitive, at B23). Then delete the downloaded file.

**Setup done and tested 2026-10-16** (owner's Chrome Beta, a throw-away test page on `localhost:5173` outside
the repo): Google project `hirelens-502405` (number `171238167677`); OAuth client "Web client 1" with the three
origins; `drive.file` only; app **published**; key "HireLens Picker" restricted (websites + Picker API). Results:
sign-in → picker → a 627 KB PDF downloaded (`%PDF-`) ✅; a file created in Drive ✅ — no "unverified app"
screen. Firebase added to the same project on **Spark**; web app "HireLens web"; service account
`firebase-adminsdk-fbsvc@…` → our own Node script got a token and FCM HTTP v1 delivered a real notification
with the new `fid` target ✅ — **no billing needed**. All values are in `client/.env` / `server/.env`.

**Lessons for B21 / B23:**
- Windows can hide every Chrome notification (*Settings → System → Notifications*, per browser — "Google
  Chrome Beta" is its own app). A test that "shows nothing" may be Windows, not us — test a local
  `showNotification` first. The Account page's push switch should say so.
- **Replacing the Web Push key pair cuts off every registered device** (FCM answers 404 "Device unregistered"
  for the old FID; the browser keeps its old registration until `unregister()` + push unsubscribe). B23 must
  re-register a device when its saved key differs, and drop rows that get 404.
- The picker shows no thumbnails in a plain page (cosmetic).

## 11. Google Sheet for the contact form (Phase 9) -> `CONTACT_SHEET_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_SERVICE_ACCOUNT_KEY`

Free. Every message from `/contact` is saved in the database first and then added as one row to a private Google Sheet. The server signs in with a **service account** that can edit only that one sheet.

1. Make a new Google Sheet. Rename the first tab to **Messages** (exact). In row 1 type these headers in A to F: `Received (IST)`, `Name`, `Email`, `Topic`, `Message`, `Id`.
2. In the Google Cloud project "HireLens": **APIs & Services -> Library -> Google Sheets API -> Enable**.
3. **IAM & Admin -> Service accounts -> Create service account** (name `hirelens-contact`, no roles). Open it -> **Keys -> Add key -> Create new key -> JSON**. (If Google says key creation is blocked by an organisation policy, stop and tell the session.)
4. From the downloaded JSON: `client_email` -> `GOOGLE_SERVICE_ACCOUNT_EMAIL`; `private_key` -> `GOOGLE_SERVICE_ACCOUNT_KEY` (keep the `
` line breaks as typed, inside double quotes).
5. Share the sheet with that `client_email` as **Editor** (the sheet's Share button). Nobody else needs access except you.
6. The sheet's id is the long part of its address between `/d/` and `/edit` -> `CONTACT_SHEET_ID`.
7. Put the three values in `server/.env` (and in Vercel for Production). **Delete the downloaded JSON afterwards**; never commit it.

Rows land through `valueInputOption=RAW` and every cell that starts with `=`, `+`, `-`, `@`, `|` or `%` gets a leading apostrophe, so a message can never run as a formula. A message that could not be added stays in the database and the daily sweep tries again; 30 days after it reached the sheet the database copy is removed. Limits: 5 sends per hour per address, 3 per day per email, 200 per day in all; Turnstile on every send.

## Variable reference

| File | Variable | Source | Secret? |
|---|---|---|---|
| server | `PORT`, `NODE_ENV`, `CLIENT_URL` | preset | no |
| server | `JWT_SECRET` | generated (`bun -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`) | **yes** |
| server | `JWT_EXPIRES_IN` | preset `1d` — the lifetime of a session (the token and its cookie). A number + `s` / `m` / `h` / `d` | no |
| server | `DATABASE_URL`, `DIRECT_URL` | Neon §1 | **yes** |
| server | `S3_ENDPOINT`, `S3_REGION` | B2 §2 step 4 | no |
| server | `S3_BUCKET` | B2 §2 step 3 | no |
| server | `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | B2 §2 step 5 | **yes** |
| server | `STORAGE_PREFIX` | `dev` locally, `prod` on Vercel; the server tests force `test` (`test/helpers/env.ts`). Since B6 the five `S3_*` variables are **required** — the server won't start without them | no |
| server | `RESEND_API_KEY` | Resend §3 | **yes** |
| server | `EMAIL_FROM`, `EMAIL_MODE`, `EMAIL_PROVIDER` | B7: `EMAIL_MODE=send` really delivers (to any address — demo accounts included), `log` only records in `EmailLog` and prints codes in the server terminal; tests always use `log`. `EMAIL_PROVIDER=gmail` needs `SMTP_USER` + `SMTP_PASS`, `resend` needs `RESEND_API_KEY` — the server refuses to start in send mode without them | no |
| server | `SMTP_BACKUPS` | B15: more Gmail senders, `address:app-password` separated by commas (each account needs 2-Step Verification and its own app password, as §3b). Tried after `SMTP_USER` when a send fails or its share of the day is used | yes |
| server | `EMAIL_ASSETS_URL` | B15: an `https://` folder that publicly serves the 15 files of `server/src/lib/email/heroes/`. Empty (today) = the pictures travel inside each email and Gmail lists them as attachments. Set on Vercel Production since B19: `https://hire-lens-wheat.vercel.app/email` | no |
| server | `SUPPORT_EMAIL` | B15: the address in every email's footer (default `support@hirelens.app`) | no |
| server | (links in emails) | B15: `CLIENT_URL` if set, else Vercel's own `VERCEL_PROJECT_PRODUCTION_URL` (the live site, never a one-off deployment address), else localhost. Nothing to add by hand | — |
| server | `GEMINI_API_KEY` | Gemini §4 | **yes** |
| server | `GEMINI_API_KEYS` | Gemini §4: a pool of keys, comma-separated, tried left to right (the next one when a key is out of quota or refused; least trusted last). Read from B13 | **yes** |
| server | `KEYS_SECRET` | B15b: encrypts the AI keys the super-admin adds on `/super/ai` (stored in the database, next to the pools above). 32+ characters — `bun -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Empty = keys can only be set in the environment. **Never change it once keys are stored** (they become unreadable and must be added again); production gets its own value | **yes** |
| server | `GEMINI_MODEL` | preset `gemini-3.5-flash-lite` | no |
| server | `GROQ_API_KEYS` | Gemini §4 step 6: the backup provider's pool, comma-separated. Empty = no backup | **yes** |
| server | `GROQ_MODEL` | preset `openai/gpt-oss-120b` | no |
| server | `GEMINI_EMBED_MODEL` | preset `gemini-embedding-2` — search by meaning (B13b). It uses the Gemini keys above with its own free quota (per Google project, not per key). After changing it run `bun run ai:embed` | no |
| server | `TURNSTILE_SECRET_KEY` | Turnstile §5. Checked since B7 on the three signups and "send code"; empty = every check fails. The always-pass test secret is `1x0000000000000000000000000000000AA` | **yes** |
| client | `VITE_API_BASE_URL` | preset `/api` | no (public) |
| client | `VITE_TURNSTILE_SITE_KEY` | Turnstile §5 (test key preset) | no (public) |
| client | `VITE_SUPPORT_EMAIL` | the contact shown on /terms and /privacy (placeholder `support@hirelens.app`) | no (public) |
| server | `SENTRY_DSN` | B19: Sentry project → Settings → Client Keys (DSN). Unexpected server errors (500s, failed background tasks and sweep steps, crashes) are reported, scrubbed (`server/src/lib/monitoring.ts`). Empty = not reported | no (an address, not a secret) |
| client | `VITE_SENTRY_DSN` | B19: the same DSN; only a production build reports (`client/src/lib/monitoring.ts`). Its host is added to the CSP `connect-src` at build time | no (public) |
| server | `SUPERADMIN_PASSPHRASE_HASH` | from B5: the hidden gate's bcrypt hash, base64-encoded — printed by `bun run gate:hash` (§7). Empty = the gate never opens | **yes** |
| server | `CONTACT_SHEET_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_SERVICE_ACCOUNT_KEY` | Phase 9, section 11: the contact form copies each message to this Google Sheet. All three empty = messages wait in the database (nothing is lost) | no |
| server | `CRON_SECRET` | B7: protects `/api/internal/sweep` (the daily sweep: expiry of signups and requests; since B8 read notifications older than 90 days; since 2026-10-11 also idle rate-limit rows, codes and tickets, expired uploads and email-log rows older than 30 days — architecture.md §9.1d; **nothing calls it until B19 adds the daily cron**, and the function's time limit must be above the sweep's 4-minute budget). 64 random hex characters; empty = the route answers 404 to everyone. Vercel Cron sends it as `Authorization: Bearer …` | **yes** |
| server | `SUPERADMIN_EMAIL`, `SUPERADMIN_NAME` | from B3: the seeded super-admin (your own inbox — receives "new company waiting" emails). Dev falls back to `rhea@hirelens.app` / Rhea Menon; the production seed refuses to run without them (§8) | no (but personal — keep out of git) |
| server | `DEMO_PASSWORD` | from B3: the one password of every demo account in dev/tests (§8). You choose it; never set it in Vercel | **yes** |
| client | `VITE_GOOGLE_CLIENT_ID`, `VITE_GOOGLE_PICKER_API_KEY`, `VITE_GOOGLE_APP_ID` | §9 (planned B21 — Google Drive pick / save). Empty = the Drive buttons are hidden | no (public) |
| client | `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_VAPID_KEY` | §10 (planned B23 — push). Empty = no "Turn on notifications" | no (public) |
| server | `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL` | §10 step 4 (planned B23) | no |
| server | `FCM_PRIVATE_KEY_B64` | §10 step 4: the service account's `private_key`, base64-encoded. Empty = no push is sent | **yes** |

**Paste rules:** one `NAME=value` per line, no spaces around `=`, no quotes needed. Replace the whole `PASTE_…` placeholder.
