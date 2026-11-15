# HireLens full system test: master checklist

Started 2026-11-15 on the live site (https://hire-lens-wheat.vercel.app) and Neon **production** branch, in the owner's own Chrome. Build under test: `main` at `9c1f32d`.
Owner approved writes on production. Rows created by testing are listed in the "Test data left behind" section so they can be cleaned.

**Legend:** `[x]` checked, works · `[!]` bug found (see BUG id) · `[?]` needs a decision · `[ ]` not tested yet · `[~]` partly tested

Every action is followed by a database check (Neon SQL) and, for files, a Backblaze B2 check.

---

## P0 Setup and baseline
- [x] Latest `main` pulled (`9c1f32d`); working tree clean
- [x] Test logins read (Resources/Test Logins), Resources folder read
- [x] Row counts of all 31 tables saved before testing (Application 593, User 162, Notification 1564, StageEvent 1494, ExamResult 61, Resume 134, Upload 0)
- [x] Live site loads in the owner's Chrome with no Cloudflare block on pages
- [x] Backblaze B2 read-only listing done (bucket `hirelens-resume`, prefix `prod/`): 134 resumes = `Resume` rows, 100 photos = `photoKey` rows, 12 logos = 12 companies, 7 exam files = 7 `ExamImport` rows with a file (closed job-022 has none by design). `dev/` holds a separate copy; `test/` is empty
- [x] Four Chrome profiles connected, one per role: Browser 4 candidate, Browser 3 recruiter (Amit), Browser 2 company admin (Neha), Browser 1 super-admin

## P1 Public site (logged out)
- [~] Landing page: intro, hero, role stories, footer, links
- [x] Job search and filters (public API): "nurse", "nurs", "react" find the right job; location Pune = 3, Mumbai + full-time = 5, internship 1, contract 1; page 2 has 1, page 3 empty (200), page 0 or -1 refused (400), `pageSize=1000` capped at 24; SQL quote and `<script>` text return no results and are not reflected; typo suggestions for "enginer", "developr", "nurce", "desiner" (S-026 for the misses)
- [~] /jobs list: count matches DB (25 published, 24 on page 1) [x]; filters, search, pagination [ ]; text grammar [!] BUG-001
- [~] /jobs/:id detail: content, salary, similar roles [x]; apply when logged out [ ]
- [ ] Company pages and logos
- [ ] /contact form (Turnstile, validation, saved in ContactMessage, Google Sheet)
- [ ] About, privacy, terms, other public pages (7 public pages)
- [ ] 404 page and the game; server-down page
- [ ] robots.txt, sitemap.xml, canonical links, link previews
- [ ] Logged-out visit to /app/* redirects to login and returns after login

## P2 Authentication
- [~] Candidate login (owner signed in) [x]; wrong password message, lockout after 5, Turnstile after 3 [ ]
- [ ] Disabled candidate refused; disabled/deleted recruiter refused; rejected recruiter refused
- [ ] Invited recruiter first login with temporary password, then forced new password
- [ ] Forgot password: code by email, wrong code, expired code, weak password
- [?] Candidate signup (throwaway `cppraja5722+hltest1@gmail.com`): steps 1–3 filled; the Cloudflare box never completed in the in-app browser, so "Create account" showed "Please wait for the 'not a robot' check above to finish". No rows were written (User, VerificationCode 0). Owner could not complete it either; not diagnosed, so not counted as a bug
- [ ] Company signup, recruiter join request, approval and rejection
- [ ] Super-admin hidden gate (owner types passphrase)
- [ ] Sign out: back button shows no private page; cookie cleared; other tab logged out
- [ ] Remember me

## P3 Candidate
- [x] Dashboard counts match DB (3 submitted, 2 active, 2 in progress, 0 selected)
- [?] Recommended for you shows "No close matches" for Parth although resume and job embeddings exist (BUG-004 candidate, needs a second candidate to confirm)
- [x] Applications list and detail: dates (India time), stage timeline, cover note, resume name and size match DB
- [x] Notifications list matches DB; mark read
- [~] Profile page content matches DB; edit and save [ ]; label text [!] BUG-003
- [x] Apply to a job: modal, cover note counter, submit, success screen
- [x] DB after apply: Application row, profile snapshot, AI match score and feedback, StageEvent, candidate notification, recruiter notification
- [x] Apply twice to the same job refused (409 "You have already applied"); job page button shows "Already applied" (disabled)
- [x] Withdraw: confirm dialog says withdrawing is final; DB `outcome=withdrawn`, StageEvent "withdrawn", recruiter notice; re-apply refused (409); dashboard counts stay right (4 total, 2 active)
- [x] Rename on Account page: DB `name`, `firstName` updated at once; header updates at once; recruiter's board shows the new name; old notices keep the old name (Q-002)
- [x] Apply writes 11 s from click to confirmation (AI scoring) - by design, see Q-005
- [x] Second apply (job-001, Amit's job): recruiter bell went 5 → 6 on its own within about a minute, no refresh
- [ ] Apply with "Upload a different resume" (valid PDF)
- [ ] Apply with cover note over 300 characters
- [!] Apply modal radio buttons look reversed/ambiguous: BUG-002
- [ ] Withdraw application, then re-apply; counts and notices
- [ ] Search (Ctrl+K), search by meaning, no results, did-you-mean
- [ ] Profile: change name (Account page) and revert; check User.name, firstName, surname, headers, snapshots, recruiter views
- [ ] Profile: mobile formats (spaces, +91, letters, too short), headline limits, skills limit 20, links validation, salary
- [ ] Photo upload: PNG/JPG/WebP, over 1 MB, wrong type; remove photo; B2 object
- [x] Resume upload refusals (profile page), DB and B2 unchanged each time: JPEG renamed .pdf → "That file isn't a PDF. Export your resume as a PDF and upload it again."; empty file → "That file appears to be empty. Please choose another PDF." (before any dialog); 6.2 MB → "That file is 6.2 MB — please upload a PDF under 5 MB."; text file renamed .pdf → refused, Resume row unchanged
- [x] Resume accepted through the Apply window ("Upload a different resume", profile resume untouched): `valid-reactMid.pdf` → new Resume row (1921 bytes, score 85, found headline "Frontend Developer"), match 20 vs Data Analyst; B2 object 1921 bytes = DB size
- [x] Injection file `injection-general-score.pdf` applied to Fashion Designer: stored with `addressesAi=true`, general score 45, match 10 (scores not inflated), summary normal; B2 object 1653 bytes = DB size; Resume count 136 = B2 136
- [ ] Scanned PDF (OCR), over 5 pages, duplicate file, "not a resume" invoice, "several people" file
- [x] Photo refusals: over 1 MB ("Keep the photo under 1 MB."), SVG ("Use a PNG, JPG or WebP image."), empty ("That file appears to be empty. Please choose another image.")
- [!] Photo: PDF/HTML renamed .png opens an empty crop window without a message BUG-007; 12000×12000 opens with no pixel check BUG-008; truncated PNG (L22) decodes as 512×512 and opens
- [ ] Photo accepted cases (PNG/JPG/WebP, EXIF GPS stripping, 1 MB exactly) and remove photo; skipped to keep Parth's photo
- [ ] Change password: wrong current, weak new, mismatch, success, other devices signed out
- [ ] Email-updates switch
- [ ] Account deletion, if the product has it

## P4 Recruiter (amit.verma62@pixelcraft.example)
- [x] Dashboard tiles match SQL (52 applications, 19 in progress, 5 confirmed)
- [x] Analytics charts match SQL: buckets 11/19/5/11/2/4, 14-day trend per day, applicants per job (27/13/12)
- [x] Pipeline board counts (12 applicants, AI-match filter 0/2/10) match DB
- [x] Exam import (CSV): preview columns, matched/unmatched/invalid/absent, "adds a new attempt", import stores attempt 2 rows, ExamImport row, CSV in B2 with checksum; board stats recalculate from latest attempt
- [ ] Jobs list, drafts, create job (validation, vacancies, salary, pipeline template), edit, publish
- [x] Job board counts and AI-match filter match the data; capacity notice shows ("2/2 confirmed")
- [x] Candidate review panel: profile, AI match with strengths and gaps, "AI can be wrong" note, resume preview/download. Experience shows "3-5 Year" here too (BUG-003)
- [x] Move forward one stage: toast "They've been notified", `stageId`, StageEvent, candidate notice written; no email for a plain move (by design)
- [x] Reject with a reason: dialog explains it is final and has a 10 s undo; nothing saved during the 10 s, saved after (`outcome=rejected`, reason, StageEvent, candidate notice); candidate sees the reason and "Rejected at Technical Interview"
- [x] Evaluation: note needs 10+ characters ("Add a note of at least 10 characters so the decision is traceable"), score slider 1–10, saved with stage name and recruiter, shown in history; candidate view shows no score or note
- [x] Move forward then back (Meera Naik, job-001): both saved with StageEvents and candidate notices ("moved to Technical Interview", "moved to Applied")
- [x] Reject then click Undo inside the 10 s window: application stays in Applied, no outcome, no extra history (events still 3)
- [x] Hire into the final stage when capacity is already full (job-003, 1/1): dialog "Confirming makes it 2/1. The job stays open — when it's closed, an admin decides who stays." with a 10 s undo; Undo clicked → still in Exam, confirmed hires still 1 (warn-and-allow works)
- [ ] Drag and drop on the board (needs a mouse drag the tool cannot do reliably)
- [ ] Exam stage: import Excel/CSV/PDF scan, unmatched, needs review, excluded, invalid, re-import, results table
- [ ] Analytics charts against SQL
- [ ] Close request, closing state, locks
- [ ] Notifications and bell refresh

## P5 Company admin (neha.kapoor22@pixelcraft.example)
- [x] Company analytics match SQL: 91 applications, 8 hires, buckets 21/34/8/18/3/7, per-recruiter 53 + 38 = 91, trend 21 days; "Recruiters 4" counts disabled and invited (Q-007)
- [x] Cross-role: Parth's new application shows as 28 applicants on the admin Jobs page and 53 for Amit
- [!] Recruiters page "0 draft" for Sara while Jobs page lists her draft: BUG-006
- [x] Approve recruiter join request (Kritika): confirm dialog, toast, `User.status=active`, access request closed, EmailLog `request-approved`, AuditLog `recruiter.approved`, super-admin recruiters 25 → 26
- [x] Create recruiter: duplicate email refused ("This email is already registered on HireLens."), bad email refused ("That doesn't look like a valid email address."); valid create shows the temporary password once (Copy, "I've shared it — done"; Escape asks "You will not see this password again. Close anyway?"); DB `invited`, `tempPasswordIssuedAt`, EmailLog `recruiter-invited`, AuditLog `recruiter.created`; an email on another company's domain was accepted without a warning (Q-009)
- [x] Reset temporary password: confirm dialog, new password shown once, `tokenVersion` +1, EmailLog `password-reset`, AuditLog `recruiter.password-reset`
- [x] Disable (5 s undo toast) → DB `disabled`, `tokenVersion` +1, EmailLog `account-disabled`; Enable returns an invited person to `invited`; Delete: dialog explains jobs and notices, soft delete (`deletedAt`), AuditLog `recruiter.deleted`
- [ ] Reject a join request (no pending request left at Pixelcraft); reassign jobs on delete
- [x] Finalise a close request (Product Designer job-004): dialog says "6 applicants are still in open stages — they'll be rejected with 'This position has been closed.'"; DB: job `closed`, `closedAt`, exactly 6 auto-rejected with that reason, 7 `job-closed` notices (6 candidates + owner), AuditLog `job.closed`, emails to Sara and Neha
- [~] Company profile: edit saved, AuditLog `company.profile-updated`; "Founded" accepted 1800 (Q-006), 3000 blocked in the form; restored to 2018. Change request to super-admin [ ]
- [x] Audit log shows the other roles' actions within a minute (super-admin view)

## P6 Super-admin
- [!] Dashboard counts: companies 9/1/1, jobs 25 of 37 correct; people counts wrong BUG-004
- [x] Approve pending company (Greenfield Agro): dialog, toast, Company and admin `active`, AuditLog `company.approved`, EmailLog `request-approved`; super dashboard updated at once (active companies 9 → 10, waiting 1 → 0, admins 10 → 11)
- [x] Company details change (KartNest website): Reject needs a reason of 5+ characters (button disabled until then); after rejecting: toast, website unchanged, AuditLog `company.change-rejected`, EmailLog `company-change-decided`. Approve path [ ]
- [x] Companies list, industries (20), pipeline templates (11), timers/settings pages load and match the tables
- [x] Lookups page: 20 shared website hosts and 25 ignored company words, matching the tables; Notifications page: weekly check, 2 request notices (still Unread after being decided, S-028), 2 old failed-email notices
- [x] Timers: the 8 values on the page equal the 8 `PlatformSetting` rows; 0 and 100 refused ("Enter a number from 1 to 60."); 11 saved; restored to 10 (all 8 rows verified equal to before)
- [x] Industries: Hide saved (5 s undo), `active=false`; "Offer again" restored `active=true`
- [x] Audit export to Excel (owner approved): file `hirelens-audit-2026-11-15.xlsx` (56 KB) saved to the Desktop; sheet 1 has the header "When, Who, Role, Company, Action, What happened" and 116 rows = 117 audit rows minus the export's own `audit.exported` row; newest row is the industry change at 12:55 pm; the export wrote its own audit row
- [x] AI page: 2 calls today = 2 match scores = 2 applications made today; keys 14/14; health check 7/7 Gemini, 7/7 Groq, 1/1 mail
- [x] Email page loads (5 sent in 24 h, 0 failed)
- [ ] Audit export to Excel

## P7 Cross-cutting
- [x] Browser storage clean: localStorage has no token; no service worker; no Cache Storage; no IndexedDB
- [x] API responses are `no-store`; hashed assets `immutable`; index and robots revalidate
- [x] Lighthouse on `/`, `/jobs`, `/jobs/job-010` (mobile) and `/login` (desktop): Accessibility 100, SEO 100, Best Practices 96 on all four (only failure is the 401 console error, BUG-005); LCP 908 ms, CLS 0.01, TTFB 135 ms on `/`. Agentic checks fail on all (no `llms.txt`, no ARD manifest): optional, see suggestions
- [x] Phone-width layouts skipped at the owner's request
- [x] Live refresh: recruiter bell updates by polling (about 60 s) without a reload
- [ ] Refresh on every page keeps state or recovers cleanly
- [ ] Back/forward after sign out
- [ ] Responsive: phone width on every role
- [ ] Keyboard and accessibility basics
- [ ] Console errors on every page
- [ ] Security headers, CSP report-only violations
- [~] Network: repeated polling and duplicate requests noted [?]

## P8 Data integrity
- [x] Job counts by status match the public list
- [x] New application writes all expected rows
- [ ] Orphans: Resume rows 134 vs Upload 0 vs B2 objects
- [ ] Counts after withdraw/re-apply; counters on dashboards

---

## Bugs found
See [INDEX.md](INDEX.md).

## Test data left behind
- Application `app-rdk9nrl0t5pvyb` (Parth → Analytics Intern, job-010), withdrawn, with its StageEvent and notices.
- A second application by Parth to Frontend Developer (React) (job-001), 2026-11-15 06:11 UTC, with notices to Amit.
- Exam import `exam-test-1.csv` on job-003 (3 attempt-2 results for Hardik, Siddharth, Gaurav) and its file in B2 (`prod/exams/job-003/…`).
- Parth's name was changed to Parthiv and **reverted to Parth Naik** (checked in the database).
- Kritika Bhatt (`kritika.bhatt30@pixelcraft.example`) is now an **active recruiter** (was pending); her join request is closed. Greenfield Agro (`ramesh.yadav26@greenfield.example`) is now an **active company** (was pending). Both would need a database edit to put back, and are good extra demo data.
- Emails `request-approved` to both were logged as sent.
- Parth's application to Frontend Developer (React) (job-001) was moved to Technical Interview, evaluated 4/10 and then **rejected** with a reason; it stays rejected.
- Job-004 "Product Designer" (Pixelcraft) is now **closed**; its 6 open applicants were auto-rejected and notified (the demo's "close requested" example is used up).
- KartNest's website change request was **rejected**; they can ask again after the cooldown.
- A throwaway recruiter "Test Duplicate" (`someone@othercompany.example`) was created at Pixelcraft, reset, disabled, enabled and **deleted**; the row remains as a soft-deleted account (`deletedAt` set), with audit rows and 4 emails logged (`.example` addresses).
- Parth applied to Data Analyst (job-007) with an extra resume `valid-reactMid.pdf` (new Resume row, B2 object) and to Fashion Designer (job-011) with `injection-general-score.pdf` (new Resume row flagged `addressesAi`, B2 object). Both applications remain.
- Company profile "Founded" for Pixelcraft was set to 1800 and restored to 2018 (two audit rows remain).
