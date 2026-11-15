# Master plan: 9 bugs, 29 suggestions, 9 open questions (2026-11-15)

Source: `INDEX.md`, `BUG-001..008`, `SUGGESTIONS.md`, `TEST-PLAN.md`, plus the Google Sheet "Messages" Id column (new, see BUG-009).
Rule for the whole batch: **no change of flow, no extras.** Anything not on this list is logged as a new BUG file and asked about first.

## Owner decisions (2026-11-15)
| Topic | Decision |
|---|---|
| Git | New branch `fix/bugs-2026-11-15` from `main`; one commit per phase; cherry-pick only the `world.ts` fix from `chore/data-wipe-and-rls`; no PR, push or merge until the owner says |
| Production data | Small stored-data fixes may be run without asking (job-010 and the Admissions job text, intern requirement text, Parth's missing notice); every change is checked before and after |
| Testing | Targeted tests per bug, suggestion and module; browser pass on localhost + Neon **dev** in a visible Chrome; one full server run at the end on the Neon test branch (branch name printed and confirmed first) |
| New problems | Logged as new BUG files and asked about before fixing |
| Counting rule | Active accounts only on super-admin and company analytics; recruiter card shows every job count; admins keep seeing drafts |
| BUG-005 | Non-sensitive session-hint cookie; skip `/auth/me` when absent; API stays 401 |
| Photo limit | 4000 px per side; unreadable file refused with a message; crop window shows thumbnail and size |
| Contact Sheet | Replace the long Id with a short running number column |
| Q-001/S-004 | Empty Recommended falls back to "Newest in your field" (no scores) |
| Q-002/S-002 | Keep old notice text; toast changes to "Your name is updated" |
| Q-004/S-009 | Label ranks "from the file" |
| Q-005/S-001 | Rotating steps after 5 s while applying |
| Q-006/S-017 | Founded 1900 to current year, server and form |
| Q-009 | Soft warning for an outside email domain, still allowed |
| Q-003/S-020 | Reword intern requirement; add Parth's missing notice |
| Suggestions | All 29, including S-016 |
| Judgment calls | S-007 message under box, Save stays enabled; S-014 short private client cache; S-024 filename + size only; S-026 edit distance in code, no migration; S-027 "moved back to Applied" |

## New: BUG-009 contact Id column (Google Sheet "Messages")
- Finding: `ContactMessage.id` uses Prisma `@default(cuid())` (`server/prisma/schema.prisma:917`), the only table that does; the rule says every new row's id comes from `newId()`. The Sheet shows these long strings. Row 4 `contact-1` was written by hand (no code or seed writes it).
- Fix: Sheet column becomes a running number ("No."); DB ids untouched (no migration). Number = count of rows already in the Sheet + 1 is fragile, so derive it from a database sequence-like count of messages created up to that one (decide in Phase 9 with a test; if not safe, use the row's position via the Sheets append response).
- Check: new contact message appears with number 5; duplicates and retries do not reuse or skip numbers; existing rows 2-4 untouched except fixing the hand-made `contact-1` if the owner wants.

## Phases
| # | Work | Items | Check |
|---|---|---|---|
| 0 | Branch, baseline: `bun run typecheck`, `lint`, client tests; read dev DB state | all | Green before change |
| 1 | Counting | BUG-004, BUG-006 (card shows draft, closing, closed together; `Recruiters.tsx:266`), Q-007, S-003, S-011 | Super dashboard 116 / 21 / 10 on today's data; Sara's card says 1 draft; disable lowers the count |
| 2 | Text and UI | BUG-001 (seed + prod rows), BUG-002 (shared radio style: Apply modal, contact form), BUG-003 (one label map, 2 tests updated), S-010, S-020, S-021, S-022 | Every vowel title reads "an"; all radios match; stored values unchanged |
| 3 | Uploads | BUG-007, BUG-008, S-005, S-023, S-024 | L13, L20, L21 refused with a message; PNG/JPG/WebP open; nothing uploaded; logo flow same messages |
| 4 | Session probe | BUG-005, S-015 | Console empty signed out; Lighthouse Best Practices 100; `/app` signed out still redirects; sign-out clears the hint |
| 5 | Apply and candidate | S-001, S-004, S-006, S-002 (toast), S-027 | Full apply run; empty Recommended fallback has no scores |
| 6 | Recruiter and admin | S-007, S-008, S-009, S-028, S-025 | Exam typo goes to Needs review; decided notices become read; badge on cards |
| 7 | Search and API | S-026, S-029 | "nusre" and "analyts" now suggest; `page=0` gives a plain message |
| 8 | Performance | S-012, S-013, S-014 | Fewer `/api/notifications` calls, none when tab hidden; no prefetch of far jobs |
| 9 | Server rules, Sheet, docs | Q-006/S-017, Q-009 warning, BUG-009, S-016 (`llms.txt` + manifest), S-018, S-019 (files in `Resources/`) | Founded 1800 refused by API; warning shows, creation still works |
| 10 | Testing | by bug, by suggestion, by module, then whole system | see below |

## Testing layers
1. **Per bug:** acceptance criteria in each BUG file, ticked one by one, in a visible Chrome window (Chrome DevTools MCP).
2. **Per suggestion:** one check per row of `SUGGESTIONS.md`.
3. **Per module:** client tests for every touched page, server tests for every touched service, typecheck, lint.
4. **Whole system:** one pass per role (candidate, recruiter, company admin, super-admin) end to end on localhost + Neon dev; one full `bun test` on the Neon test branch; a read-only smoke on production at the end.

## Standing limits
- No subagents. Short updates, report at phase ends only.
- bun only. Never print secrets. Never run the demo seed against production.
- Tests that change behaviour (e.g. `auth.session.test.ts`, `candidateDetails.test.tsx`) are updated only where the decision above changes the expected text.

## Result (2026-11-15)
- BUG-001..009 and S-001..S-029 built on branch `fix/bugs-2026-11-15`; Q-001..Q-009 answered as listed above.
- Seed fix for BUG-001 (`server/prisma/seed/rich/world.ts`) lives on the unmerged branch `chore/data-wipe-and-rls` (local commits, not pushed). Production and dev rows were fixed by hand (job-010, 025, 029, 033; intern requirement on job-005 and job-010; Parth's missing "received" notice `n-fix0123recvd`). `UX Researcher` correctly stays "a".
- Contact Sheet: header F1 is now "No."; rows 2 to 5 renumbered 1 to 4; new rows are numbered from the row Google uses.
- Already true, no change needed: S-013 (prefetch already starts only after a 100 ms hover or focus, never on touch).
- Not built: S-016's "agent-discovery manifest" (no stable standard; `llms.txt` is added). S-024 shows file name and size only (page count skipped by decision). S-019 (exam test files in `Resources/Testing Docs/OCR test`) is open: needs a decision.
- Behaviour to know: users already signed in when this ships have no `hl_in` flag, so their first page load looks signed out until they log in again (sessions last a day).
- Note: the photo crop window shows a blank picture in `bun run dev` only (React StrictMode revokes the blob URL); production is unaffected. Not changed.
- Server typecheck shows existing errors only in `src/routes/*` (zod typings); none in files touched here.
