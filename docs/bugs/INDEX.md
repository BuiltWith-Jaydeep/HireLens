# Bug index (live test pass, 2026-11-15)

Checklist of everything tested: [TEST-PLAN.md](TEST-PLAN.md) · Improvement ideas that are not bugs: [SUGGESTIONS.md](SUGGESTIONS.md)

| ID | Title | Type | Severity | Page | Status |
|---|---|---|---|---|---|
| [BUG-001](BUG-001.md) | "a Analytics Intern", "a Admissions Counsellor" | Text / seed data | Low | /jobs, /jobs/:id | Fixed (branch fix/bugs-2026-11-15) |
| [BUG-002](BUG-002.md) | Unselected resume radio looks selected | UI | Low | Apply modal | Fixed (branch fix/bugs-2026-11-15) |
| [BUG-003](BUG-003.md) | "3-5 Year" vs "3–5 years" | Text | Low | /app/profile | Fixed (branch fix/bugs-2026-11-15) |
| [BUG-004](BUG-004.md) | "Active accounts" counts disabled and invited | Logic | Medium | /super | Fixed (branch fix/bugs-2026-11-15) |
| [BUG-005](BUG-005.md) | Red 401 console error on every logged-out page | Quality | Low | all public pages | Fixed (branch fix/bugs-2026-11-15) |
| [BUG-006](BUG-006.md) | Recruiters page says "0 draft" but a draft job exists | Logic | Low | /admin/recruiters | Fixed (branch fix/bugs-2026-11-15) |
| [BUG-007](BUG-007.md) | PDF/HTML renamed .png opens an empty photo crop window, no message | UX / validation | Low | /app/profile photo | Fixed (branch fix/bugs-2026-11-15) |
| [BUG-008](BUG-008.md) | 12000×12000 photo opens with no pixel limit | Validation / perf | Low | /app/profile photo | Fixed (branch fix/bugs-2026-11-15) |
| BUG-009 | Contact Sheet "Id" column showed random database ids (and one hand-made `contact-1`) | Data / consistency | Low | Google Sheet "Messages" | Fixed: column is now "No." (running number) |

## Questions for the owner (not counted as bugs)
- **Q-001 Recommended jobs empty.** Parth (QA Engineer, 7 skills, resume and job embeddings stored) sees "No close matches right now". The API answers `reason: "none"`. Needs a second candidate to know if it is the data or the threshold.
- **Q-002 Old notices keep the old name.** After renaming Parth to Parthiv, old recruiter notices still read "Parth Naik applied to…". The toast says "Your name now shows everywhere". Owner decides whether stored notice text should be rewritten.
- **Q-003 Seed contradictions.** Intern job asks for "2+ years of experience (freshers welcome)"; delivery job asks for "3+ years".
- **Q-005 Apply waits 11 s.** After clicking Submit the candidate waits about 11 s for the AI score before the success screen appears. Matches your "apply waits" decision; a progress hint would help.
- **Q-006 Company profile "Founded".** The form accepted 1800 and saved it; 3000 was blocked in the form. The server only checks "whole number" (`shared/validation/platform.ts:47`), so a script could save any year. Owner decides the allowed range (for example 1900 to this year). Restored to 2018 after testing.
- **Q-007 "Recruiters 4" in company analytics** counts the disabled (Farhan) and invited (Rajesh) recruiters, with zero rows, as the super-admin card does in BUG-004.
- **Q-008 Emails to `.example` addresses are logged as `sent`.** The test-logins file says they would fail; the sender accepts them and the bounce comes later to the sending inbox.
- **Q-009 Recruiter email domain.** A company admin can create a recruiter with any email, for example `someone@othercompany.example` at Pixelcraft, with no warning. Fine if admins may invite outsiders such as contractors; owner decides whether to warn.
- **Q-004 Exam re-import ranks.** New attempts get no rank (rank comes only from the file), while the old attempt's rank stays. Fine if ranks are file-only; confusing if recruiters read them as live.
