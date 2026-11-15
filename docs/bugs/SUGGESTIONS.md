# Suggestions (not bugs): live test pass, 2026-11-15

Ideas that came up while testing. Nothing here is broken; each one would make the product clearer, faster or more consistent. Impact: **H** high, **M** medium, **L** small. Related bug or question in the last column.

| ID | Where | Suggestion | Why | Impact | Related |
|---|---|---|---|---|---|
| S-001 | Apply window | Show a "Reading your resume…" message or steps during the 11 s wait after Submit | The button only says "Submitting…" and people click again or leave | M | Q-005 |
| S-002 | Account rename | Either rewrite stored notice text after a rename or change the toast "Your name now shows everywhere" | Old recruiter notices still show the old name | M | Q-002 |
| S-003 | Dashboards | Use one counting rule for "active people / recruiters / drafts" in super-admin, company analytics and the Recruiters cards | Three screens count differently | M | BUG-004, BUG-006, Q-007 |
| S-004 | Candidate dashboard | When "Recommended for you" is empty, say why (for example "Apply to a few jobs first") or fall back to the newest jobs in the candidate's field | A QA candidate sees "No close matches" next to 25 open jobs | M | Q-001 |
| S-005 | Resume replace | Check the file (type, size, empty) before the "Replace your resume?" dialog | A JPEG renamed .pdf gets the confirmation and a progress bar, then fails | L | none |
| S-006 | Apply window | Show a skeleton while the profile resume loads | The window first shows the upload box, then jumps to the two choices (about 0.2 s, longer on a slow reply) | L | none |
| S-007 | Evaluation panel | Disable Save until the note has 10+ characters, or show the message under the box | Today the button looks ready and a toast refuses | L | none |
| S-008 | Exam import preview | Offer "Did you mean Kavya Kale?" for a one-letter name typo (move it to Needs review) | "Kavya Kaale" is Unmatched with only a manual Assign | M | none |
| S-009 | Exam re-import | Show a rank for each new attempt, or label ranks "from the file" | Re-imported attempts show no rank while old ranks stay | L | Q-004 |
| S-010 | Super-admin reject dialog | For a company details change, replace "can apply again after the cooldown" with "can ask again" | The wording is for new-company requests | L | none |
| S-011 | Roles and pages | Add a short "What this number means" hint on dashboard tiles (Active, In progress, Confirmed) | The three roles use the words slightly differently | L | none |
| S-012 | Network | Pause the 60 s notification polling when the tab is hidden and avoid fetching the bell twice in the same minute | About 6 `/api/notifications` calls were seen in one minute on a list page | L | none |
| S-013 | Job list | Prefetch job details only on hover or intent, not for jobs far down the page | `/jobs` fired `GET /api/jobs/job-0xx` for several jobs the visitor never opened | L | none |
| S-014 | Photos | Add cache headers to the redirect or serve the photo from a short-lived cache | A profile photo took about 850 ms every page load | L | none |
| S-015 | Public pages | Return `200 {user:null}` (or skip the probe) when signed out to remove the red console error | Scores 100 in Lighthouse Best Practices | L | BUG-005 |
| S-016 | Site files | Add a simple `llms.txt` and an agent-discovery manifest, or ignore the two agentic Lighthouse checks | The checks fail on all four pages; no effect on visitors | L | none |
| S-017 | Company profile | Limit "Founded" on the server (1900 to this year) | Form accepted 1800 and the server only checks "whole number" | L | Q-006 |
| S-018 | Test documents | Update `Resources/Test Logins` (emails to `.example` are logged `sent`, not failed) | The note will mislead the next tester | L | Q-008 |
| S-019 | Test documents | Regenerate the exam test files in `Testing Docs/OCR test` for the current demo data | They point at job-8 "Graduate Engineer Trainee", which does not exist in production | M | none |
| S-020 | Demo data | Add the missing "received" notice for Parth's Data Engineer application; fix "2+ years (freshers welcome)" for the intern job | Notice list is one short and the text contradicts itself | L | BUG-001 |
| S-021 | Profile page | Show the experience wording "Fresher, 1–2 years, 3–5 years, 5+ years" everywhere | Same value reads two ways | L | BUG-003 |
| S-026 | Job search | Improve "Did you mean" for swapped or missing letters ("nusre" and "analyts" give no suggestion; "enginer", "developr", "nurce", "desiner" do) | Some typos still end on an empty list | M | none |
| S-027 | Pipeline | When a recruiter moves a candidate back a stage, send a clearer notice ("Your application moved back to Applied") or none | The candidate gets "moved to Applied" after "moved to Technical Interview" | L | none |
| S-028 | Super-admin notices | Mark a "company asked to change its website" or "waiting for review" notice as read when the request is decided | After approving and rejecting, both stayed Unread and "View" opens an empty queue | L | none |
| S-029 | Search API | Replace raw validation text such as "Too small: expected number to be >=1" (for `page=0`) with a plain message | Only seen through the API; reads like a developer error | L | none |
| S-023 | Photo upload | Show a preview thumbnail and the image size ("2000 × 2000, 340 KB") inside the crop window | Helps people see why a file is refused or too large | L | BUG-007, BUG-008 |
| S-024 | Resume upload | Show the file's page count and size next to the filename before Submit | The 5 MB / 5 page limits are only visible in small print | L | none |
| S-025 | Prompt-injection defence | Show recruiters a small "This resume talks to the AI" badge on the card, not only in the review panel | The flag (`addressesAi`) exists in the database; recruiters should notice it | M | none |
| S-022 | Apply window | Make the unselected radio an empty ring | Easy to misread which option is chosen | L | BUG-002 |
