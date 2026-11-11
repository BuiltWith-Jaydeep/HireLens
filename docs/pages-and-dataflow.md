# HireLens — Pages & Data Flow

> Every page, from landing to the end, for each role: what's on it, its structure,
> design notes, the UX-state logic to apply, and which role can access it. Pages
> are grouped by priority — **Must → Should → May → Might.** The last section is a
> real-life data-flow walkthrough with concrete scenarios.
> Companion to [prd.md](prd.md), [rules.md](rules.md), [design.md](design.md).
> **Last updated:** 2026-10-18 (the bell and the notifications page poll every 15 s instead of 60 s — owner decision 2026-10-18, replaces B8's 60 s) · 2026-10-04 (B13a + B13b: the Ctrl+K palette, Find candidates, search by meaning on the board, the job board, the dashboard and a job's page — Scenario O) · 2026-10-03 (B8: approvals, company profile, super-admin pages, templates, audit log and notifications read and write the server; the bell refreshes every 60 s) · 2026-10-03 (B7: signups and verify-email on the server, real email, Turnstile on the signup forms) · 2026-10-03 (B6: real uploads with server checks, the "upload anyway?" warning, preview and download) · 2026-10-03 (B5: the login page runs on the server; demo logins and the role switcher removed) · 2026-10-02 (paths after the move to `shared/`; Backblaze B2 and Gmail SMTP instead of R2 and Resend; notices go to the company's admin) · 2026-09-30 (multi-company: signups with email codes, company/recruiter approvals, super-admin pages, company profile, audit log, legal pages — rules in [signup-and-approval-flow.md](signup-and-approval-flow.md))

**Legend**
- **Access:** 🌐 Public · 🧑 Candidate · 🧑‍💼 Recruiter · 🛡️ Company admin · 👑 Super-admin (HireLens)
- **Where the code is:** rules shared with the server live in `shared/` (`shared/pipeline.ts`, `shared/exam/*`, `shared/scoring.ts`, `shared/types/*`); adapters in `client/src/lib/api/*`; file reading and simulated OCR in `client/src/lib/exam/{extract,mockOcr}.ts`.
- **States** = the 4 required states (Loading / Empty / Error / Success) — see [rules.md](rules.md) Part B.
- Every page is a **thin** component: layout + components + one data hook. Glass styling per [design.md](design.md).

---

# PART 1 — PAGES BY PRIORITY

## 🟥 MUST HAVE (the app fails without these)

### 1. Landing — 🌐 Public
- **Purpose:** first impression; explain HireLens and route people in.
- **Structure:** glass navbar (logo, "Browse Jobs", "Login", "Sign up") → hero (headline + subtext + two CTAs: "Browse Jobs", "Get started") → short "how it works" strip → footer.
- **Design:** big hero over the gradient background; primary CTA = brand accent; a couple of floating glass panels for depth.
- **UX/states:** mostly static — no data states needed. Ensure CTAs never dead-end.

### 2. Public Job Listings — 🌐 Public (also reused inside 🧑 Candidate)
- **Purpose:** browse all open jobs without logging in.
- **Structure:** page title + search bar + filter row (location, job type, keyword) → responsive grid of **JobCard**s (title, company, location, type, salary range, "posted X ago") → each card links to Job Detail.
- **Design:** glass JobCards in a grid; hover lift; filter controls as glass inputs; role accent on the "Apply"/primary affordance.
- **UX/states:**
  - **Loading:** skeleton grid of cards (Rule 12).
  - **Empty (no jobs at all):** "No open roles right now — check back soon." (Rule 3).
  - **Empty (search/filter no match):** "No jobs match 'X'. Did you mean '…'? / Clear filters." (Rule 4).
  - **Error:** inline "Couldn't load jobs — Retry" (Rules 6/9).
  - Each section (search vs grid) degrades independently (Rule 1).
  - **On the server since B10** (`GET /api/jobs`): **24 jobs a page with numbered pages** (Previous · 1 … 4 5 6 … 12 · Next), the page in the URL (`/jobs?page=2`) so it can be shared and Back works; search, location and type run on the server over every job (the search box waits 300 ms); "did you mean" comes from the server; a page past the end goes to the last one.

  - **Search by meaning since B13b:** typing searches by words, as before. A **signed-in** person who presses Enter also gets the roles that mean the same (`GET /api/jobs?q=…&smart=1`), under a "Related to what you meant" heading **after** the word matches; a quiet line under the box says so ("Press Enter to also find roles that match what you mean." → "Also showing roles that match what you meant."). A guest's Enter stays a word search — no AI for a guest. When the AI can't be asked the board answers by words, without a word about it.

### 3. Job Detail — 🌐 Public (apply requires 🧑 login)
- **Purpose:** full job info + entry to apply.
- **Structure:** back link → job header (title, company, location, type, salary) → full description / responsibilities / requirements → sticky "Apply" button.
- **Design:** one main glass panel; sticky glass apply bar on scroll.
- **UX/states:** Loading = skeleton; Error = "Couldn't load this job — Retry"; if the job id doesn't exist → friendly not-found. **Apply while logged out → prompt to log in / sign up**, then return here.
- **Similar roles (B13b):** up to 4 open jobs close in meaning to this one, as job cards under the job (`GET /api/jobs/:id/similar`, public — stored numbers are compared, no AI call). Shown only when there are some; its failure never touches the job's own page.

### 4. Login — 🌐 Public
- **Purpose:** authenticate candidates, recruiters and company admins through one form (the super-admin enters through the hidden gate below).
- **Structure:** centered glass card → email + password → "Log in" → link to candidate signup.
- **Design:** small centered glass-strong card over the gradient.
- **UX/states (Rule 7 + 9):**
  - **Inline live validation** (email format, required) as they type/blur.
  - Submit **disabled until valid**, and make it obvious what's missing (Rule 7.1).
  - **Prefill** remembered email if available (Rule 7.4).
  - Wrong credentials → human inline error ("Email or password is incorrect", not a raw error) with a clear next step (Rule 9). Never a silent failure.
  - On success, route to the correct role dashboard.
  - A **disabled or deleted** account is refused after the credentials match: "This account has been disabled… contact your HireLens admin."
  - **No demo logins** (removed in B5 — a 1-click button would need a password inside the browser bundle, and the role switcher can't change a server session). Demo accounts of the dev database log in by typing their email and the demo password. There is **no** super-admin button.
  - **On the server since B5:** the password is checked against a bcrypt hash; a success sets an httpOnly session cookie (1 day); a refresh restores the session with `GET /api/auth/me` (a small loader meanwhile); 5 wrong tries lock the email for 15 minutes ("Too many failed login attempts."); Sign out ends the session on every device.
  - **Next steps, not errors:** an unverified account is sent to `/verify-email` (a code is emailed); an invited recruiter to `/setup-account`; a pending signup is told whose approval it waits for; a rejected one gets the reason and when it may retry; a disabled company's people are told their company is disabled.
  - **Hidden super-admin gate:** tracing a full circle around the HireLens lens logo (hover, no click) draws a glowing trail and reveals a tiny passphrase field under the logo. Right → `/super`; wrong / Escape / click away / 20 s idle → the field dissolves silently; 3 wrong → quiet for 5 minutes. Nothing on the page hints at it.

### 5a. Choose how to join — 🌐 Public (`/signup`)
- Three glass cards: **I am looking for a job** (candidate) · **I recruit for a company** (recruiter) · **I run a company** (company admin). No role dropdown anywhere.

### 5b. Company signup — 🌐 Public (`/signup/company`, creates a pending 🛡️ + a pending company)
- **Structure:** the same 3-card sliding wizard as the others. Card 1 *You*: full name, work email, mobile, password (live checklist), designation (Founder … Director). Card 2 *Company*: logo (optional, ≤ 1 MB), company name, industry (from the Industry table + Other), size (non-overlapping bands), HQ city, founded year (optional). Card 3 *Web presence*: website, LinkedIn (company page or profile), about (50–1,000 chars with count), terms.
- **UX/states:** inline validation per card; forgiving website input (`acme.com` is fine); submit overlay "Registering your company…"; a website that already has a company → inline error pointing to recruiter signup; success → `/verify-email`.

### 5c. Recruiter signup — 🌐 Public (`/signup/recruiter`, creates a pending 🧑‍💼 request)
- **Structure:** Card 1 credentials; Card 2 company name, size, designation, industry, location; Card 3 company website + LinkedIn (both required), about (optional), terms → **Send request**.
- **UX/states:** "Finding your company…" overlay; **no match** → inline box "We couldn't find X on HireLens — your company's admin has to register it first" + a link to company signup; ambiguous name → "check the website address"; success → `/verify-email`.

### 5d. Verify email — 🌐 Public (`/verify-email`)
- Six digit boxes (typing, Backspace, paste "123456"), auto-submit, "Send a new code in 42s" countdown, "Wrong email?", the Turnstile check above "Send a new code". The code arrives by real email (B7). Outcome: signed in (candidate) or "Email verified — your request is with HireLens / your company's admin" panel. Wrong code → "That code isn't right. 4 tries left."

### 5e. Set up your account — 🌐 Public (`/setup-account`)
- Invited recruiter's first login: code + new password (checklist, confirm, can't reuse the temporary one) → signed in as an active recruiter. On the server since B5; its code arrives by real email since B7.

### 5f. Terms of Use & Privacy Policy — 🌐 Public (`/terms`, `/privacy`)
- Inside the public layout (glass navbar + footer links). Title, last-updated date, contents list with in-page jumps, numbered plain-language sections. Indian law; the privacy page follows the DPDP Act 2023; contact address from `VITE_SUPPORT_EMAIL`. Linked from every signup wizard's terms checkbox (opens in a new tab), the landing footer and the public footer.

### 5g. Contact and User stories - 🌐 Public (`/contact`, `/stories`) (Phase 9, 2026-11-11)
- **/contact:** three columns on a wide screen (a slow vertical "Contact" word, "Talk to us." with Instagram / GitHub / Help rows and a Copy-handle button, and the form), one column on a phone. Form fields: name, email, topic (Account help / Company signup / Feedback / Bug report / Other), message (10 to 2000 characters, live counter), a hidden honeypot and the robot check. Errors on leaving a field or sending, fixed fields turn green, send is never disabled, an empty send says how many fields need attention and focuses the first. Success replaces the form with "Message sent." Server side: `POST /api/contact` (architecture.md section 9), `ContactMessage` table, copied to a private Google Sheet (env-setup.md section 11); nothing is emailed.
- **/stories:** "One hire, told by the people in it." A centre line that fills as you scroll with seven steps alternating either side (super-admin review, admin approves the team, recruiter posts the job, candidate applies, candidate follows the stages, recruiter works the board, admin closes it), the real product screens, then **eight labelled example stories** (two per role, invented first names, "Example story" tag, "Illustrative. These are examples written from how HireLens works, not quotes from real customers."). Linked from the menu, the footer and the landing's role stories; in `sitemap.xml`.
- **Landing (Phase 9):** the opening sentence keeps its word-by-word fade and gains the spreadsheet / email thread / group chat settling into one pipeline plus a slow depth background; role stories are full-bleed dimmed screens with role colours, snap points, prev/next buttons, arrow keys and a progress bar; "Pick your side" cards carry the role colour, a mini-screen, three numbered next steps and one button each.
- **Link previews (Phase 10):** each of the eight public pages answers with its own copy of `index.html` carrying its own title, description, `og:*`, `twitter:*` and canonical tags (the shared card image `og-image.png` stays), so a pasted link shows the right words. The words come from `shared/publicPages.json`; the build writes the files and `scripts/vercel-build.mjs` routes each exact path to its file ahead of the app fallback. Job pages and the signed-in app keep the home card.

### 5. Candidate Signup — 🌐 Public (creates 🧑 only)
- **Purpose:** candidate self-registration. **Role auto-assigned = candidate. No role dropdown** (privilege-escalation trap — see [rules.md](rules.md)).
- **Structure:** 3-card wizard (you · profile · resume & links) with **live password checklist** (Rule 7.5). Names accept apostrophes, hyphens and accents (*D'Souza*, *Anne-Marie*, *José*). Submit → **email code** (`/verify-email`) → signed in.
- **UX/states:** inline live validation; password rules tick off as satisfied; forgiving formatting where relevant (Rule 7.6); disabled-until-valid submit with visible reasons; human error on "email already in use".
- **AI resume preview:** when a resume is attached in the wizard, an inline card shows "Analyzing your resume…" then a 0–100 score + 2–3 tips. Preview only — not stored (the real score is stored when the resume is uploaded on the Profile page). An unreadable (scanned) PDF shows a non-retryable message; signup continues either way.

### 6. Candidate Dashboard — 🧑 Candidate
- **Purpose:** the candidate's home — where their applications stand.
- **Structure:** welcome header (prefilled name) → summary tiles by progress bucket (Applied / In progress / Selected …) → list of their applications with **stage badges showing the job's own stage names** → quick link to browse more jobs.
- **Design:** coral role accent; glass summary tiles; glass application rows with stage-colored badges.
- **UX/states:**
  - **Loading:** skeleton tiles + rows.
  - **Empty (no applications yet):** helpful empty state — "You haven't applied to any jobs yet. Browse open roles →" (Rule 3), NOT a blank area.
  - **Error:** section-level retry; other sections still render (Rule 1).

- **Recommended for you (B13b):** its own section under the applications — up to 5 open jobs close to the resume on the profile that the candidate hasn't applied to (`GET /api/me/recommended-jobs`), as plain job cards: **never a score or a percentage**. No resume → one line inviting an upload; the resume isn't read yet or is a scan → one line saying so; nothing close → "No close matches right now" with a link to the board. It fails on its own (Rule 1).

### 7. Apply Flow (modal or page) — 🧑 Candidate
- **Purpose:** apply to a job with a resume.
- **Structure:** job title header → **which resume** (since B11: *Use the resume on my profile*, preselected · *Upload a different resume* — used for this application only; a candidate with no resume on file just uploads one, and it is saved to the profile) → resume upload (drag/drop or picker) with its **upload progress bar** → optional cover note → "Submit application".
- **Design:** glass-strong modal; progress bar in role/brand accent.
- **UX/states (Rules 7, 10, 12):**
  - **File validation before upload:** PDF only, max 5 MB — clear inline error if wrong ("Please upload a PDF under 5 MB").
  - **Since B6 the file really goes to Backblaze B2** and the server checks it: refused (not a real PDF, damaged, password-protected, scripts, more than 5 pages, empty) → the reason inline; doubtful (a scan, doesn't look like a resume, several people) → **"Upload this file anyway?"** with *Upload anyway* / *Choose another file*. **On the server since B11** (`POST /api/applications`): one application per job for good (also after a withdrawal), at most 10 a day, only to a published job.
  - **Progress bar** during upload (you know how far along — Rule 12), not a bare spinner.
  - On success → confirmation + the new application appears (optimistic add is fine).
  - On failure → human error + retry (Rule 9); never silent.
  - Prevent duplicate application to the same job (one record per job+candidate).

### 8. My Applications — 🧑 Candidate
- **Purpose:** list every application + its current stage.
- **Structure:** filter by **progress** (Applied / In progress / Selected / Rejected / Withdrawn — works across jobs whose stages differ) + sort by date → list/table of applications (job, applied date, **stage badge**) → row → Application Detail.
- **UX/states:** loading skeleton; empty state with CTA to browse; error retry. **Never shows scores, match scores or recruiter notes.**

### 9. Notifications — 🧑 Candidate (pattern reused for other roles)
- **Purpose:** in-app alerts (mainly stage changes).
- **Structure:** bell icon w/ unread badge in navbar → dropdown or page list (message + time + read/unread).
- **Design:** glass dropdown; unread items accent-tinted.
- **UX/states (Rule 5 is the star here):**
  - **Empty = achievement:** "You're all caught up 🎉" with a calm illustration/animation — a *good* empty state, not "no data" (Rule 5).
  - Loading skeleton; error retry.
  - Mark-as-read is optimistic (badge updates instantly).
- **On the server since B8** (`/api/notifications`): each person sees only their own; read / unread is saved in the database, so a refresh, another tab or another device shows the same state. The bell and the page show the **newest 100** and ask the server again every **15 seconds** (owner decision 2026-10-18, replaces B8's 60 s) while the tab is visible, and again when the window regains focus; after a mark-as-read the list is re-read, so the badge can't jump back. **Mark all read** marks those 100, with an **Undo** toast that restores exactly them. Read notices older than 90 days are removed by the daily sweep. Until B9–B11 only approval and company notices are produced for real — hiring notices (stage change, new applicant, close request…) come with their own phases.

### 10. Recruiter Dashboard — 🧑‍💼 Recruiter
- **Purpose:** recruiter home — their jobs + activity.
- **Structure:** header → summary tiles (open jobs / applicants / in progress / selected) → list of their jobs with applicant counts and a **capacity meter** (confirmed / vacancies) → quick "Post a job".
- **Design:** purple role accent.
- **UX/states:** loading skeleton; empty ("You haven't posted any jobs yet — Post your first job", Rule 3); section-level error (Rule 1).

### 11. Manage Jobs + Job Form (create/edit/close) — 🧑‍💼 Recruiter
- **Purpose:** CRUD their job postings.
- **Structure:** list of their jobs (status: draft / published / **closing — awaiting admin** / closed) with capacity meter, Board / Edit / **Close** actions; a *closing* job offers **Withdraw close request** → **Job Form**.
- **Job Form — one page, sections + sticky summary rail:** Basics (title, type, location, description with char count) · Company (prefilled from the recruiter) · Hiring (vacancies, optional salary min/max) · Responsibilities and Requirements (list editors) · **Hiring pipeline** (template picker: Standard / Quick exam / Technical / Full corporate / Two exams, then add / remove / rename / reorder middle stages; Applied and the final stage are locked, the final stage is renamable). Any middle stage can be toggled to an **Exam** stage, which opens its settings: exam name, maximum marks, pass mark %, *who can receive results* (only candidates in this stage / in it or past it / any application of the job) and editable categories (default Excellent 90 · Good 75 · Average 60 · Low 0). The rail shows a live summary + what's missing. Two buttons: **Save as draft** (title only) and **Publish** (everything valid).
- **Editing an existing job:** the pipeline can be changed any time. Removing a stage that still holds candidates opens *Move candidates before removing* — pick an open destination stage per removed stage; those candidates move and are notified. Lowering vacancies below the confirmed count shows a warning (allowed). A closed job can't be edited. An exam stage that already has imported results can't be removed or switched back to a normal stage (the row explains why); its settings can still change.
- **Close (recruiter):** confirm modal explaining the two steps — the job becomes *closing* (hidden from the job board, no new applicants, board still workable), the company's admin is notified, and that admin finalizes it.
- **UX/states (Rule 7):** RHF + Zod inline live validation; character counts; disabled-until-valid submit with visible missing fields; forgiving salary formatting. Loading/empty/error on the list.

### 12. Pipeline / Kanban Board — 🧑‍💼 Recruiter (the flagship page)
- **Purpose:** move applicants through **this job's** stages visually.
- **Structure:** job title + status + **capacity meter** (confirmed / vacancies) → banners (capacity reached · closing — awaiting admin · closed = read-only) → **score filter** (All / 80–100 / 60–79 / Below 60 / Not scored, with counts) + sort (newest first / AI match score / recruiter score) → columns = the job's own pipeline, then the system **Rejected** and **Withdrawn** columns → each applicant = a **CandidateCard** (name, applied date, AI match score pill, latest evaluation score) → drag, or use the card's stage actions → click a card opens the Evaluation panel.
- **Move rules:** one step forward or back, or Reject from any open stage. A final-stage card can only be marked Offer declined; Rejected, Withdrawn and Offer declined cards don't move. Invalid drops are refused with the reason. Moving into the final stage, Rejected or Offer declined opens a confirm and then a 10-second Undo (nothing is saved or sent until it ends — leaving the board, closing or reloading the tab saves it at once); the Rejected and Offer declined confirms take an optional reason (≤ 300) — a rejection's is shown to the candidate and to the company's admin; a move that would put the job **over capacity** adds a warning to the confirm (allowed). Reaching capacity never closes the job.
- **Exam stages:** an exam column carries an "Exam" tag, a summary (results · awaiting · attended · absent · passed · failed) and **Import results**. Cards in it show their latest result for that stage ("42/50 · 84% · Good · Passed") or "Awaiting result". A job with no exam stage shows none of this. Importing never moves a card. See §12a.
- **Design:** `.glass-subtle` columns; column header tinted with its **stage color** ([design.md](design.md)); card lifts while dragging.
- **UX/states (Rule 12 optimistic UI is the key):**
  - **Drag = optimistic update:** the card moves instantly; the `stage` change is confirmed in the background; **roll back** if it fails (with a toast — Rule 6).
  - **Loading:** skeleton columns/cards.
  - **Empty column:** "No candidates in this stage yet" placeholder, not blank (Rule 3).
  - **Empty board (no applicants):** "No one's applied to this job yet" (Rule 3).
  - **Error:** retry; a failed drag never leaves the UI in a wrong state.

- **Filters (Phase 6, also on the admin's read-only board):** a **Filters** button under the score filter opens a panel — AI score range (min–max; the band chips above stay and are the same filter), applied between (two dates), exam result (only for a job with an exam stage), stage, and skills. Active filters show as removable chips; "Showing X of Y" counts live; **Clear filters** resets; no match = "No applicants match these filters". The filters live in the page address (`?band=…&min=…&stage=…&skill=…`), so a reload or a shared link keeps them. Skills are the ones the candidate had on their profile **when they applied** (`Application.skills`, from the stored snapshot); every skill you add must be there. Filtering only decides which cards show — it never moves a card.
- **Search box (B13b):** above the score filter (also on the admin's read-only board). A typed name or email lights that card up at once; **Enter** asks the server which resumes MEAN the same (`GET /api/jobs/:id/applications/search`). Matching cards get an accent ring and the rest dim — **no card moves or disappears**, so drag-and-drop and the stage counts stay true. A chip "N matches · Clear", where the matches sit, how many resumes can't be compared, and "Smart search is busy — showing name matches only" when the AI can't be asked.
- **Ctrl+K on this page (B13a):** *Edit this job*, *View public posting*, *Copy job link*. `?candidate=<application id>` in the address opens that person's panel (Find candidates links here).

### 12b. Find candidates — 🧑‍💼 Recruiter (`/recruiter/candidates`) · 🛡️ Admin (`/admin/candidates`)
- **Purpose:** find someone among everyone who ever applied — a recruiter searches the applicants of their own jobs, an admin the whole company's; rejected, withdrawn and closed-job applicants included.
- **Structure:** a large search field + Search button, one hint line, three example chips while empty → a table (cards on a phone): candidate · applied to (+N other applications) · stage · found by (Name / Resume) → numbered pages. One row per **person** (their best-matching application); a row opens that job's board with the person's panel open.
- **UX/states:** the search runs when submitted (Enter / the button), never while typing; the words and the page are in the URL (`?q=&page=`). Empty before a search: what the page is for. Nobody found: other words / a name / Clear. Busy or over the hourly limit: a warning banner, results by name and email only. **No score is shown** — the list only orders.

### 12a. Import Exam Results (dialog) — 🧑‍💼 Recruiter
- **Purpose:** attach an external exam's results to ONE exam stage of ONE job.
- **Structure:** fact strip (job · exam stage · who can receive results · max marks · pass mark) → choose/drop a file (.xlsx / .xls / .csv; PDFs go through simulated text extraction/OCR; 10 MB max) → **progress bar** while reading → "Parsing…" → **Detected columns** (a select per field, "Not in file", first value, unused columns) + mapping problems → **Import preview**: filter chips with counts (Detected / Matched / Needs review / Unmatched / Invalid / Excluded) → row table (row no. · what the file says · matched candidate + how · score · category + pass/fail · status + reasons · action) → **Import N results** → summary.
- **Per-row fixes:** choose the applicant for a Needs-review row, assign an Unmatched row to an eligible applicant, exclude/include any row, undo an assignment.
- **Rules:** nothing is saved before Import; only Matched rows are sent; the adapter re-checks every row (this job, this stage id, eligibility, once per batch, marks in range). Blocking mapping errors (no identifier, no marks, marks without any total, two columns for one field) disable Import. A re-import adds a new attempt and says so.
- **UX/states:** file errors inline (wrong type, empty, too large, renamed, damaged, password-protected, no data); simulated PDF/OCR shows a warning banner; per-row reasons are in plain words.

### 13. Candidate Evaluation Panel — 🧑‍💼 Recruiter
- **Purpose:** score + note a candidate, and see the AI match. The resume has **Preview** and **Download** (since B6, through the access-checked `/api/files`) and shows its warning badge if the candidate kept a doubtful file.
- **Structure:** opens as a modal from a card → candidate info + resume → **AI match** (score, verdict, 2–3 feedback bullets; computed once at application) → **stage actions** (allowed moves only) → numeric **score** (1–10) + **note** → save; history of prior evaluations tagged with the stage name. **Exam results** (only when the job has exam stages): one block per exam stage with the latest attempt (marks, %, category, pass/fail, source file row) and earlier attempts below. Read-only for admins and on closed jobs.
- **UX/states:** inline validation on score range; char count on note if capped; save shows success; error → human message + retry. Resume view has its own loading/error (Rule 1).

### 14. Admin Dashboard — 🛡️ Admin
- **Purpose:** org-wide oversight + what needs a decision.
- **Structure:** header → **Needs your attention** (jobs *closing — awaiting your close*, jobs at/over capacity) → org summary tiles → progress-bucket chart → per-recruiter cards.
- **Design:** blue role accent.
- **UX/states:** loading skeleton; empty ("No activity yet"); section-level error.

### 15. Recruiters + Recruiter detail — 🛡️ Admin (`/admin/recruiters`, `/admin/recruiters/:id`)
- **Purpose:** the company's hiring team — created here, or approved here after they sign up.
- **Access requests tab** (`?tab=requests`, count in the tab): one card per verified request — name, designation, email (✓ verified), mobile, website and LinkedIn they typed, the company they typed, "Matched by website / name / LinkedIn", expiry, and the **flags** (⚠ same name / mobile / LinkedIn as a colleague, Gmail address, found by name only, shared host…; ℹ info). **Approve** (confirm repeats the warnings) / **Reject** (reason 5–300 chars, required, emailed; closing with typed text asks "Discard?"). Empty state: "No one is waiting".
- **Structure:** recruiter table (name, email, company, status, active jobs) → **Create recruiter** (name, email, company, designation, phone) → a **temporary password is shown once** (copy button) → per-recruiter actions: **Edit**, **Reset password** (new temp password shown once), **Disable / Enable**, **Delete**. Detail page: profile, status, their jobs, the same actions.
- **Rules:** Create has **no Company field** (always the admin's company). A disabled recruiter can't log in. **Disable and delete** are blocked until every non-closed job (published, closing **and draft**) is moved to another **active** recruiter of the company (only those are offered; the receiver is notified). Closed jobs stay as history. Reset password → invited again (email code + own password at next login). **On the server since B9:** the temporary password is shown once (HireLens keeps only a hash and never emails it) and works for 7 days; a reset or a disable signs the recruiter out at once and emails them; pending signups are not on this page (Access requests).
- **UX/states:** inline validation; human error on duplicate email; confirm modals; list loading/empty/error. (Admins are never created here.)

### 15a. User Management — 🛡️ Admin (`/admin/users`) — own company only
- All users (candidates + recruiters + admins) with search and role/status filters; disable / enable (admins can't be disabled here). Also has a **Create recruiter** button (same form + one-time temporary password as the Recruiters page); recruiter rows open the recruiter's page. **On the server since B9:** the whole team plus the **newest 200** candidates who applied to the company's jobs; a candidate row shows name, email, status and joined date only; a signup that hasn't verified its email yet is not listed.

### 15b. Jobs + Job detail — 🛡️ Admin (`/admin/jobs`, `/admin/jobs/:id`)
- **Jobs:** every job in the org, any status, with owner, applicants and capacity; search + status/owner filters; *closing* jobs flagged.
- **Job detail:** job summary + capacity + the **read-only pipeline board** (same columns and score filter as the recruiter's, no moves) + evaluations read-only → **Finalize close** (for a *closing* job; admins can also close a published job directly).
- **Finalize close modal:** shows what will happen — N applicants in open stages will be rejected ("This position has been closed.") and notified. If **confirmed > vacancies** the admin must choose: **Keep all** or **Pick exactly `vacancies`** (list with score filter + sort; the confirm button stays disabled until exactly that many are ticked). Unpicked confirmed candidates get "The position has been filled." The owner is notified. There is no reopen.

### 15d. Company profile — 🛡️ Admin (`/admin/company`)
- Header (logo, name, industry · size · city, status). **Verified details** card (name, website, LinkedIn) with **Request a change** (modal; one open request; banner "Waiting for HireLens…" while pending). **Profile** card: logo, industry (+Other), size, city, founded, about (count) → Save profile (Reset). All states handled. **On the server since B8:** the logo picker uploads and checks the file first (B6); **Save profile** sends its key and the server attaches it (or removes the logo). A change request shows the server's own refusals (nothing changed, not a web address, the website belongs to another company, one already waiting).

### 15e. Audit log — 🛡️ Admin (`/admin/audit`) and 👑 (`/super/audit`)
- Searchable list: when · summary · actor + role badge · action code. Admin: own company only; super-admin: all. Empty: "No actions recorded yet".
- **On the server since B8** (`GET /api/audit?q=`): the newest 200 rows; the search box is sent as `q` and matches the summary, the actor's name or the action code, ignoring case. Since B9 it also holds creating / editing / resetting / disabling / deleting recruiters and job reassignments.
- **Filters (2026-10-11)** — both roles: *Who did it* (candidates · recruiters · company admins · super-admin · system), *Kind of action* (companies · recruiters and accounts · jobs and exams · requests · platform settings and super-admin sign-ins, the last two for the super-admin only), *When* (last 24 hours · 7 days · 30 days · all time) and, for the super-admin, *Company*. They are query parameters of the same `GET /api/audit` (`role`, `kind`, `period`, `companyId`); a company admin's company always applies.
- **Export to Excel (super-admin only):** `GET /api/super/audit/export` with the same filters returns **every** matching row (up to 10,000, with its company's name); the browser builds the `.xlsx` (sheet *Audit log* and a *Filters* sheet noting what was applied). The export itself is written to the log (`audit.exported`) — and is not in its own file.

### 15f. Super-admin — 👑 (`/super/*`, amber accent, reached only through the hidden gate)
- **Overview:** waiting-requests banner, tiles (active / waiting / disabled companies, published jobs), people by role — counts only. Since 2026-10-11 every tile is a link with its filter (active → `/super/companies?status=active`, waiting → `/super/requests`, disabled → `?status=disabled`, jobs / recruiters / admins → `/super/companies`); **Candidates** stays plain — the super-admin never browses candidates. The AI, Email and Health tiles scroll to the section behind them.
- **Profile (`/super/profile`, 2026-10-11):** read-only — name, email, role, when the email was verified and the account made. Reached from the top-bar name menu (*View profile*); the super-admin has no password to change.
- **Requests:** company registrations (with the company profile) and name/website/LinkedIn changes (from → to), with flags; approve / reject with a reason. Oldest first.
- **Companies:** cards with status, website, industry · size · city, admin, recruiter and job counts; Disable (reason, emailed) / Enable; search + status filter.
- **Industries:** add, rename, hide/offer again. **Pipeline templates:** global templates (stages one per line, exam stages as checkboxes, live preview); default can't be deleted. **Notifications**.
- **AI usage** (`/super/ai`): since B15b also the key list (last 4 characters, where it is set, asked / not answered today), switch a key off or on, add a Gemini or Groq key (checked once, stored encrypted, never shown again), remove a key that was added here. **Email usage** (`/super/email`): each sending account's day and week, pause / resume, counts per kind, the emails that were not sent with their reason and "Retry now" — never a recipient. Since 2026-10-08 also **Update emails**: two switches — candidate updates, company updates — that stop that group of hiring-update emails for everyone (a confirm before switching off; codes and account emails always go; a warning banner here and on the overview while one is off; the person's own "Email me about updates" card then says HireLens has paused them). **Health check** (`/super/health`): the last test of every AI key and mail account, "Run check now"; the weekly run emails only on a shortage.
- **On the server since B8** (`/api/super/*`, `/api/templates`): approve / reject answer "already decided" if someone else (or the expiry) got there first; disabling a company signs its team out at once and emails the recruiters whose requests were waiting; enabling leaves the admin a notice. The Templates page lists **global templates only** — a company's own templates are never shown to the super-admin.

### 15c. Admin Notifications — 🛡️ Admin (`/admin/notifications`)
- **Access requests**, close requests (and withdrawals of them), capacity reached, candidate selected (final stage), jobs reassigned — only for the admin's own company.
- **Real since B8:** a recruiter asked to join · the company was approved (+ "N recruiters are waiting") · a name / website / LinkedIn change was approved or rejected · the company was enabled again. **Since B9:** jobs reassigned to a recruiter. The other hiring ones follow with B10–B11.

### 16. 404 / Not Found — 🌐 Public
- **Purpose:** graceful dead-end recovery.
- **Structure (Phase 8):** badge "Error 404", a big 404, "Page not found", the address that was typed (path only, never the query), a role-aware first button ("Go to your dashboard" when signed in, "Go home" for guests) and "Browse jobs". Around it a small slingshot game (`features/notfound/`): pull the hand back and let go, a lens flies a curved path and bursts three lost papers into pixels; "All found! It took you N seconds" with Try again. Keyboard: arrows aim, Space throws. Play only: the buttons are never covered. Compact layout on short windows; no game under reduced motion or below 640 x 480 px.
- **UX:** never a raw router error — always a way back (Rule 6).

---

## 🟧 SHOULD HAVE (clearly improves the product / demo)

### 17. Application Detail — 🧑 Candidate
- A **stepper of the job's real stages** ("Stage 2 of 5") + a dated **timeline**; rejection reason when rejected; **Withdraw** (confirm) while in an open stage. **No scores, match scores or notes.** Loading/empty/error handled.

### 18. Candidate Profile / Resume — 🧑 Candidate
- Manage profile (name, email — prefilled) + current resume (**Preview** in a new tab, **Download**, Replace). Forgiving formatting (Rule 7.6); upload progress (Rule 12). On the server since B6: a refused file shows why inline; a doubtful one asks "Upload this file anyway?"; a kept doubtful file shows its badge ("Scanned — text unreadable", "May not be a resume", "May hold several resumes") and a scan has no score.
- **AI resume score card:** after every upload/replace, "Analyzing your resume…" (labor illusion, Rule 11) → score ring 0–100 + verdict + 2–3 tips; stored with the resume; **Retry analysis** on a retryable error — an unreadable PDF is not retryable.

### 19. Recruiter Analytics — 🧑‍💼 Recruiter
- Recharts: applications per **progress bucket** (Applied / In progress / Selected / Rejected / Withdrawn — comparable across jobs with different pipelines), time per bucket, applicants per job, trend; plus **One job's pipeline** — pick a job to see its real stages. **Role-scoped** (only their data). Loading skeleton; empty; error retry. Since B12 (from the server): "Open jobs" counts published and closing jobs; "Applicants per job" shows the ten busiest jobs, never a draft; trend days are India days; the page re-reads every 60 s and when the tab gets focus back.

### 20. Org Analytics — 🛡️ Admin
- Recharts across the whole org (progress buckets, trend) + recruiter breakdown table. Loading/empty/error. Since B12 (from the server): drafts aren't counted as jobs; the closed jobs of deleted recruiters appear as one last "Former recruiters" row (not a link on the Admin Dashboard) so the rows add up to the totals; trend days are India days; the page and the Admin Dashboard re-read every 60 s and on focus.

### 21. Recruiter Notifications — 🧑‍💼 Recruiter
- Same notification pattern (new applicant, withdrawal, **capacity reached**, job closed, jobs reassigned), purple accent, achievement empty state (Rule 5).

### 22. Global Search (jobs) — 🌐/🧑
- A search surface with the "did you mean" recovery (Rule 4). Can be part of the listings page rather than a separate route.
- **Built in B13a as the command palette** (signed-in roles): Ctrl+K / ⌘K or the top bar's search button → Recent · Pages (the sidebar's own list) · Actions (*Create job*, *Add recruiter*, *Log out*, plus the open page's own actions) · Jobs (`GET /api/search/jobs?q=`, after two letters: a recruiter's own jobs → the board, an admin's company → the admin job page, a candidate's public board → the job page; none for the super-admin). Recruiters and admins also get "Find candidates matching …". Recent lives in the browser and is wiped at sign-out. Leaving a changed job form asks "Discard your changes?". The job search failing leaves pages and actions working.

---

## 🟨 MAY HAVE (nice, if time allows)

### 23. Withdraw Application — 🧑 Candidate ✅ built
- Confirm modal (Rule 6). The record is **kept** and moves to the system **Withdrawn** column (read-only for the recruiter); the recruiter is notified.

### 24. Draft Jobs — 🧑‍💼 Recruiter ✅ built
- **Save as draft** needs only a title; Publish later from the edit form.

### 25. Password Reset — 🌐 Public
- "Forgot password" (`/forgot-password`, built in B17): email + "not a robot" check → a 6-digit code by email → code + new password on the same page → back to `/login` with a notice. The page shows the same next step for every email. Live requirement checklist on the new password (Rule 7.5).

### 26. Settings — 🧑/🧑‍💼/🛡️ (per role)
- Account page (`/app/account`, `/recruiter/account`, `/admin/account`, built in B17): who you are signed in as, and Change password (current + new; other devices are signed out). Super-admin: `/super/lookups` (matching lists) and `/super/settings` (timers).

---

## 🟩 MIGHT HAVE (stretch / polish)

### 27. Interview Scheduling — 🧑‍💼 Recruiter + 🧑 Candidate
- Propose/confirm interview slots (adds real complexity — only if ahead of schedule).

### 28. AI Resume Scoring — 🧑 / 🧑‍💼 / 🛡️ ✅ built (mock)
- Replaces keyword match. General score for the candidate; match score + score filter for recruiter/admin. Mock heuristic now; Gemini in the backend phase ([architecture.md](architecture.md) §9.1).

### 29. Export (CSV) — 🧑‍💼 Recruiter / 🛡️ Admin
- Export applicants or analytics to CSV.

### 30. Public SEO Job Board — 🌐 Public
- A polished, indexable public jobs page for "real product" feel.

---

# PART 2 — DATA FLOW (real-life scenarios)

> How data actually moves. Until a domain is switched to HTTP (phases.md §3), "the server" = the
> **mock API adapter** (`client/src/lib/api/*`) returning mock data with simulated latency.
> The *shape* of the flow is identical to the real backend later — only the
> adapter's insides change (mock → `fetch`). See [architecture.md](architecture.md) §3.

### The generic path (every data interaction)
```
Page → data hook (TanStack Query) → lib/api/<x>() adapter → [mock data now | real API later] → back up the chain → UI renders the right STATE (loading/empty/error/success)
```
UI-only state (modal open, selected filter, dragged card, current mock user) lives in **Zustand**, never in the data layer.

---

### Scenario A — Candidate applies to a job (the core loop)

**Story:** Priya browses jobs, opens "Frontend Intern", uploads her resume, and applies.

1. Priya opens **Public Job Listings** → `useJobs()` → `getJobs()` → mock jobs → grid renders (skeleton while "loading").
2. She clicks a card → **Job Detail** → `getJob(id)` → the job renders. She clicks **Apply**.
3. (Logged out → she's sent to **Login/Signup** first, then returned to the job.)
4. **Apply Flow** modal: she picks a PDF. Frontend **validates type + size** before doing anything (Rule 7 / file validation).
5. Upload runs with a **progress bar** (Rule 12): a presigned-URL PUT straight to Backblaze B2 (since B6), then the server checks the file (a refusal or the "upload anyway?" question comes back here).
6. On finish → `applyToJob({ jobId, resume })` → creates an **Application** record with `stage = "applied"`. TanStack Query **optimistically** adds it so her dashboard updates instantly; rolls back + shows a human error if it fails (Rule 9).
7. Her **My Applications** / **Candidate Dashboard** now shows the application with an "Applied" badge.

**States exercised:** listings loading/empty/error; apply validation error; upload progress; success confirmation; optimistic add + rollback.

---

### Scenario B — Recruiter moves a candidate through the pipeline (Kanban)

**Story:** Recruiter Amit reviews applicants and drags Priya from "Applied" to "Screening".

1. Amit opens **Kanban Board** for "Frontend Intern" → `useJob(jobId)` + `useApplications(jobId)` → columns are built from **that job's `pipeline`** (+ Rejected / Withdrawn / Offer declined) and cards grouped by `stageId` (skeleton while loading; "No one's applied yet" empty state if none — Rule 3).
2. He **drags** Priya's card from **Applied → Screening** (`@dnd-kit/core`). `checkMove()` (`shared/pipeline.ts`) confirms it's one step forward; a two-step jump would be refused with the reason.
3. **Optimistically**, the card moves to Screening **instantly** (Rule 12) while `updateApplicationStage(appId, "screening-stage-id")` runs in the background; the adapter re-checks the same rules.
4. **This stage change is the event that fans out** (Scenario D): it creates a **Notification** for Priya (and later sends an email).
5. If the update fails → the card **rolls back** to Applied + a toast explains why (Rule 6). Never a silent wrong-state.

**States exercised:** board loading/empty/error; optimistic move + rollback; the trigger for notifications.

---

### Scenario C — Recruiter scores a candidate (evaluation)

**Story:** Amit opens Priya's card and gives her 8/10 with a note.

1. Click card → **Evaluation Panel** (modal) → shows Priya's info + resume (resume view has its own loading/error — Rule 1).
2. Amit reads the **AI match** section (score + feedback, computed once when Priya applied), enters **score = 8** and a **note** (char count — Rule 7.3) → Save → `addEvaluation({ applicationId, score, note })` creates an **Evaluation** row tagged with the current stage's id and name.
3. Success confirmation; the score can now show on the card.
4. **Priya never sees this** — evaluations are recruiter-only. Her Application Detail shows only stage/timeline (enforced by not fetching evaluations on the candidate side; on the real backend, enforced by RBAC).

---

### Scenario D — Stage change fans out to notifications (one event, two effects)

**Story:** the moment Amit moved Priya to Screening (Scenario B), Priya should hear about it.

1. The stage-change is the single trigger.
2. **Effect 1 (in-app, now):** a **Notification** row is created for Priya (`{ userId, message: "Your application for Frontend Intern moved to Screening", read: false }`). Her bell badge updates; her Notifications list shows it (achievement empty state when she clears it — Rule 5).
3. **Effect 2 (email, phases.md B15):** the same event also emails her (Gmail SMTP now; Resend once a domain is verified) — one backend event handler, two side effects. (Built in B15 — but a stage change to a middle stage or a rejection stays in-app; the email goes out for "application received" and "selected".)

**Why it matters:** this is where "Notifications" as a module lives — it has no UI of its own to *create* alerts; it's driven by events from other modules (mainly stage changes).

**As built (B8):** the list, the badge and mark-as-read run on the server (`GET /api/notifications`, `PATCH …/:id/read`, `POST …/read-all`, `POST …/unread`). Since B11 a stage change is written by the server too, so this scenario's notice is in Priya's real bell; so are the approval ones — e.g. Scenario "company signup": Rhea's bell shows the new registration, Kiran's shows the approval.

---

### Scenario E — Admin creates a recruiter (the second way in)

**Story:** Admin Neha onboards a new recruiter, Raj.

1. Neha opens **User Management** (🛡️ Admin only — a candidate/recruiter can't even reach this route; frontend `RoleRoute` blocks it, backend RBAC enforces it for real later).
2. She opens **Recruiters → Create recruiter** → `createRecruiter(nehaId, { name, email, designation, phone })` → a **User** with `role = "recruiter"`, `status = "invited"`, `companyId` = **Neha's company** is created and a **temporary password** is returned and shown once (audit row written; Raj gets an email saying to ask Neha for it).
3. Raj logs in with it → the API answers `setup-account` and emails a code → `/setup-account`: code + his own password → **active**.
4. Later Neha can **edit** Raj, **reset his password** (→ setup again), **disable/enable** him, or **delete** him — if he owns any non-closed job (drafts too) she must reassign it to an **active** recruiter of her company, who is notified.

---

### Scenario F — Analytics (role-scoped aggregation)

**Story:** Amit views his numbers; Neha views the org's.

1. Amit → **Recruiter Analytics** → `getRecruiterAnalytics()` (`GET /api/analytics/recruiter`; the server reads who he is from the session) → returns **only his** aggregated data as **progress buckets** (every job's stages map to Applied / In progress / Selected / Rejected / Withdrawn, so different pipelines add up). He picks a job → `getJobPipelineAnalytics(jobId)` → counts for **that job's real stages**.
2. Neha → **Org Analytics** → `getOrgAnalytics()` → org-wide aggregates across all recruiters/jobs.
3. **Role-scoping is enforced in the query, not the UI** — a recruiter's analytics call is filtered to their own id; the frontend never fetches everything and hides rows. (Since B12 this is a `WHERE` on the session's company and recruiter in every SQL query — `server/src/services/analytics.ts`.)

---

### Scenario G — Recruiter imports exam results

**Story:** Amit ran the online aptitude test for "Graduate Engineer Trainee" and has the exam software's Excel export.

1. On the board, the **Exam 1** column shows "0 results · 5 awaiting". He clicks **Import results** under it.
2. He drops `results.xlsx`. The file is read locally (progress bar), then `extractExamFile()` (SheetJS, lazy-loaded) returns the sheets. No OCR runs for a spreadsheet.
3. `tableFromSheet()` finds the header row; `detectMapping()` maps "Student Name", "E-mail ID", "Marks Obtained (out of 50)"… to fields. Anything unclear stays unmapped with an error — nothing is guessed.
4. `parseRows()` normalises cells; `matchRows()` matches rows to **this job's** applications only (ID → email → exact name); `checkEligibility()` applies Exam 1's rule; `resolveScore()`/`categorize()`/`passFail()` use Exam 1's own settings. `buildPreview()` shows e.g. *Detected 120 · Matched 112 · Unmatched 5 · Needs review 3*.
5. He picks the right "Aarav Kumar" for an ambiguous row, excludes a duplicate, and presses **Import 113 results**.
6. `commitExamImport()` re-checks every row and stores one attempt per row (`attempt = previous + 1`). **No card moves.** Cards in Exam 1 now show their marks/category/pass; the column summary updates; the candidate panel lists attempts.
7. The same file uploaded to another job's "Exam 1" can't touch these applications: rows are matched only within that job, and the adapter rejects any application id of another job.

---

### Data-flow rules to remember (recap)
- Server-ish data → **TanStack Query** through the **mock API adapter**; UI-only state → **Zustand**.
- Every fetch renders one of the **4 states** (loading/empty/error/success) via `<StateWrapper>`.
- **Stage change** is the pivotal event — it drives notifications (and later email), capacity notices and hire alerts.
- **Pipelines are per job.** Never assume a global stage list; use `shared/pipeline.ts`.
- **Exam import keeps concerns apart:** extraction (`client/src/lib/exam/extract.ts`/`mockOcr.ts`) → mapping (`shared/exam/columns.ts`) → normalization → matching → scoring/categorisation → preview → adapter commit. Results are keyed by stage **id**, never name; importing never moves a card.
- **Jobs never auto-close.** Capacity notifies; the recruiter requests and an admin finalizes.
- **Access control** is real only on the backend later; frontend role routing is UX. Recruiters come from **a verified signup approved by their company's admin** or from **that admin creating them**; companies come only from their admin's signup approved by a **super-admin**. Every admin read is **scoped to their company**.
- The adapter boundary means the **backend swaps in with zero page changes.**

---

### Scenario G2 — Capacity reached (notify, never close)

**Story:** "QA Engineer" has **3 vacancies**. Amit moves the third candidate into its final stage, "Hired".

1. `updateApplicationStage()` moves the card; confirmed = 3 = vacancies.
2. `syncCapacity(job)` sees the crossing and `capacityNotifiedAt` is empty → **one** `capacity-reached` notification to Amit and **his company's admin** (Neha — never another company's): "Required hiring capacity reached…". `capacityNotifiedAt` is set, so re-renders or more moves don't repeat it.
3. **The job stays published.** Amit's board shows a "capacity reached" banner; he can keep working.
4. If Amit moves a fourth candidate to Hired, the confirm warns "this puts the job over capacity (4/3)"; he can proceed. If the count later drops below 3, `capacityNotifiedAt` is cleared, so a new crossing notifies again.

### Scenario H — Two-step manual close (with over-capacity choice)

**Story:** "Backend Engineer" has 2 vacancies and 3 confirmed. Amit is done hiring.

1. Amit clicks **Close** → confirm → `requestJobClose(jobId, amitId)` → status **closing**. The job leaves the public board, new applications are refused, the board stays workable. The company's admin (Neha) gets `close-requested`. (He could still **Withdraw close request** → back to published; she gets `close-cancelled`.)
2. Neha sees it under **Needs your attention** → `/admin/jobs/:id` → **Finalize close**.
3. Because 3 > 2 the modal **requires a choice**: *Keep all 3* or *Pick exactly 2*. She filters by match score, ticks two, confirms → `finalizeJobClose(jobId, nehaId, { mode: "select", keepIds })`.
4. Result: the unpicked confirmed candidate → Rejected, reason "The position has been filled."; everyone still in an open stage → Rejected, "This position has been closed."; each is notified (`job-closed`); Amit is notified; status **closed**, the board becomes read-only. *(Since B15 the closing report — counts only — is emailed to the company's admin and the job's owner.)*

### Scenario I — AI resume scoring (real since B13: Gemini, Groq as backup)

1. **General score:** Priya uploads/replaces her resume on **Profile** → `updateResume()` → the server asks the AI about a **new** file once (is it a resume, 0–100, 2–3 tips) → the card shows "Analyzing…" then the score and tips. Stored on the resume (`generalScore`, `generalFeedback`, `scoredAt`). The same file again reuses the stored score. When the AI can't be asked (keys resting, the day's budget, her 5 files a day) the file is stored unscored and the card offers **Analyze resume**; the nightly retry also fills it in.
2. **Not a resume:** a file is refused and deleted only when the rule check **and** the AI both say it isn't a resume. If only one doubts it, it is kept with the "not a resume" badge.
3. **Signup:** nothing is analysed for a guest. The resume uploaded in the wizard is scored in the background once the email is verified; if rules and AI both reject it, the file is removed and she gets a notice asking for her resume.
4. **Match score:** when she applies, the server asks the AI **once**, before saving (she waits a few seconds, at most 12): score, feedback and — for the recruiter — a short summary, strengths and gaps, stored on the application. A busy AI never blocks the application: it is saved unscored and the nightly retry fills it in.
5. Amit sees the pill on her card, filters the board to "80–100", and reads the feedback, summary, strengths and gaps in the Evaluation panel. **Priya never sees any of it** — `getMyApplications()` / `getApplication()` strip the fields.
6. The super-admin's **AI usage** page (`/super/ai`) shows the day's calls, each key by position, what waits for the retry, and sets the two limits — see [architecture.md](architecture.md) §9.1.

### Scenario J — Editing a pipeline that already has candidates

1. Amit edits "Frontend Intern" (Standard) and removes **Screening**, which holds 2 candidates.
2. On save, `occupiedRemovedStages()` finds them → *Move candidates before removing* dialog → he picks **Applied** (only open stages of the new pipeline are offered).
3. `updateJob(jobId, input, { screeningId: "applied" })` saves the new pipeline, moves both applications, adds a timeline event and notifies both candidates. Renaming or reordering never touches applications, because stage ids are stable.

---

### Scenario K — A new company comes onto HireLens

**Story:** Kiran owns *Loomcraft Textiles* in Surat and wants to hire.

1. `/signup` → **I run a company** → the company wizard → `registerCompany(...)`: the website `loomcraft.in` is free, the email is free → pending admin + pending company + an *unverified* `company-registration` request (flags computed) + a code email.
2. `/verify-email` → `verifyEmail()` → request **pending** (5-day clock); every super-admin gets a notification + email; Kiran sees "your company is in the review queue". Logging in now says so too.
3. Rhea (super-admin) draws the circle on `/login`, enters the passphrase → `/super/requests` → reads the profile and flags → **Approve** → company + Kiran **active**, email to Kiran, audit row.
4. Kiran logs in → `/admin` (empty dashboard, "Create recruiter" / share the recruiter signup).

### Scenario L — A recruiter joins their company

**Story:** Raj works in Loomcraft's HR team.

1. `/signup/recruiter` → types website `careers.loomcraft.in` → `requestRecruiterAccess()` → **matched by website** to Loomcraft (name typed as "Loomcraft" also fine) → pending recruiter + unverified request + code.
2. Code → request pending → **only Kiran** is notified (Neha at HireLens Labs sees nothing).
3. Kiran → Recruiters → **Access requests (1)** → no warnings → Approve → Raj can log in and post jobs; every job he posts has `companyId` = Loomcraft.

### Scenario M — Someone poses as a colleague

**Story:** a stranger signs up as "Amit Verma" with `amit.verma.hiring@gmail.com`, Amit's real mobile and the website `hirelens-careers.com` (seed request `req-4`).

1. Matching: the website doesn't match; the name "HireLens Labs Pvt Ltd" matches exactly one company → **matched by name**.
2. Flags: ⚠ found by name only · ⚠ website differs · ⚠ same name as Amit Verma · ⚠ same mobile as Amit Verma · ℹ Gmail · ℹ personal LinkedIn.
3. Neha sees the red flags on the card; the Approve confirm repeats them; she **rejects** with a reason. The stranger is emailed the reason and can't retry for 24 h. The real Amit is untouched; everything is in the audit log.

### Scenario N — HireLens disables a company

1. Rhea → `/super/companies` → *Threadline Apparel* → Disable (reason required, emailed to Ritu).
2. Its jobs vanish from `/jobs`; applying is refused; Ritu's and Sanjay's sessions end (`company-disabled`) and login explains why; its open recruiter requests expire. Candidates still see their applications.
3. Enable → everything is back.

---

### Scenario O — Search by meaning (B13b)

1. **Stored once:** Amit publishes "QA Engineer" → after the answer the server sends the job's text to Gemini's embedding model **once** and stores the numbers (`Embedding`, kind `job`). Tanvi uploads her resume → its text is stored the same way (kind `resume`), once per file. A scan has no text: it is remembered as "nothing to read", and her application is found through the summary the AI wrote at apply.
2. **A search:** Amit types "tests software for bugs" on a board and presses Enter → the words become numbers (one call; the same search again is answered from the table) → Postgres (`pgvector`) finds the applications of **that job** whose numbers are closest → Tanvi's card gets a ring, the others dim. Her resume never used those words.
3. **Words first:** typing "Tanvi" lights her card up at once, without any request. On Enter the server also looks for the typed words **in the resumes** (every word must be there, from the start of a word; for a scan: in the AI's summary and strengths) — "chess" finds the one resume that says chess, without asking the AI — and lists those before the meaning matches. On the public board the word matches stay on top and the meaning matches come after them.
4. **Find candidates:** the same search over every applicant Amit may see (his own jobs; Neha: the company's) — one row per person, marked **Name**, **Found in resume** (the exact words) or **Meaning**, in that order; a row opens the board with her panel.
5. **No AI call at all:** "Recommended for you" compares Priya's stored resume numbers with the stored job numbers; "Similar roles" compares a job with the others. Neither shows a score.
6. **When the AI can't be asked** (the day's embedding budget, every key resting, this person's 30 new searches an hour): the answer is by words and the screen says so on the recruiter pages. Scoring is not touched — search has its own budget and its own key states ([architecture.md](architecture.md) §9.1c).

---

# PART 3 — DEVIATIONS FROM UML

The UML set in `Resources/UML` (use case, activity, sequence and class diagrams, 2026-09-20) is the reference design. The `.drawio` files are **not** edited; the build deliberately differs from them here:

| # | UML says | Built | Why |
|---|---|---|---|
| 1 | Fixed stages Applied → Screening → Interview → Offer → Hired, plus Rejected/Withdrawn | **Per-job pipelines**: templates (rows of a PipelineTemplate table — global incl. non-IT ones like *Walk-in / Store staff*, plus each company's own) or custom stages; Applied locked first; final stage locked last (renamable); Rejected / Withdrawn / Offer declined are system columns | Different roles and industries hire differently |
| 2 | **Auto-Close Job** `<<extend>>` Move Application Stage `[all vacancies filled]`; hiring blocked once vacancies are filled | **No automatic close.** Reaching vacancies sends one "capacity reached" notice to the owner + the company's admin; moves over capacity are allowed after a warning confirm | Closing must always be a human decision |
| 3 | Recruiter's Close Job includes Auto-Reject + Notify; Offers stay pending | **Two-step close**: the recruiter *requests* (status `closing`), the company admin *finalizes* (auto-reject open applicants, notify). Over capacity → keep all or keep exactly `vacancies`. Admins can also close directly | Admin oversight of every close |
| 4 | Job lifecycle: Publish, Unpublish, Reopen, Delete `[no applicants]` | Only Save as draft / Publish / Close. No unpublish, reopen or delete | Fewer states; "closed" is final |
| 5 | Move rule: one step ±, Reject from anywhere, **Hired**/Rejected/Withdrawn final | Same rule, on each job's own order; a final-stage card can only go to **Offer declined** (frees the seat). Moves into final/Rejected/Offer declined need a confirm, then a 10-second **Undo** before anything is saved or sent | Offers get turned down in real life |
| 6 | Candidate notified on stage change | Same, plus candidates moved because a stage was removed, and applicants rejected at close (with a reason) | Follows #1 and #3 |
| 7 | Resume scoring not modelled | **AI scoring**: a general score (candidate-visible) and a per-application match score (recruiter/admin only) with a score filter | New requirement |
| 8 | Guest diagram: no public recruiter signup; admin creates recruiters | **Company-aware recruiter signup** *and* admin creation: a signup is matched to an active or pending company (website → name → LinkedIn page; no match = refused), verified by an email code and approved by **that company's admin**, with impersonation flags; an admin-created recruiter verifies their email and sets their own password at first login | Companies bring their own team; the admin stays in control |
| 9 | Email verification before login; no demo accounts | **Email verification built** (6-digit code, 10 min, 5 tries, resend after 60 s) for every account; the code arrives by real email since B7 (Gmail SMTP; at most 5 codes an hour to one inbox). **No demo logins:** the 1-click buttons and the role switcher were removed when login moved to the server (B5) — the dev database's demo accounts log in by typing their password; never one for the super-admin | S1 — stops email squatting |
| 10 | Save Job, Schedule Interview, Email Candidate, Export, Change Password, Delete Account | **Change Password built in B17** (with forgot password by email code); the others are not built | Out of this phase's scope |
| 11 | Notifications in-app only | In-app everywhere; signup emails are real since B7 (Gmail SMTP, branded HTML); approval, rejection and company-disabled emails since B8; hiring-event emails since B15 (a candidate's receipt and selection, close requested, capacity reached, the closing report) | Approvals need email: the applicant can't log in yet |
| 12 | No exams and no result import | **Exam stage type** with per-stage config; Excel/CSV import with mapping, matching (ID → email → name), preview and confirm; attempts kept; nothing auto-moves. Since B14 results are stored on the server and a PDF is really read (its own text, OCR for a scan) | Campus/exam hiring |
| 13 | Delete recruiter reassigns active jobs; disable not modelled | Disabling **or** deleting a recruiter is blocked until every non-closed job (published, closing **and draft**) is reassigned to another **active recruiter of the same company** | Nothing is left with someone who can't log in |
| 14 | One organisation; one seeded admin | **Multi-company platform** for companies of any field: each company has exactly one admin (CEO/owner) who registers it publicly (`/signup/company`, one company per website); every admin read/write is scoped to their company; candidates are global | HireLens serves many companies |
| 15 | No platform-owner role | **Super-admin** (seeded 4th role): reviews company registrations and name/website/LinkedIn changes, disables/enables companies, manages industries and global templates, reads the full audit log — never a company's candidates. Logs in only through a hidden gesture gate on `/login` | Governance without data access |
| 16 | No audit trail | **Audit log** of approvals, rejections, account and company changes (company admin: own company; super-admin: all) | S16 accountability |

---

## Appendix: loading, empty and error map of every screen (UI polish Phase 3)

Legend. Skeleton = the shape shown after the 200 ms grace period (kept 400 ms minimum). Every section below is a `StateWrapper` (loading / empty / error with **Retry = refetch of that query**, content inside its own ErrorBoundary) unless marked "none". Empty states exist for every list; error text comes from `humanizeError`.

**App shell and layouts (every signed-in / public page)**

| Place | Data | Skeleton | Empty | Error |
|---|---|---|---|---|
| Role layouts (`AppShell`) page area | page code (`Suspense`) | `SkeletonTiles` + `SkeletonRows` | n/a | ErrorBoundary "this page" (reset on route change; chunk errors offer Reload) |
| `PublicAppLayout` page area | page code | `SkeletonGrid` | n/a | same |
| `MarketingLayout` | page code | blank `min-h-[60vh]` | n/a | page boundary |
| Full-page route / layout fetch (`RouteLoading`) | code | dark void, no spinner (Rule 10) | n/a | top boundary, full-page Reload |
| Notification bell panel | `useNotifications` | rows | "all caught up" | ErrorState + Retry |
| Command palette | `useSearch` (own budget) | none (list fills) | "No results" | message in list, never blocks |
| Offline | `onlineManager` | n/a | n/a | **OfflineBanner** (all pages, top centre) |
| Session check at start | `getSession` (3 quiet retries) | none | n/a | `ServerUnreachable` full page |

**Public + auth**

| Route | Section | Data hook | Skeleton | Empty | Error |
|---|---|---|---|---|---|
| `/` landing | all | none (static) | none | n/a | top boundary |
| `/jobs` | job grid, locations | `useJobs`, `useJobLocations` | `SkeletonGrid` | no jobs / no results (clear filters) | ErrorState + Retry |
| `/jobs/:id` | job, similar jobs, my applications | `useJob`, `useSimilarJobs`, `useMyApplications` | `Skeleton` blocks + `SkeletonText` | not found | ErrorState + Retry per section |
| `/about` `/contact` `/help` `/terms` `/privacy` | static | none | none | n/a | boundary |
| `/email/:token` | email web view | `useEmailView` | `Skeleton` blocks | link expired | ErrorState |
| `/login` `/signup*` `/forgot-password` `/setup-account` | forms | none (verify-email: `useQuery`) | none | n/a | inline field + banner errors (Phase 4 reworks) |
| `*` 404 | none | none | n/a | n/a | n/a |

**Candidate**

| Route | Section | Data hook | Skeleton | Empty | Error |
|---|---|---|---|---|---|
| `/app` | summary tiles, recent applications, recommended jobs | `useMyApplications`, `useRecommendedJobs` | `SkeletonTiles`, `SkeletonRows`, `SkeletonGrid` | per section | per section |
| `/app/applications` | list | `useMyApplications` | **`SkeletonTable`** | no applications yet | ErrorState + Retry |
| `/app/applications/:id` | application, job | `useApplication`, `useJob` | `Skeleton` + `SkeletonText` | not found | ErrorState |
| `/app/profile` | form + resume + photo | `useProfile` | form skeleton (two columns) | n/a | ErrorState; **draft `profile`** |
| `/app/notifications` | list | `useNotifications` | `SkeletonRows` | all caught up | ErrorState |
| `/app/account` | forms | session store | none | n/a | inline |

**Recruiter**

| Route | Section | Data hook | Skeleton | Empty | Error |
|---|---|---|---|---|---|
| `/recruiter` | Open jobs tile | `useRecruiterJobs` | `SkeletonKpi` | n/a | compact error + Retry (**own**) |
| | applicant tiles (3) | `useRecruiterApplications` | 3 x `SkeletonKpi` | n/a | compact error spanning 3 columns + Retry (**own**) |
| | your jobs list | `useRecruiterJobs` | `SkeletonRows` | post your first job | ErrorState + Retry |
| `/recruiter/jobs` | table + cards | `useRecruiterJobs`, `useRecruiterApplications` | **`SkeletonTable`** | no jobs / no results | ErrorState; counts "unknown" if applications fail (CL-005) |
| `/recruiter/jobs/new`, `/:id/edit` | form (edit: job + applicants + results + templates) | `useJob`, `useApplications`, `useExamResults`, `usePipelineTemplates` | form skeleton | n/a | ErrorState; Retry only the failed query; **draft `job:new` / `job:<id>`** (pipeline kept for new jobs only) |
| `/recruiter/jobs/:id/board` | board | `useJob`, `useApplications`, `useExamResults` | **`SkeletonKanban`** | per column | ErrorState; board in its own ErrorBoundary; evaluation panel drafts per candidate |
| `/recruiter/candidates` | results | `useCandidateSearch` | **`SkeletonTable`** | no results / prompt | ErrorState |
| `/recruiter/analytics` | overview (tiles + 4 charts) | `useRecruiterAnalytics` | tiles + **`SkeletonChart`** | not enough data yet | ErrorState + Retry (**own**) |
| | one job's pipeline | `useRecruiterJobs`, `useJobPipelineAnalytics` | **`SkeletonChart`** | no jobs | Retry only what failed (**own**, no longer nested in the overview) |
| `/recruiter/notifications`, `/account` | as candidate | | | | |

**Admin**

| Route | Section | Data hook | Skeleton | Empty | Error |
|---|---|---|---|---|---|
| `/admin` | KPIs, jobs, pending requests | `useOrgAnalytics`, `useAllJobs`, `useRecruiterRequests` | tiles, rows | per section | per section |
| `/admin/jobs` | table | `useAllJobs`, `useRecruiters` | **`SkeletonTable`** | none / no results | ErrorState |
| `/admin/jobs/:id` | job, applicants, results | `useJobOverview`, `useApplications`, `useExamResults` | blocks | n/a | Retry only the failed query |
| `/admin/candidates` | as recruiter | | | | |
| `/admin/recruiters`, `/:id` | requests + recruiters, detail + jobs | `useRecruiterRequests`, `useRecruiters`, `useRecruiter`, `useAllJobs` | `SkeletonGrid` / `SkeletonRows` | per section | per section |
| `/admin/users` | table | `useUsers`, `useRecruiters` | **`SkeletonTable`** | no users / results | ErrorState |
| `/admin/analytics` | tiles + charts | `useOrgAnalytics` | tiles + **`SkeletonChart`** | not enough data | ErrorState |
| `/admin/company` | form | `useMyCompany` | form blocks | n/a | ErrorState |
| `/admin/audit`, `/notifications`, `/account` | log / list / forms | `useAuditLog`, `useCompanies` | `SkeletonRows` | none | ErrorState |

**Super-admin**

| Route | Section | Data hook | Skeleton | Empty | Error |
|---|---|---|---|---|---|
| `/super` | overview | `usePlatformOverview` | `SkeletonTiles` | n/a | ErrorState |
| `/super/requests`, `/companies`, `/templates` | card grids | `useCompanyRequests`, `useCompanies`, `usePipelineTemplates` | `SkeletonGrid` | per page | ErrorState; template modal has a draft |
| `/super/industries`, `/lookups`, `/settings` | lists / settings | `useAllIndustries`, `useLookups`, `useTimerSettings` | `SkeletonRows` | per page | ErrorState |
| `/super/ai`, `/email`, `/health` | usage / email / health | `useAiUsage`, `useEmailUsage`, `useHealth` | `SkeletonTiles` | per page | ErrorState (email account Pause now shows its own loading) |
| `/super/profile`, `/audit`, `/notifications` | static / log / list | | | | |
