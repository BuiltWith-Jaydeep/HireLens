# Vercel free-tier review (2026-11-08)

Read-only review of project `hire-lens` (Vercel Hobby), then the changes below.
Facts marked **NOT VERIFIED** were not confirmed from the repo, a command or the API.

## Verified state (before)
- Node 24.x project setting; function runtime `nodejs22.x`; CI uses Node 22.
- Functions: `maxDuration` 300 s, region `sin1`; one cron `0 20 * * *` (`scripts/vercel-build.mjs`).
- SSO protection on (`all_except_custom_domains`), password protection off.
- Every branch push built a preview, including docs-only and CI-file-only pushes.
- Firewall enabled. OWASP checks `gen`, `rce`, `xss`, `sqli` are active in **log** mode, the rest are off. "Block all traffic" exists and is **off**. No custom rate-limit rules.

## Changes
| # | Change | Result |
|---|---|---|
| 1 | Skip preview builds that change no app file (`scripts/vercel-ignore.sh`, `ignoreCommand` in `vercel.json`) | Done in PR #33. Builds when: production/`main`, first build of a branch, previous commit unknown, git fails, or any file under `client/ server/ shared/ scripts/ vercel.json` changed. Skips otherwise. Tested locally; skip confirmed live on the commit that added this file (see below). |
| 2 | Deploy only after CI | **Not done.** Vercel builds in parallel with CI. A "wait for the GitHub check" gate on Hobby is **NOT VERIFIED**. What is in place: the `CI result` job; once branch protection requires it, nothing reaches `main` (production) unless CI passed. Previews still build before CI finishes. |
| 3 | Production alias / "Checks Failed" staging | **Not changed.** The Phase 0 notes say one deploy was left STAGED and promoted by hand. The last three production deploys (`main`) were all READY with no staging, so no fault reproduced. Owner: if it recurs, send the deployment URL. |
| 4 | Node versions aligned | Done: project setting 24.x to 22.x. Takes effect on the next build; CI already builds with 22 (`node scripts/vercel-build.mjs`), but no Vercel build under 22 had run when this was written. |
| 5 | Web Analytics / Speed Insights | **Not done.** Free quota and whether the app's strict CSP allows the script are **NOT VERIFIED**. Owner decides in the dashboard. |
| 6 | Firewall | **Not changed.** Switching the OWASP checks from log to deny could block real traffic (job text, forms) and there is no log evidence yet. Review the firewall log for a week, then deny `sqli`/`xss`/`rce` if there are no false hits. Rate limiting stays in the app (B5/B18). |

## Owner steps still open
1. GitHub: branch protection on `main` requiring the `CI result` check (appears after the first CI run on PR #33).
2. GitHub: enable Dependabot alerts (Free-plan availability **NOT VERIFIED**).
3. After UI-polish Phase 1 merges: bump Zod and other vulnerable packages, re-run `bun audit` (client 19 / server 17 / shared 1 findings at review time).

## Verdict
The cheap, safe wins are in: fewer wasted preview builds, matching Node versions, a single required CI check, weekly audit and Dependabot. Nothing was done that could change what real users see. The two risky ideas (deny-mode firewall, deploy gating) are left until there is evidence, not guesses.
