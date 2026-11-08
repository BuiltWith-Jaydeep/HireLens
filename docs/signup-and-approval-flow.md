# HireLens — Signup, Companies & Approval Flow (multi-company)

> **The reference for how people and companies get onto HireLens.** Read this before touching
> auth, signup, companies, recruiters, admins, the super-admin or RBAC. It records every rule
> and every decision the owner made (§20), so a new chat never has to guess.
> Companion to [prd.md](prd.md), [architecture.md](architecture.md), [rules.md](rules.md),
> [pages-and-dataflow.md](pages-and-dataflow.md), [phases.md](phases.md).
> **Status:** built in the frontend + mock API (every rule is enforced by the mock adapters exactly
> as the backend must enforce it; tests in §22). **The tables behind it exist since B3** (§15 — as
> built in [architecture.md §6.1](architecture.md)). **On the server since B5 (2026-10-03):** login, logout, the session, RBAC + company
> scope, an invited recruiter's setup and the hidden gate (§8, §5, §11, §16). The three signups and email verification followed in B7 (2026-10-03, with real email, Turnstile and per-inbox limits). **Approvals, the company profile and its change requests, the super-admin screens, templates, the audit log and notifications are on the server since B8 (2026-10-03)** (§9–§11, §16–§18). **Since B17 (2026-10-08):** forgot password by email code, change password, and the super-admin's pages for the matching lists and the timers (§8.4, §13, §14). **S2 and admin transfer are not planned** (owner, 2026-10-08 — §20).
> **Last updated:** 2026-10-08 (B17: passwords, lists and timers; S2 and admin transfer dropped) · 2026-10-03 (B8: approvals, company profile and changes, super-admin screens, templates, audit log and notifications on the server — §9, §10, §16–§18, §21–§23) · 2026-10-03 (B7: signups, verify-email and real email on the server; Dev inbox deleted; inbox limits + Turnstile) · 2026-10-03 (B5: login, sessions, setup and the gate on the server; demo logins removed) · 2026-10-02 (§15 as built, §21/§22 paths after the move to `shared/`) · 2026-09-30

---

## 0. The whole thing in 12 lines

1. HireLens is a **multi-company** hiring platform for companies of **any field** (a clothing
   startup, a cafe chain, a clinic, an IT firm…). Candidates are global; everything else belongs
   to exactly one company.
2. **Four roles:** candidate · recruiter · company admin (the CEO/owner) · **super-admin** (the
   HireLens platform owner).
3. **One admin per company, one company per website.**
4. A **company is created only by its admin** signing up at `/signup/company`. A **HireLens
   super-admin approves** it before anyone at that company can log in.
5. A **recruiter** either signs up at `/signup/recruiter` — matched to an **active or pending** company by
   **website → name → LinkedIn** (no match = refused, nothing created) — and is **approved by that
   company's admin**, or is **created by the admin** with a temporary password (both paths exist).
   A company still **pending** HireLens review can be joined too; that request waits until the
   company is approved (decision B10).
6. **Every account proves its email with a 6-digit code before it can log in** (S1).
7. Nothing a recruiter types can change a company: the company's **admin owns the profile**, and
   **name / website / LinkedIn changes need the super-admin** (S12).
8. The reviewer sees **flags** — "same name and mobile as an existing colleague", "Gmail address",
   "found by name only, website differs", "shared host"… (S14). Flags inform; humans decide.
9. Every approval, rejection and account/company change is written to an **audit log** (S16).
10. Unverified signups expire after **24 h**; unreviewed requests after **5 days**; a rejected
    person/website may retry after **24 h** — all values live in the `PlatformSetting` table.
11. The super-admin never uses the normal login: a **hidden gesture** (draw a circle around the
    lens logo on `/login`) reveals a passphrase field. The passphrase is never stored — only its hash.
12. **Tenancy is enforced in the API, never in the UI:** an admin's every read/write is limited to
    their company; the super-admin governs companies but never reads their candidates.

---

## 1. Roles — who creates whom

| Role | Belongs to | How the account comes to exist | Who approves | Home |
|---|---|---|---|---|
| **Candidate** | no company | Self-signup `/signup/candidate` | nobody (email code only) | `/app` |
| **Company admin** (CEO / owner / founder) | exactly 1 company | Self-signup `/signup/company` — this **creates the company** | **HireLens super-admin** | `/admin` |
| **Recruiter** | exactly 1 company | (a) self-signup `/signup/recruiter` → matched company · (b) created by the company admin (temporary password) | (a) **that company's admin** · (b) the admin created it | `/recruiter` |
| **Super-admin** | the platform | **Seeded** in the database. Never self-registers. | — | `/super` |

- There is **no role dropdown anywhere**. The role comes from *which* signup page was used and is
  set by the API; the company comes from matching (recruiter) or is created (admin).
- **One email = one account**, whatever the role. A candidate's email can't become a recruiter's.
- The company admin **oversees**; they don't post jobs or move candidates (owner's choice). A CEO
  who wants to recruit creates a recruiter account for themselves with a different email.

---

## 2. Companies (tenancy)

### 2.1 Company lifecycle

```
            /signup/company          email code          super-admin
  (nothing) ───────────────▶ pending ───────────▶ pending ──────────▶ active ◀──────┐
                          (request: unverified)  (request: pending)     │ approve   │ enable
                                    │                    │              ▼           │
                     24 h, no code  │     5 days, nobody │          disabled ───────┘
                                    ▼                    ▼          (super-admin, reason required)
                                 rejected ◀──── reject (reason) ─────
                     (website + email free again after the 24 h cooldown)
```

### 2.2 One admin per website

The **website's domain key** (§4.2) is unique among `pending`, `active` and `disabled` companies. A
second company signup for the same domain is refused:

> "*Acme (acme.com) is already on HireLens — each company has exactly one admin. If you work
> there, ask its admin to add you, or sign up as a recruiter instead.*"

A **rejected** company frees its website after the cooldown.

### 2.3 Who sees what (RBAC — enforced by the API)

| Data | Candidate | Recruiter | Company admin | Super-admin |
|---|---|---|---|---|
| Public job board | ✅ active companies' published jobs | ✅ | ✅ | ✅ |
| Own applications | ✅ own only, no scores/notes | — | — | — |
| A job's board / applicants | — | **own jobs only** | **own company's jobs** (read-only board) | ❌ never |
| Evaluations, AI match score, exam results | ❌ | own jobs | own company | ❌ |
| Recruiters list, access requests | — | — | **own company** | ❌ (companies only) |
| User management | — | — | own team + candidates who applied to own jobs (read-only) | — |
| Company profile | — | read (name on jobs) | **edit** (key fields via request) | review changes |
| Audit log | — | — | **own company rows** | **all rows** |
| Pipeline templates | — | global + own company's; saves company ones (edits / deletes **the ones they created**) | global + own company's; edits / deletes **any of the company's** (at most 20 per company) | **global only** — never a company's |
| Notifications | ✅ own only | ✅ own only | ✅ own only | ✅ own only |
| Companies, industries, global templates | — | — | — | ✅ |
| Platform counts | — | — | — | ✅ counts only |

A company that is **disabled**: its jobs leave the board, applying is refused, its admin and
recruiters are logged out (`company-disabled`) and refused at login, its open recruiter requests
expire. Candidates keep their application records.

---

## 3. Flow A — Company admin (CEO) signup `/signup/company`

Same 3-card design as the other wizards (dark gradient, dot stepper, sliding glass cards).

| Card | Fields | Rules |
|---|---|---|
| **1 · You** | Full name · Work email · Mobile · Password · Designation | Name: letters of any language + `' ’ - .` (D'Souza ✓). Mobile: Indian 10-digit (6–9 first). Password: 8+, a number, a symbol (live checklist). Designation ∈ Founder / Co-founder / CEO / Owner / Managing Director / Director |
| **2 · Company** | Logo (optional) · Company name · Industry · Company size · Head-office city · Year founded (optional) | Logo PNG/JPG/WebP ≤ 1 MB — since B6 uploaded to B2 and checked by the server when picked (a real image, ≤ 4000 px; stored as a WebP ≤ 512 px); the signup claims it (B7). Industry from the **Industry table** + "Other (type it)". Size ∈ `1-10 · 11-50 · 51-200 · 201-500 · 501-1000 · 1000+` (non-overlapping). Founded 1800…this year |
| **3 · Web presence** | Website (required) · LinkedIn (required) · About (required) · Terms | Website: any form (`acme.com` is fine). LinkedIn: company page **or** personal profile (both accepted for now). About: 50–1,000 characters. Terms + Privacy links open `/terms`, `/privacy` |

**Server steps** (`registerCompany` → `POST /api/auth/company-signup`):

1. Sweep expiries (§13). Validate everything again (never trust the form).
2. **Website free?** Domain key held by a pending/active/disabled company → 409 (one admin per
   website). Held by a rejected company inside the cooldown → 429 "can be registered again after…".
3. **Email free?** (§8.3 `claimEmail`) — one email, one account.
4. Create **User** (role `admin`, status `pending`, `emailVerifiedAt = null`), **Company** (status
   `pending`), **AccessRequest** (`company-registration`, status `unverified`, expires in 24 h,
   **flags computed now**), a **VerificationCode**, an **audit** row; email the code.
5. → `/verify-email`. After the code: request → `pending` (expires in 5 days); **every super-admin**
   gets an in-app notification + email; the applicant gets "we received it".
6. Super-admin **approves** → company `active`, admin `active`, email "approved", audit.
   **Rejects** (reason 5–300 chars, required) → company + user `rejected`, email with the reason,
   audit. They may apply again after 24 h.

**Flags on a company registration** (for the super-admin): same normalised name as another company
(`similar-company-name`), LinkedIn page already used by another company, shared website host, free
email provider, email domain ≠ website domain, personal LinkedIn profile.

---

## 4. Flow B — Recruiter self-signup `/signup/recruiter`

| Card | Fields |
|---|---|
| **1 · Recruiter credentials** | Full name · Work email · Mobile · Password |
| **2 · Company & role** | Company name · Company size · Your designation (HR / Recruiter / Hiring Manager / Founder / Talent Acquisition) · Industry (+ Other) · Company location |
| **3 · Web presence** | Company website (**required**) · LinkedIn (**required**; company page best, own profile accepted) · About (optional) · Terms |

What the recruiter types about the company is used **only to find it** and is shown to the admin.
It **never changes the company** — the admin's profile is the truth (decision B11).

### 4.1 Matching — the order (decision: website wins)

**Active and pending** companies are searched (decision B10 — colleagues of a brand-new company can
sign up while it's still under review; their requests wait for it). Disabled and rejected
companies can't be joined.

| Step | Compare | Match → | Notes |
|---|---|---|---|
| 1 | **Website domain key** | `matchedBy = website` | Wins even if the name typed is another company's (flagged `name-differs`) |
| 2 | **Normalised company name** | `matchedBy = name` (only if **exactly one** company has it) | Always flagged `matched-by-name` + `website-differs` — the classic impersonation shape |
| 3 | **LinkedIn company page** | `matchedBy = linkedin` | A personal `/in/` profile never matches a company |
| — | 2+ companies share the name and nothing else matches | **refused** `company-ambiguous` | "Check the website address — it must be your company's own website." |
| — | Nothing matches | **refused** `company-not-found`, **nothing is created** | "Your company's admin (its CEO or owner) has to register the company first…" + link to `/signup/company` |

### 4.2 Normalisation rules (`shared/company/normalize.ts`, data from lookup tables)

**Website → domain key** (decision B3, clarified): *same domain = same company*.

| Typed | Key |
|---|---|
| `https://www.acme.com/careers`, `acme.com`, `http://acme.com/`, `careers.acme.com`, `HTTPS://WWW.ACME.COM` | `acme.com` (all the same company) |
| `acme.co.in`, `careers.acme.co.in` | `acme.co.in` (different company from `acme.com`) |
| `acme.io` | `acme.io` (different again) |
| `https://sites.google.com/view/acme/home` | `sites.google.com/view/acme` — **shared host**, flagged |
| `acme.wixsite.com/shop` | `acme.wixsite.com/shop` — shared host, flagged |

Two-part suffixes (`co.in`, `org.in`, `co.uk`…) come from the `SecondLevelSuffix` lookup; shared hosts
(`sites.google.com`, `wixsite.com`, `github.io`, `linktr.ee`, `myshopify.com`, `linkedin.com`…) from the
`SharedHost` lookup (decision B7: flag them, don't block).

**Company name → key** (decision B4: all spellings equal): lower-case, accents removed, `&` = `and`,
punctuation removed, **stop-words dropped** (`pvt, private, ltd, limited, llp, inc, corp, co,
company, the, technologies, tech, solutions, services, india, group, enterprises, industries…` —
the `CompanyNameStopword` lookup). So `Acme Pvt Ltd` = `ACME Private Limited` = `Acme` =
`Acme Technologies`, but `Acme Foods` ≠ `Acme`. Subsidiaries/brands stay separate companies (B8).

**LinkedIn → key:** `linkedin.com/company/<slug>` (also `/school/`, `/showcase/`) → `company/<slug>`;
`linkedin.com/in/<slug>` → `in/<slug>` (a person). Anything else is not a LinkedIn link.

**People (S14):** name → lower-case letters only, single spaces; phone → last 10 digits.

### 4.3 Flags on a recruiter request (evidence for the company admin)

| Code | Severity | When |
|---|---|---|
| `matched-by-name` | ⚠ | Found by name only |
| `matched-by-linkedin` | ⚠ | Found by LinkedIn page only |
| `website-differs` | ⚠ | Not matched by website and the typed website isn't the company's |
| `shared-host` | ⚠ | Typed website is on a shared host |
| `duplicate-name` / `duplicate-phone` / `duplicate-linkedin` | ⚠ | **S14** — same person-name / mobile / LinkedIn profile as someone already at the company (or already requesting) |
| `name-differs` | ℹ | Matched by website but typed another name |
| `linkedin-differs` | ℹ | Typed company page isn't the company's page |
| `free-email` | ℹ | Gmail/Yahoo/Outlook… (the `FreeEmailDomain` lookup). A flag only — **S2 is not planned** (owner, 2026-10-08) |
| `email-domain-differs` | ℹ | Email domain ≠ company domain |
| `personal-linkedin` | ℹ | LinkedIn link is a personal profile |

### 4.4 Server steps (`requestRecruiterAccess` → `POST /api/auth/recruiter-requests`)

1. Sweep expiries; validate; `claimEmail`; password rule.
2. Match (§4.1). Refuse on none/ambiguous (nothing saved).
3. Create **User** (role `recruiter`, status `pending`, `companyId` = matched), **AccessRequest**
   (`recruiter-join`, `unverified`, 24 h, `matchedBy`, `submitted` = what they typed, **flags**),
   code, audit; email the code.
4. After the code: request `pending` (5 days); **only that company's admin** gets an in-app
   notification (→ Recruiters › Access requests) + email. If the company is still **pending**
   review, nobody is notified yet: when the super-admin approves the company, its new admin gets
   "N recruiters are waiting…". If the company is rejected or its registration expires, the waiting
   join requests are closed and the applicants emailed.
5. Admin **approves** (confirm dialog repeats the warnings) → user `active`, welcome notification,
   email, audit. **Rejects** (reason required) → user `rejected`, email with reason, audit.
   Another company's admin gets **404** for the same request id.

---

## 5. Flow C — Recruiter created by the admin (kept alongside, decision A5)

Admin → Recruiters → **Create recruiter** (name, email, designation, mobile — **no company field**:
it is always the admin's own). → status `invited`, a temporary password shown **once**, an email
("ask your admin for the temporary password"; the password is never emailed), audit.

**First login** (decision: yes, they verify too — **on the server since B5**; the code arrives by real email since B7): temporary password → the API refuses with
`setup-account` + a 30-minute setup ticket and emails a code → `/setup-account`: code + **own
password** (not the temporary one) → `active`, `emailVerifiedAt` set, audit, signed in.
**Reset password** puts them back to `invited` (setup again). Matching doesn't apply to this path.

**As built (B9, `server/src/services/team.ts`).** The temporary password is made on the server, stored
only as a bcrypt hash, **shown once to the admin** (Create and Reset) and written to no log, email or
audit row. It **works for 7 days** (`TEMP_PASSWORD_DAYS`, counted from `User.tempPasswordIssuedAt`);
after that the login says "Your temporary password has expired." and the admin resets it. An email
held by a **rejected or never-verified signup** doesn't block the admin: that signup is closed and
the account is created; someone already waiting to join the same company must be approved instead
(`409`). An admin creates at most **20 accounts an hour**. A reset signs the recruiter out everywhere,
kills setup tickets and codes from the old password and emails them ("ask your admin for the
temporary password"); a reset on a **disabled** account leaves it disabled, and enabling it gives
`invited`. A changed email retires the codes sent to the old address (owner decisions 2026-10-03).

---

## 6. Flow D — Candidate signup `/signup/candidate` (unchanged wizard)

Wizard as before (name fix: `D'Souza` now accepted). The resume is **PDF only** (B6 — the picker used to offer .doc/.docx), uploaded to B2 and checked by the server when picked, with the same "upload anyway?" warnings as the profile; the signup claims it (B7). Submit → account (`active`,
`emailVerifiedAt = null`) + profile + scored resume → **code** → `/verify-email` → **signed in**.
Login before the code → routed to `/verify-email`. Unverified for 24 h → removed, email freed.

---

## 7. Email verification (S1) — built

| Rule | Value (PlatformSetting) |
|---|---|
| Code | 6 digits, one active code per user+purpose (a new one replaces the old) |
| Valid for | `otpTtlMinutes` = **10** |
| Wrong tries | `otpMaxAttempts` = **5** ("That code isn't right… 4 tries left") |
| Resend | after `otpResendSeconds` = **60** (button counts down) |
| Purposes | `verify-email` (signups, re-verification after an email change) · `account-setup` (invited first login) · `password-reset` (forgot password, B17) |
| Probing | `POST /verify-email/send` answers the same whether or not the email exists; since 2026-10-11 `POST /verify-email` gives **one** answer for every failure (unknown email, nothing to verify, no live code, wrong or expired code, wrong password) |
| Password | **The code alone signs nobody in** (audit GA-001, owner decision D1). `POST /verify-email` takes `{ email, code, password }`: the code proves the inbox, the password chosen at signup proves the person who typed it. A stranger who signs up with your email cannot be finished by your code (you don't have their password), and they cannot finish it themselves (they don't have your code). Straight after signup the page still holds the password in the tab's memory and does not ask again; from the email link or after a reload it shows a "Your password" field. A signup nobody finishes is deleted after 24 h with its resume or logo file |
| Backend | store only a **hash** of the code (built in B5: `server/src/lib/codes.ts`, used by invited setup; `verify-email` routes since B7); limits in Postgres: 100 code requests per IP an hour (20 until B18), 5 codes an hour and 10 a day per **inbox** (across every signup restart, login and resend); Turnstile on send |
| Delivery | real email since B7 (Gmail SMTP), sent after the response; the Dev inbox is deleted. With `EMAIL_MODE=log` nothing is sent and the code is printed in the server terminal. In send mode the stored email shows `••••••` instead of the code |

The page (`/verify-email`) auto-submits when 6 digits are typed or pasted; "Wrong email?" lets the
person retype it; the result is either **signed in** (candidates, re-verification) or an
**"email verified — your request is with X"** panel (company → HireLens, recruiter → company admin).

**Live approval (BUG-007, 2026-10-18).** The `awaiting-approval` answer carries a one-time `ticket`; the
page keeps it in `sessionStorage` (never the password) and asks `POST /api/auth/request-status` every
20 s while the tab is visible, again when the tab regains focus, and stops at 60 minutes or at a decision.
**Approved** shows "You're approved" for 3 s, then goes to `/login` with the email filled. **Rejected**
stays on screen until the person leaves it. The server hands a decided answer back only once, so the page
also keeps its own copy of the decision in `sessionStorage` — a reload during the hand-off or before a
rejected person acts on it still shows the outcome. Both are forgotten when the person leaves the screen.

**Signup data that is never dropped (2026-10-18).** The three signup wizards keep their typed values in
`sessionStorage` (the password is never stored) so a refresh brings them back; the snapshot is dropped
after it is an hour old and when the signup succeeds. `User.firstName` and `User.surname` keep a
candidate's name as typed (older rows have them empty; `name` is unchanged and still shown everywhere).
Field rules for names, places, titles and the 10-digit Indian mobile live in `shared/validation/fieldRules.ts`
and are used by the forms and the server alike.

---

## 8. Login rules (`signInWithPassword`)

### 8.1 Order of checks

> **B18 (2026-10-09):** every try is **counted before** the password is looked at (and given back when it was right). After three wrong tries for an email or from a network, every try must carry a Turnstile token (error code `human-check`); a try without a valid one is turned away before the password is checked and does not count as wrong. Remember Me is real: unticked, the session cookie has no lifetime of its own, so a normal browser drops it when it closes (a browser set to "continue where you left off" keeps session cookies, and the token itself stays valid for its 1-day `exp` — so the form's line "You'll be signed out when you close the browser" is stronger than a cookie can promise; kept by the owner's decision of 2026-10-11, audit GE-016). Limits per network: 60 wrong logins / 15 min.

1. Sweep expiries (server: since B7, after the lock check). Find the non-deleted user by email (the demo aliases exist only in the client tests' fake server). **Server:** a locked email or address is refused first — 5 wrong tries per email in 15 min lock it for 15 min, 60 per IP likewise since B18 (`429`, the right password too).
2. **Super-admin → "Invalid credentials"** (same as a wrong password — the hidden gate is its only door).
3. Wrong password → "Invalid credentials" (same message as unknown email).
4. **Only now** (so status never leaks to a bad guess) — the account's state:

| State | Response (`ApiError.code`) | What the UI does |
|---|---|---|
| pending + request unverified | `verify-email` (code sent) | → `/verify-email` |
| pending + request pending | `pending-approval` — "Your company registration for X is waiting for HireLens review." / "Your request to join X is waiting for its admin's approval." | message |
| rejected | `request-rejected` — reason + "You can apply again after <date>" | message |
| disabled | "This account has been disabled…" | message |
| recruiter/admin of a **disabled company** | `company-disabled` | message |
| invited | `setup-account` + ticket (code sent) | → `/setup-account` |
| invited, temporary password older than 7 days (B9) | "Your temporary password has expired." | message — the admin resets it |
| active but `emailVerifiedAt = null` (e.g. email changed) | `verify-email` | → `/verify-email` |
| active + verified | the user (with display `company` name) | → role home |

### 8.2 Sessions end when things change

`RoleRoute` re-checks the account (`GET /api/me/account-status`) on page load and on **every route
change**, and signs out with a plain reason for: `missing`, `deleted`, `disabled`, `invited` (password
reset), `pending`, `rejected`, `company-disabled`. Every other route runs the same checks in
`requireAuth` on each request (one silent `401`), so the change bites on the next call — not after the
cookie expires. A `tokenVersion` bump (logout, setup, **company disable — since B8**, a recruiter's disable /
delete / password reset — **since B9**) refuses every cookie issued before it. **Sign out bumps it** (owner decision
2026-10-03): the cookie is dead on the server at once, and the user is signed out on every device.

### 8.3 One email, one account (`claimEmail`, decision A6)

| Existing account with that email | New signup |
|---|---|
| none | allowed |
| **unverified** signup (pending+unverified, or candidate without `emailVerifiedAt`) | allowed — the old one is closed (its owner never proved the address) |
| rejected, inside the 24 h cooldown | 429 "You can apply again after …" |
| rejected, cooldown over | allowed (old row soft-deleted) |
| pending (verified) | 409 "This email already has a request waiting for approval." |
| a candidate | 409 "This email already has a candidate account on HireLens." |
| anything else | 409 "An account with this email already exists." |

### 8.4 Forgot and change password (B17, 2026-10-08)

**Forgot** (`/forgot-password`): the person types their email and passes the "not a robot" check →
HireLens emails a **6-digit code** (10 minutes, 5 tries, 60 s resend, the same per-inbox limits as every
code) → they type the code and a new password → every session ends → they log in with the new password.

| Who asks | What happens |
|---|---|
| An account that can log in (active, email verified, company not disabled) | a code is emailed |
| Waiting for approval, rejected, disabled, invited (temporary password), email not verified yet | **nothing is sent** — once they may log in they can reset; an invited recruiter asks their admin |
| The super-admin | nothing — it has no password, only the gate's passphrase |
| An email with no account | nothing |

The page and the API answer **the same in every row**. Typing the code: an unknown email, no code, an
expired code and a wrong code are one message; wrong tries are counted per email whether or not it has
an account (5 in 15 minutes → 15 minutes locked). A reset lifts that email's login lock.

**Change** (Account page — `/app/account`, `/recruiter/account`, `/admin/account`): current password +
new password. This device stays signed in; every other device is signed out. Five wrong "current
password" tries lock the form for 15 minutes. No email is sent after a change or a reset (owner).

---

## 9. Company profile & change requests (S12) — `/admin/company`

| Field | Who changes it | How |
|---|---|---|
| Logo, industry, size, HQ city, founded year, about | company admin | **Save profile** — immediate, audited. The logo is uploaded and checked on the page first (B6); Save sends its key (`logoKey`: a key = the new logo, `null` = remove it, left out = keep it) and the server claims it. About is 50–1,000 characters; the founding year 1800–this year or empty |
| **Name, website, LinkedIn** | company admin **asks**, super-admin **decides** | **Request a change** → `company-change` request (one open at a time, 5-day expiry, flags) → super-admin approves (applied at once; jobs/applications show the new name) or rejects (reason, email). The old values stay live meanwhile. A website held by another company is refused up front **and** re-checked at approval. |
| Recruiters' company | nobody | always the recruiter's own company; the job form's Company field is **read-only** and ignored by the API |

---

## 10. Disabling & deleting

**A recruiter (company admin, decision C13 + follow-up):** disable/delete is **blocked** until every
**non-closed** job they own — **published, closing and draft** — is reassigned to another **ACTIVE
recruiter of the same company** (not invited, not pending, not disabled, never another company).
The receiver is notified; closed jobs stay as history; audit rows written. A candidate's account
can't be disabled by a company (reject the application instead). An admin can't be disabled here.
**As built (B9):** one transaction — the status flips, the jobs move, the receiver's notice and the
audit rows are written, `tokenVersion` is bumped (signed out everywhere) and the disabled recruiter
is emailed (owner decision 2026-10-03; a delete emails nobody). No receiver → `409`; a receiver who is
not an active recruiter of the same company → `400`. The block also holds when the company has no
other active recruiter (owner decision): Reset password locks the person out meanwhile. The status
route answers `404` for another company's account and for a candidate who never applied to this
company — the company is checked before the role. Enabling gives `active`, or `invited` when setup
was never finished or the password was reset meanwhile. A deleted recruiter's email is free again.

**A company (super-admin):** reason required (5–300 characters, emailed to the admin); effects in §2.3. Enable brings
it back. Pending/rejected companies can't be disabled (review them instead).
**As built (B8):** disabling bumps `tokenVersion` for every user of the company (signed out on every
device, refused at login), closes its waiting recruiter requests — **those people are emailed "your
request was closed"** (owner decision 2026-10-03; the mock closed them silently) — and writes
`company.disabled`. Enabling emails the admin, leaves them an in-app notice and writes
`company.enabled`. Its jobs leave the public board too (since B10: the board lists published jobs of active companies only).

---

## 11. Super-admin & the hidden gate

- Seeded user `u-super-1` (Rhea Menon). Never on the demo switcher, never through the email form.
- **The gate** (`features/auth/LensGate.tsx`): on `/login`, **trace a full circle around the
  HireLens lens logo** with the pointer (hover, no click; within 3.5 s; inside a ring 24–120 px from
  the logo's centre; one direction). A glowing cyan→amber trail follows the stroke; closing the loop
  makes the lens "focus" and a tiny passphrase field fades in under the logo.
  - Right passphrase → the ring turns gold → `/super`.
  - Wrong passphrase, Escape, clicking away or 20 s idle → the field **dissolves silently** — no
    error, as if nothing happened.
  - After **3 wrong tries** the gate stays shut for **5 minutes**, silently, even for the right
    passphrase (`superadminMaxAttempts`, `superadminLockMinutes`).

### 11.1 Step by step — reaching `/super`

There is no link or button to `/super`; `RoleRoute` bounces anyone who isn't a signed-in
super-admin. The only way in:

1. **One-time setup:** in `server/` run `bun run gate:hash`, type your passphrase, and paste the
   printed line (`SUPERADMIN_PASSPHRASE_HASH=…`) into `server/.env` ([env-setup.md §7](env-setup.md)).
   The passphrase itself is never written in any file — you keep it in your head / password manager.
2. **Start (or restart) both servers:** `cd server && bun run dev`, and `cd client && bun run dev`.
   The server reads `.env` only at start-up, so restart it after any change.
3. Open `http://localhost:5173/#/login`.
4. **Hover — don't click — a full circle around the lens logo** at the top of the card:
   - keep the pointer **24–120 px from the logo's centre** (not hugging the logo, not far away);
   - one smooth loop, one direction (clockwise or anticlockwise), finished within **~3.5 s**;
   - a cyan trail follows the pointer and a ring fills with your progress.
5. The loop closes → the lens pulses ("focus") → a small `• • •` field fades in under the logo.
6. Type the passphrase and press **Enter**.
7. Right → the ring turns gold → you land on **`/super`** (Overview). Seed data to try: **Requests**
   holds two pending companies (Mohan's, Lata's).

**Troubleshooting**

| What you see | Why / what to do |
|---|---|
| No trail, no field | Circle too small, too big, too slow, or reversed half-way — draw a bigger, steady loop in one go |
| Field vanished after typing | Wrong passphrase (silent by design) — draw the circle again |
| Field vanished while thinking | Escape, a click elsewhere, or 20 s idle closes it |
| Right passphrase keeps failing | 3 wrong tries → locked 5 min (silent). The lock is a row in Postgres, so a reload or a server restart doesn't clear it. 10 wrong tries from one address in 15 min also lock that address for 15 min |
| Never works at all | `SUPERADMIN_PASSPHRASE_HASH` missing/empty in `server/.env` (empty = the gate never opens), the server wasn't restarted after editing `.env`, or the API server isn't running |
| Server won't start: "SUPERADMIN_PASSPHRASE_HASH: must be the value printed by `bun run gate:hash`" | The value isn't a bcrypt hash — paste the whole line the script printed (it is base64, because a raw bcrypt hash is full of `$`) |
| Works locally, not on Vercel | From B19: add the same variable in Vercel → Project → Settings → Environment Variables, then redeploy |

The super-admin **cannot** use the email/password form (refused as "Invalid credentials") and is
has no shortcut anywhere (the demo buttons and the role switcher were removed in B5). Sign out as usual from the account menu.
- **Passphrase storage:** never in code, docs or git. **Since B5 the check is on the server:**
  `POST /api/auth/superadmin` compares the passphrase with a **bcrypt** hash (cost 12) held in
  `server/.env` as `SUPERADMIN_PASSPHRASE_HASH` (git-ignored; base64-encoded by `bun run gate:hash`).
  Nothing about it reaches the browser: `VITE_SUPERADMIN_PASSPHRASE_SHA256` and the browser-side
  SHA-256 are deleted. The lock counter is one row in Postgres; one address is also limited to 10
  wrong tries per 15 minutes; a success, every wrong try and every lock are written to the audit log
  (never what was typed). Turnstile on the gate was added in B18 (checked first; a request without a token is refused silently and not counted). Production (Vercel) needs its own value.
- **Powers** (decision: govern, not snoop): review company registrations and key-field changes,
  disable/enable companies, manage industries and global pipeline templates, read the full audit
  log and platform counts. **Never** a company's candidates, resumes, scores, notes or boards.

---

## 12. Impersonation — "someone signs up as me"

The core problem: company name, website and LinkedIn page are **public**. Matching on them proves
nothing about the *person*. What protects each case now, and what is planned:

| # | Threat | Protected now by | Later options (not built — owner's call) |
|---|---|---|---|
| T1 | Stranger uses their own Gmail + your company's public details | Company admin must approve; flags `free-email`, `matched-by-name`, `website-differs`; audit | **S2** email domain must match website — **not planned** (owner, 2026-10-08: test accounts can't get company inboxes, and a person approves every request) |
| T2 | Stranger uses **your** name / mobile / LinkedIn with their own email | **S14** `duplicate-name/phone/linkedin` flags; admin approval | S4 colleague vouching, S13 notify existing recruiters |
| T3 | Stranger signs up with **your** email to squat it | **S1** — they can't enter the code; unverified signups expire in 24 h and can be restarted by the real owner | — |
| T4 | Look-alike domain (`acme-careers.com`) | `website-differs` / `matched-by-name` flags | S2, edit-distance flag |
| T5 | Ex-employee keeps access | Admin disables (reassign first) | S11 periodic re-verification |
| T6 | Approved recruiter switches company / posts as another company | **S12**: company fields locked, job company from the company record | — |
| T7 | Bots flood requests, or use HireLens to flood someone's inbox | **Built in B7:** Turnstile on the three signups and "send code"; 10 signups and 20 code requests per IP an hour (raised to 50 and 100 in B18); 5 codes an hour / 10 a day per inbox however many signups are restarted; a daily budget that keeps Gmail's last 80 emails for codes; expiries + resend cooldown | **Built in B18:** Turnstile on login (after 3 wrong tries), the gate and forgot-password; per-network limits raised; other public writes 300 / 15 min |
| T8 | Fake CEO registers a real company first | **Super-admin review** with flags (`similar-company-name`, shared host, free email…) + manual checks (call the number on the website) | S6 DNS/website proof for new companies |

Seed demo of T1+T2: request `req-4` — "Amit Verma", `amit.verma.hiring@gmail.com`, same mobile as
the real Amit, website `hirelens-careers.com` → matched by name, 5 warnings. `req-3` (Nikhil,
`@hirelens.com`, matched by website) has none.

---

## 13. Timers & settings (`PlatformSetting` table — not constants)

| Key | Value | Meaning |
|---|---|---|
| `otpTtlMinutes` | 10 | code lifetime |
| `otpResendSeconds` | 60 | resend cooldown |
| `otpMaxAttempts` | 5 | wrong tries per code |
| `unverifiedTtlHours` | 24 | unverified signup → closed, email freed |
| `pendingTtlDays` | 5 | unreviewed request → expired, applicant emailed (decision C5: "5 days or so, you decide") |
| `rejectCooldownHours` | 24 | same email / website may retry after (decision C4: 1 day) |
| `superadminMaxAttempts` | 3 | hidden gate wrong tries |
| `superadminLockMinutes` | 5 | hidden gate quiet period |

**Changing them (B17):** the super-admin edits these eight on `/super/settings` (`GET | PATCH /api/super/settings`), each inside its own limits (`TIMER_LIMITS` in `shared/validation/platform.ts`; nothing may be 0), with an audit row showing old → new. The AI limits are separate, on `/super/ai`.

**Expiry sweep** (`sweepExpired`): runs on every relevant read (login, signup, request lists) and, in
the backend, also as a daily Vercel cron — so a late cron never lets an expired request through.

---

## 14. Lookup tables (seeded, extendable without a code change)

| Table | Used for | Managed by |
|---|---|---|
| `Industry` (20 rows: IT & Software, Retail & Fashion, Food & Beverage, Hospitality & Travel, Healthcare & Clinics, Education & Training, Manufacturing, Construction & Real Estate, Logistics & Delivery, Banking & Finance, E-commerce, Media & Entertainment, Marketing & Advertising, Agriculture & Food Production, Beauty & Wellness, Automotive, Textiles & Handicrafts, Legal/Accounting/Consulting, NGO & Social Impact, Government & Public Sector) + "Other (type it)" | signup + company profile dropdowns | super-admin `/super/industries` (add, rename, hide) |
| `SharedHost` | website key + `shared-host` flag | seed + super-admin `/super/lookups` (B17) |
| `SecondLevelSuffix` | `co.in` etc. | seed |
| `CompanyNameStopword` | name matching | seed + super-admin `/super/lookups` (B17) |
| `FreeEmailDomain` | `free-email` flag | seed + super-admin `/super/lookups` (B17) |
| `PipelineTemplate` | job-form templates: 8 **global** (Standard ★default, Quick exam, Technical, Full corporate, Two exams, **Walk-in / Store staff**, **Skilled trade**, **Creative / portfolio**) + each company's own | super-admin (global) · company admin + recruiters (company; creator or admin edits) |
| Enums | `CompanySize`, `AdminDesignation`, `RecruiterDesignation`, statuses | schema |

**Editing a list (B17).** Every company stores keys worked out from the shared hosts and the name words (`domainKey`, `sharedHost`, `nameKey`). So an edit of one of those two lists **recomputes the keys of every company in the same transaction**, and is **refused when two companies would then look like the same one** — the same website key, or the same name key where they had different ones before. The refusal names both and changes nothing. Example: adding the word `foods` while both "Acme" and "Acme Foods" are on HireLens is refused. The free-email list only feeds a flag and re-keys nothing.

---

## 15. Data model (the mock `db` has the same tables · **built in Postgres in B3**)

> **As built:** `server/prisma/schema.prisma`, explained in [architecture.md §6.1](architecture.md). The
> sketch below is still right in substance; the real tables differ only where the database needed it:
> `Company.industryId` is null when the industry is "Other" (`industryOther` holds the text) ·
> `Industry` and `PipelineTemplate` have a lower-cased `nameKey` that carries the unique index ·
> emails are stored lower-case and unique among **non-deleted** users · the website's `domainKey` is
> unique among companies that are **not rejected** · one **open** change request per company and one
> **active** code per user + purpose are unique indexes · `AuditLog.action` and `EmailLog.kind` are
> plain text, every other fixed set is a Postgres enum · `EmailLog` also has `sentAt` · `SetupTicket`
> has `createdAt` · `PlatformSetting.value` is JSON (numbers stay numbers).
> The database also enforces this spec's own rules: a rejection needs a reviewer, a date and a reason;
> an `unverified` request has no `verifiedAt`; `matchedBy` exists only on a recruiter's join request;
> `changes` only (and always) on a change request; expiry is after creation; a disabled company has
> `disabledAt`, an active one `approvedAt`; the gate counter is a single row.

```
User            + companyId?  (null for candidates & super-admin)
                + role: candidate | recruiter | admin | superadmin
                + status: active | invited | pending | rejected | disabled
                + emailVerifiedAt?  + linkedIn?  + designation?  (+ tokenVersion, passwordHash — backend)
Company         { id, name, nameKey, website, domainKey (unique among pending/active/disabled),
                  sharedHost, linkedInUrl, linkedInKey?, industryId, industryOther?, size, hqCity,
                  foundedYear?, about, logoKey?, status: pending|active|rejected|disabled,
                  adminUserId (unique), rejectionReason?, approvedAt?, disabledAt?, createdAt, updatedAt }
AccessRequest   { id, kind: company-registration|recruiter-join|company-change,
                  status: unverified|pending|approved|rejected|expired, userId, companyId,
                  matchedBy?: website|name|linkedin, submitted (JSON: what they typed),
                  changes (JSON: {field:{from,to}}), flags (JSON: [{code,message,severity}]),
                  verifiedAt?, reviewerId?, reviewedAt?, rejectionReason?, expiresAt, createdAt }
VerificationCode{ id, userId, email, purpose: verify-email|account-setup, codeHash, expiresAt,
                  attempts, sentAt, usedAt? }
SetupTicket     { id(token hash), userId, expiresAt }            ← invited first login
AuditLog        { id, actorId?, actorName, actorRole, companyId?, action, targetType, targetId,
                  summary, createdAt }                           ← append-only, no candidate data
EmailLog        { id, to, kind, subject, text, status, error?, createdAt }   ← every email the platform sends
Industry        { id, name (unique), active, order, createdAt }
PipelineTemplate{ id, name, description, stages[], examStages[], scope: global|company,
                  companyId?, createdById?, isDefault, createdAt }  (name unique within scope)
PlatformSetting { key, value }                                   ← §13
SharedHost / SecondLevelSuffix / CompanyNameStopword / FreeEmailDomain { value }
SuperadminGate  { failures, lockedUntil? }                       ← one row
Job             + companyId  (company display name derived from it)
Notification    kind + "access-requested"
```

---

## 16. API (mock adapter → REST route)

| Adapter (`client/src/lib/api`) | Route | Who |
|---|---|---|
| `registerCandidate` ✅ B7 | `POST /api/auth/signup` | public (Turnstile) |
| `registerCompany` ✅ B7 | `POST /api/auth/company-signup` | public (Turnstile) |
| `requestRecruiterAccess` ✅ B7 | `POST /api/auth/recruiter-requests` | public (Turnstile) |
| `sendVerificationCode` · `verifyEmail` ✅ B7 | `POST /api/auth/verify-email/send` (Turnstile) · `POST /api/auth/verify-email` | public |
| `signInWithPassword` ✅ B5 | `POST /api/auth/login` | public, rate-limited |
| `signOutSession` ✅ B5 | `POST /api/auth/logout` | public (never errors on "not signed in") |
| `getSession` ✅ B5 | `GET /api/auth/me` | signed in |
| `getAccountStatus` ✅ B5 | `GET /api/me/account-status` | the cookie's own user |
| `resendSetupCode` · `completeAccountSetup` ✅ B5 | `POST /api/auth/setup/resend` · `POST /api/auth/setup` | setup ticket |
| `unlockSuperAdmin` ✅ B5 | `POST /api/auth/superadmin` | public, rate-limited |
| `getSignupOptions` ✅ B7 | `GET /api/lookups/signup` | public |
| `getRecruiterRequests` · `approveRecruiterRequest` · `rejectRecruiterRequest` ✅ B8 | `GET /api/admin/recruiter-requests` · `POST …/:id/approve` · `POST …/:id/reject` (reason 5–300) | company admin — own company only |
| `getMyCompany` · `updateCompanyProfile` · `requestCompanyChange` ✅ B8 | `GET/PATCH /api/admin/company` · `POST /api/admin/company/change-requests` | company admin — own company only |
| `getUsers` · `setUserStatus` ✅ B9 | `GET /api/admin/users` · `PATCH /api/admin/users/:id/status` | company admin — own company only |
| `getRecruiters` · `getRecruiter` · `createRecruiter` · `updateRecruiter` · `resetRecruiterPassword` · `deleteRecruiter` ✅ B9 | `GET/POST /api/admin/recruiters` · `GET/PATCH/DELETE /api/admin/recruiters/:id` (`?reassignTo=`) · `POST …/:id/reset-password` | company admin — own company only (20 creates an hour) |
| `getAllJobs` · `getJobOverview` · `finalizeJobClose` ✅ B10 | `GET /api/admin/jobs` · `GET /api/admin/jobs/:id` · `PATCH /api/admin/jobs/:id/close` | company admin — **scoped to their company** |
| `getJobs` · `getJob` · `getRecruiterJobs` · `createJob` · `updateJob` · `requestJobClose` · `cancelJobCloseRequest` ✅ B10 | `GET /api/jobs` (public board, paged) · `GET /api/jobs/:id` · `POST /api/jobs` · `PATCH /api/jobs/:id` · `PATCH/DELETE /api/jobs/:id/close-request` | public read · recruiter writes (the job's owner only) |
| `applyToJob` · `getMyApplications` · `getApplications` · `updateApplicationStage` · `declineOffer` · `withdrawApplication` · `addEvaluation` · `getEvaluations` ✅ B11 | `POST /api/applications` · `GET /api/applications/mine` · `PATCH /api/applications/:id/stage` · `…/decline` · `…/withdraw` · `POST /api/evaluations` | candidate (their own) · the job's owner recruiter (moves, evaluations) · its company's admin reads — exact table: architecture.md §9.2 |
| `getRecruiterAnalytics` · `getOrgAnalytics` · `getJobPipelineAnalytics` ✅ B12 | `GET /api/analytics/{recruiter,org,jobs/:id}` | recruiter / company admin — counts only |
| `getPlatformOverview` · `getCompanyRequests` · `approveCompanyRequest` · `rejectCompanyRequest` · `getCompanies` · `setCompanyStatus` · `getAllIndustries` · `addIndustry` · `updateIndustry` ✅ B8 | `GET /api/super/overview` · `GET /api/super/requests` · `POST …/requests/:id/approve` · `POST …/requests/:id/reject` · `GET /api/super/companies` · `PATCH /api/super/companies/:id/status` · `GET/POST /api/super/industries` · `PATCH /api/super/industries/:id` | super-admin |
| `getPipelineTemplates` · `createPipelineTemplate` · `updatePipelineTemplate` · `deletePipelineTemplate` ✅ B8 | `GET/POST /api/templates` · `PATCH/DELETE /api/templates/:id` | recruiter and admin of an active company (global + their company's; at most 20 of their own) · super-admin (global only) |
| `requestPasswordReset` · `resetPassword` ✅ B17 | `POST /api/auth/forgot-password` (Turnstile) · `POST /api/auth/reset-password` | public, rate-limited |
| `changePassword` ✅ B17 | `POST /api/me/password` | candidate, recruiter, admin — their own |
| `getLookups` · `addLookup` · `removeLookup` · `getTimerSettings` · `updateTimerSettings` ✅ B17 | `GET /api/super/lookups` · `POST | DELETE /api/super/lookups/:list` · `GET | PATCH /api/super/settings` | super-admin |
| `getAuditLog` ✅ B8 | `GET /api/audit?q=` (newest 200) | admin (own company) · super-admin (all) |
| `getNotifications` · `markNotificationRead` · `markNotificationsUnread` · `markAllNotificationsRead` ✅ B8 | `GET /api/notifications` (newest 100) · `PATCH /api/notifications/:id/read` · `POST /api/notifications/unread` · `POST /api/notifications/read-all` | every signed-in user — their own notifications only |

**Actor rule:** in the mock, admin/super endpoints take the acting user's id as their first argument
(hooks pass the signed-in user). The backend reads the actor **from the JWT cookie** and ignores any id
in the request. **As built: no adapter has an actor argument any more** — every row above takes only
its own data (the last mocked ones went in B10–B16). Each prefix has one guard for everything under it
(`/api/admin`, `/api/super`, `/api/templates`, `/api/audit`, `/api/notifications`). Another company's
request, job or template, and another user's notification, answer the same 404 as a missing id. (As
built: `middleware/requireAuth.ts` — `actorOf(res)` is the actor; each route or service compares the
loaded row's `companyId` with the actor's own company. The helper `assertSameCompany` exists but no
route calls it — audit GB-010; `idor.test.ts` is the proof for every id route.)

---

## 17. Notifications & emails

| Event | In-app | Email |
|---|---|---|
| Code needed (signup, re-verify, first login) | — | code to the person |
| Company registration verified | every super-admin (`access-requested`) | super-admins + "received" to applicant |
| Recruiter request verified | **that company's admin** (`access-requested`) — for a pending company, only once it's approved | admin + "sent" to applicant |
| Pending company rejected / expired | — | each waiting recruiter ("your request was closed") |
| Company approved while recruiters were waiting to join it | its admin (`access-requested`, "N recruiters are waiting") | — |
| Request approved | applicant (`account`) | applicant |
| Request rejected | — | applicant, with the reason |
| Request expired | — | applicant (if it was pending) |
| Recruiter created by admin | — | recruiter ("ask your admin for the temporary password") |
| Recruiter's password reset by the admin (B9) | — | recruiter ("ask your admin for the new temporary password") — not while the account is disabled |
| Recruiter disabled (B9) | — | recruiter ("contact your company's admin") |
| Jobs reassigned (disable / delete, B9) | the receiving recruiter (`job-reassigned`, at most 5 titles) | — |
| Company change requested | super-admins | super-admins |
| Company change decided | admin (`account`) | admin |
| Company disabled | — | admin (with the reason) · **each recruiter whose request was waiting ("your request was closed")** — owner decision 2026-10-03 |
| Company enabled again | admin (`account`) — owner decision 2026-10-03 | admin |
| Close requested, capacity reached, hire, offer declined | **only the job's company admin** (was: every admin) | close requested → the company's admin; capacity reached → the job's owner and the company's admin; hire → the candidate ("selected"); offer declined → in-app only (B15, `services/eventEmails.ts`) |
| Applied (B15) | the job's owner (`new-applicant`) | the candidate: "application received" |
| Job closed (B15) | candidates (stage notices), owner, admin | the closing report (counts only, no candidate names) to the admin who closed it and to the owner recruiter |

**As built (B8, B15).** Every row is written by the server, each in the same transaction
as the change (`lib/notify.ts`, `lib/email.ts`); the team rows since B9; the hiring events (new
applicant, stage change, job closed) since B10–B11, and their emails since B15 (a person who
switched "email me about updates" off, or whose account is disabled, gets the in-app notice only; the
super-admin can also switch a whole group of update emails off — phases.md B15b). A rejection or an expiry is **email only** — the person has no account to log into
(owner, confirmed 2026-10-03).

**Reading them (`/api/notifications`, B8).** Every role has the bell and a notifications page; each
person sees **only their own** — the user comes from the cookie, another person's id answers the same
404 as a missing one (for the super-admin too), and no route creates or deletes a notice. The list is
the **newest 100**; "Mark all read" marks those 100 and its Undo restores exactly them. Read / unread
is saved in the database, so a refresh or another device shows the same state. The bell asks the
server again every **60 seconds**. The daily sweep deletes notices that are **read and older than 90
days**; an unread one is never deleted.

---

## 18. Audit actions (S16)

`company.registered/approved/rejected/disabled/enabled/profile-updated/change-requested/change-approved/change-rejected`,
`recruiter.requested/approved/rejected/created/updated/password-reset/deleted`,
`user.disabled/enabled/email-verified/setup-completed/password-reset/password-changed` (the last two since B17, never for a candidate), `lookup.added/removed` and `settings.updated` (B17), `jobs.reassigned`, `request.expired`,
`industry.added/updated`, `template.created/updated/deleted`, `superadmin.login`,
`superadmin.login-failed`, `superadmin.gate-locked` (the last two: server only, since B5), and, built
later: `job.published/close-requested/close-withdrawn/closed` (B10, counts only), `exam.imported/import-removed`
(B14, counts only), `aikey.added/removed/switched` and `email.account-switched/updates-switched` (B15b,
super-admin only — never a key or an address). The full list is the `AuditAction` type in
`shared/types/platform.ts`.
Pages: `/admin/audit` (own company), `/super/audit` (all). Searchable. Never contains candidate data.

**As built (B8).** Written by the server today: `company.registered/approved/rejected/disabled/enabled/profile-updated/change-requested/change-approved/change-rejected`,
`recruiter.requested/approved/rejected`, `user.email-verified/setup-completed`, `request.expired`,
`industry.added/updated`, `template.created/updated/deleted` and the three `superadmin.*` actions —
each in the transaction of the change it records. `recruiter.created/updated/password-reset/deleted`,
`user.disabled/enabled` and `jobs.reassigned` are written by the server **since B9**. **`user.email-verified`
is not written for a candidate** (owner decision 2026-10-03): the log never holds candidate data and
the super-admin reads every row. `GET /api/audit?q=` answers the newest 200 rows; `q` is searched in the
summary, the actor's name and the action, ignoring case.

---

## 19. Edge cases (and what happens)

| # | Situation | Handling |
|---|---|---|
| 1 | Recruiter's company isn't on HireLens | Refused, nothing saved, link to company signup |
| 2 | Recruiter's company is still pending review | Matched (B10); the request waits; the admin is told on company approval; closed + emailed if the company is rejected/expires |
| 3 | Recruiter's company is disabled | Not matchable → same as #1 |
| 4 | Website matches company X, name says Y | Website wins; flagged `name-differs` |
| 5 | Name matches X, website is different | Matched by name; flagged `matched-by-name` + `website-differs` |
| 6 | Name matches 2 companies, no other clue | Refused `company-ambiguous` (owner: acceptable) |
| 7 | Website on Google Sites / Wix / GitHub Pages… | Keyed with its own path; flagged `shared-host` (not blocked) |
| 8 | `acme.com` vs `acme.co.in` | Different companies |
| 9 | Second CEO signup for the same website | Refused — one admin per website |
| 10 | Two people from the same **new** company sign up together | The first company signup holds the website (a second company signup is refused); the colleague signs up as a **recruiter**, matches the pending company and waits for it (B10) |
| 11 | Recruiter types different size/industry/about than the company | Ignored for the company (admin's version wins); shown to the admin |
| 12 | Email already used by any account | Refused with a role-aware message (§8.3) |
| 13 | Someone started a signup with **my** email and never verified | I can sign up again right away (their row is closed); after 24 h it's gone anyway |
| 14 | Code typed wrong 5 times | "Too many wrong tries" → send a new code |
| 15 | Code expired | "This code has expired" → send a new code |
| 16 | Resend spam | 60 s cooldown per user/purpose |
| 17 | Nobody reviews a request for 5 days | Expired, applicant emailed, email/website free |
| 18 | Rejected person retries at once | Refused until 24 h after the rejection |
| 19 | Pending user tries to log in | Told whose approval they're waiting for |
| 20 | Two admins/reviewers act at once | First wins; the second gets "already decided" (C7: there's one admin per company anyway) |
| 21 | Admin approves a request of another company (id guessing) | 404 |
| 22 | Admin disables a recruiter who owns drafts | Must reassign drafts too, to an **active** same-company recruiter |
| 23 | Only invited recruiters left to receive jobs | Blocked with "an invited recruiter must log in and finish setup first" |
| 24 | Admin changes a recruiter's email | New email must be verified at their next login |
| 25 | Admin resets a recruiter's password | Back to `invited`; their session ends; setup again at next login; a setup ticket from the old password stops working |
| 25a | Admin resets the password of a **disabled** recruiter, then enables them | `invited` — never `active` with a password the admin knows |
| 25b | An invited recruiter doesn't log in for 7 days | The temporary password expires; the admin resets it |
| 25c | Admin creates a recruiter whose email is held by a rejected or never-verified signup | That signup is closed; the account is created |
| 25d | Admin creates a recruiter who is already waiting in Access requests | Refused: approve the request instead |
| 25e | Admin opens a pending applicant by recruiter URL (edit / reset / delete) | 404 — they are handled only under Access requests |
| 25f | The company's only recruiter leaves while owning open jobs | Disable / delete stay blocked until another active recruiter exists; Reset password locks them out at once |
| 26 | Company changes its website to another company's | Refused at request **and** at approval |
| 27 | Company disabled while its people are logged in | Next check signs them out (`company-disabled`) |
| 28 | Candidate applied to a company that gets disabled | Keeps the application record; the job disappears from the board |
| 29 | A job form sends `company: "Google"` | Ignored — the job's company comes from the recruiter's company |
| 30 | Recruiter opens another recruiter's board by URL | "This board belongs to another recruiter"; the applicants are never requested (the API refuses them) |
| 31 | Company admin opens another company's job by URL | 404 |
| 32 | Super-admin tries the normal login | "Invalid credentials" |
| 33 | Wrong passphrase at the hidden gate | Field dissolves silently; 3 wrong → 5 min quiet |
| 34 | No passphrase hash configured | The gate never opens |
| 35 | The CEO leaves / loses access | The admin's inbox belongs to the company: the next CEO takes it over and uses **Forgot password** (B17). Moving the admin role to another person is **not planned** (owner, 2026-10-08); if ever needed it is a fix by hand in the database |
| 36 | Someone forgets their password | `/forgot-password` → a 6-digit code by email → a new password → log in (§8.4) |
| 37 | Forgot password for an account that is waiting, disabled or invited | Same answer on the page, no email (§8.4) |
| 38 | The super-admin adds a list value that would make two companies look the same | Refused, both companies named, nothing changed (§14) |

---

## 20. Decisions log (asked and answered, 2026-09-30)

| Topic | Decision |
|---|---|
| Platform | Multi-company, companies of any field; proper RBAC; one admin (CEO) per company/website |
| Company admin | Self-signup (same 3-card design); fields as §3; approved by a **HireLens super-admin** (new 4th role) |
| Super-admin | Governs, doesn't snoop (§11); logs in only via a creative hidden gate; passphrase kept out of files (hash in `.env`) |
| Recruiter signup | Matched to an existing company (website → name → LinkedIn; website wins); **no match → refuse, ask the CEO to register first**; approval by that company's admin |
| New company + colleague at the same time (B10) | The colleague's request matches the **pending** company and waits for its approval |
| Admin-created recruiters | Kept alongside; they verify email + set own password at first login |
| Website/LinkedIn | Both required; LinkedIn company page **or** personal profile accepted for now |
| Same-website rule | Same domain (any scheme/www/sub-domain/path) = same company; different TLD = different |
| Name rule | Case, punctuation and legal suffixes ignored |
| Shared hosts | Flag, don't block |
| Subsidiaries/brands | Separate companies |
| Match visibility | Only the reviewer sees the match (not the applicant) |
| Company profile | Admin's version wins; **name/website/LinkedIn change only with super-admin approval** |
| Pending login | Refused with a message |
| Notifications | In-app + email to the reviewer; decisions emailed to the applicant |
| Reject | Reason required; 24 h cooldown |
| Expiry | Unreviewed requests after 5 days (unverified signups after 24 h) |
| Admin edits a request | No (approve or reject only) |
| Pending recruiters | Can't receive reassigned jobs |
| Recruiter jobs | A recruiter sees only jobs assigned to them |
| Company field on jobs | Locked to the recruiter's company (S12) |
| "Verified" badge | Not needed |
| Disable recruiter | Blocked until all non-closed jobs (incl. drafts) are reassigned to an **active** same-company recruiter |
| One email, one account | Enforced with a clear message |
| Demo logins | Kept until the backend → **removed in B5** (2026-10-03), with the role switcher; never one for the super-admin |
| Security picks | **S1 built** (email code), **S12 built**, **S14 built**, **S16 built**; **S2 not planned** — a flag only (owner, 2026-10-08; it was planned for B17 on 2026-09-30 and dropped); D4 not an issue |
| Candidates | Email verification too; otherwise unchanged |
| Industry | DB list + Other |
| Templates | DB table; global (super-admin) + company (admin & recruiters); non-IT templates added |
| Admin recruits? | No — oversees only |
| Admin transfer | **Not planned** (owner, 2026-10-08): the admin's inbox is the company's, so the next CEO uses forgot password |
| Forgot password (2026-10-08) | A 6-digit code, not a link; only accounts that can log in get one; afterwards the person logs in themselves; no "password changed" email |
| Change password (2026-10-08) | On a new Account page per role; other devices are signed out |
| Matching lists (2026-10-08) | An edit re-keys every company and is refused when two would clash |
| Timers page (2026-10-08) | The eight timers only; AI limits stay on `/super/ai` |
| Legal pages | Indian law + DPDP Act 2023; contact from `VITE_SUPPORT_EMAIL` (placeholder `support@hirelens.app`) |

---

## 21. Where it lives in the code

| Concern | Files |
|---|---|
| Types | `shared/types/{user,company,access,platform,template}.ts` |
| Matching & flags (pure) | `shared/company/{normalize,matching}.ts` |
| Name rule | `shared/validation/names.ts` |
| Tables, constraints, seeds | `server/prisma/schema.prisma`, `server/prisma/migrations/`, `server/prisma/seed/{base,demo}.ts` |
| Hidden-gate gesture (pure) | `client/src/lib/gesture/loop.ts`; the passphrase check: `server/src/services/gate.ts` |
| Auth on the server (B5) | `server/src/routes/{auth,me}.ts`, `services/{login,setup,gate,accountStatus}.ts`, `middleware/{requireAuth,sameOrigin}.ts`, `lib/{session,password,rateLimit,codes,email,audit,accounts}.ts`; shared rules `shared/validation/auth.ts` |
| Adapters | `client/src/lib/api/{auth,access,companies,upload,users,superadmin,templates,audit,notifications,jobs,applications,evaluations,analytics,exams,search,emailUpdates}.ts` — all HTTP since B16; the old mock bodies and helpers (`internal.ts`: tenancy, codes, audit, email, expiry) live only in the tests' fake server `client/src/test/fake-server/` |
| Seed | `shared/demo/baseData.ts` (settings, lookups, industries, global templates — every environment), `shared/demo/mockPlatform.ts` (companies, requests, company template, audit), `shared/demo/mockData.ts` (people, jobs) — one copy for the client mock and the server seeds |
| Hooks | `client/src/hooks/usePlatform.ts` (+ actor ids in `useUsers`, `useJobs`, `useAnalytics`, `useApplications`) |
| Signup UI | `features/auth/{RoleSelector,CompanySignupForm,RecruiterSignupForm,CandidateSignupForm,OtpInput,LensGate,LoginForm}.tsx`, `features/auth/signup/{SignupKit.tsx,signupHelpers.ts}`, `pages/{VerifyEmailPage,SetupAccountPage}.tsx` |
| Company admin UI | `pages/admin/{Recruiters (Access requests tab),CompanyProfile,UserManagement,RecruiterDetail}.tsx`, `features/access/{RequestCard,RejectRequestModal}.tsx`, `pages/shared/AuditLogPage.tsx` |
| Super-admin UI | `pages/super/{SuperDashboard,SuperRequests,SuperCompanies,SuperIndustries,SuperTemplates}.tsx` |
| Signups on the server (B7) | `server/src/services/{signup,signupFiles,verifyEmail,sweep}.ts`, `lib/{email,email/layout,turnstile}.ts` (`emailTemplate.ts` was replaced by `email/layout.ts` in B15), `routes/{auth,lookups,internal}.ts`; shared rules `shared/validation/signup.ts`; the widget `client/src/features/auth/Turnstile.tsx` |
| Approvals, company, super-admin, templates, audit, notifications on the server (B8) | `server/src/routes/{admin,super,templates,audit,notifications}.ts`, `services/{recruiterRequests,company,superadmin,views,templates,audit,notifications}.ts`, `lib/notify.ts`, the guards in `middleware/requireAuth.ts`; shared rules `shared/validation/platform.ts`; fake server `client/src/test/fake-server/{platform,templates,audit,notifications}.ts` |
| Legal | `pages/legal/{TermsPage,PrivacyPage}.tsx`, `features/legal/LegalDocument.tsx` |

## 22. Tests covering it

Client (`client/src/…`): `shared/company/company.test.ts` (in `shared/` — normalisation, matching order, flags, names) · `lib/gesture/gesture.test.ts`
· `test/fake-server/platform.test.ts` (company + recruiter flows, one admin per website, cooldown, expiry with
fake clocks, change requests, company disable, hidden gate + lockout, tenancy, templates, audit; in
`lib/api/` until B16) ·
`test/fake-server/auth.test.ts` (login states, invited setup, email codes, one email one account) ·
`test/fake-server/users.test.ts` (company-scoped admin, reassignment rules) · `features/auth/authFlows.test.tsx`
(gate UI, login→code, verify page, wizards, Access requests tab) · `test/system.test.ts` (end to end:
CEO signup → super-admin → recruiter signup → admin approval → hiring → close) · `test/pages.smoke.test.tsx`.

Server routes (B5): `auth.login.test.ts` (every login state, identical answers for bad credentials, cookie flags, rate limit and lockout) ·
`auth.session.test.ts` (forged / stale tokens, sessions ending mid-way, account status, logout, the RBAC matrix, company scope / IDOR, same-origin check) ·
`auth.setup.test.ts` (invited first login end to end, codes, resend, tickets, races) · `auth.gate.test.ts` (the hidden gate, lock, audit).

Server routes (B7): `signup.test.ts` (the three signups, verify-email, limits, the sweep).

Server routes (B8): `approvals.test.ts` (who may call what; recruiter requests — own company only, approve → login, reject with reason and cooldown, two decisions at once, expiry; the company profile and its logo; name / website / LinkedIn changes incl. the re-check at approval; company registrations; the company list and overview as counts only; disable / enable; industries) ·
`templates.audit.notifications.test.ts` (templates: scope, creator-or-admin, names, the 20 limit, the default; the audit log: scope, search, the 200 cap; notifications: own rows only, read state saved, the newest 100, mark-all and Undo, the "enabled again" notice, the 90-day clean-up).

Server routes (B9): `team.test.ts` (who may call what; lists; create and the temporary password; edit; reset; disable / enable; delete; reassignment).

Server (B10 → B18, and the audit fixes): `jobs.test.ts`, `applications.test.ts` (jobs, pipelines, applying, moves, evaluations, the daily apply limit), `idor.test.ts` (every id route × five kinds of attackers), `hardening.test.ts` (robot check, limits, route table, cache headers), `passwords.test.ts`, `platformLists.test.ts`, `limits.atomic.test.ts` (bursts sent at one instant), `signup.identity.test.ts` (the code alone signs nobody in; closed signups take their files with them), `sweep.cleanup.test.ts` (what the daily run deletes, and what it must not). Counts: architecture.md §10.

Client (B8): `pages/admin/companyProfile.test.tsx` (the logo as a checked upload; no candidate in the audit log) and the sign-out reason cases in `routes/session.test.tsx`.

Server tables (`server/test/…`, since B3):
`db.tables.accounts.test.ts` (User, Company, AccessRequest, VerificationCode, SetupTicket,
SuperadminGate, RateLimit — normal and edge scenarios incl. simultaneous signups) ·
`db.schema.test.ts` (one live account per email, one live company per website, one open change
request) · `seed.guard.test.ts`.

## 23. Not built yet

Everything in this document runs on the real database except what follows (login, sessions, invited setup and the gate since B5; real email, the three signups and email verification since B7; approvals, the company profile and changes, the super-admin screens, templates, the audit log and notifications since B8; an admin creating / editing / resetting / disabling / deleting recruiters and the reassignment rule of §10 since B9). A disabled company's jobs leave the public board since B10. Password reset and change and the super-admin pages for the matching lists and the timers are built since B17 (2026-10-08). Turnstile on login (after 3 wrong tries), the gate and forgot-password, and the other B18 hardening, are built since 2026-10-09. **Not planned:** **S2** domain rule (a flag only) and **admin transfer** (owner, 2026-10-08); S4/S13 colleague
vouching/notices, S6 DNS proof, S9 job reports, S11 re-verification (owner, 2026-09-30).
