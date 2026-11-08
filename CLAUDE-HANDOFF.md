# HireLens — handoff from the cloud session to local Claude Code

Read this whole file first. Then read `docs/rules.md`, `docs/memory.md`, `docs/phases.md`
and `docs/ui-polish-plan.md` before touching anything. Do not assume: if a fact is not in
the repo, a command output or this file, say `NOT VERIFIED` and ask the owner.

## How to behave (the owner's standing preferences)
- Act like a strict, honest human expert. Do not flatter. If an idea is weak, risky or
  broken, say so and suggest a better one. Truth first.
- Do not guess or hallucinate. Say what is uncertain. Ask sharp questions instead of assuming.
- Keep answers clear, structured, actionable.
- Package manager is **bun** only. Three projects: `client/`, `server/`, `shared/`, each with its own `bun.lock`.

## Project in one paragraph
HireLens: React 19 + Vite + Tailwind client, Express + Prisma server on Neon Postgres,
deployed on Vercel (project `hire-lens`, live at https://hire-lens-wheat.vercel.app).
Repo: `BuiltWith-Jaydeep/HireLens` (private, GitHub **Free** plan, personal account, will NOT go public).
Owner is the only developer. Branches `harshil` and `het` are old: ignore them, never delete them.

## Hard safety rules
1. Never print secret values (keys, passwords, `DATABASE_URL`, tokens). Say only "set" / "not set".
2. Never run `bun test` in `server/` unless `TEST_DATABASE_URL` points to the Neon **test** branch.
   Those tests wipe and re-seed the database. Print the branch name (not the URL) and ask first.
3. Never run the demo seed or a reset script against production (only `db:seed:base` is allowed there).
4. Do not create a PR, merge, push to `main`, or write to Vercel / Neon production without the owner saying so for that action.
5. Another Claude Code session (same account) is doing **Phase 1 of `docs/ui-polish-plan.md`**.
   Stay out of `client/` UI files and lockfiles until the owner says it is done, or you will cause conflicts.

## What is already done (branch `claude/affectionate-keller-goibd1`, pushed, no PR)
- `.github/workflows/ci.yml`: added final job **CI result** (`needs: [check, prisma]`, `if: always()`)
  so branch protection needs only one check name.
- `.github/workflows/audit.yml`: weekly + manual `bun audit --audit-level=high` for client/server/shared (not on PRs on purpose).
- `.github/dependabot.yml`: weekly, grouped minor/patch, 5-day cooldown, bun x3 + github-actions.
- `.github/pull_request_template.md`, `.github/ISSUE_TEMPLATE/*`, `SECURITY.md`.
- None of it was run on GitHub yet; YAML was only parsed locally.

## Findings
- `bun audit` today: client 19 vulns (12 high), server 17 (4 high), shared 1 (high). Zod < 4.6.6 is the high one in all three.
  Not fixed yet: waits until the UI-polish session finishes (lockfile conflicts). The first weekly audit run will fail until then; that is correct.
- Server DB tests are not in CI (they wipe the DB). `server/test/helpers/env.ts` refuses to run if the TEST_* URLs equal the main URLs.
  Owner chose NOT to add them to CI for now.
- `docs/phases.md` says branch protection on `main` is not set.

## Still to do
1. **Owner, in the GitHub UI:** Settings → Branches/Rules → rule for `main`: require a pull request, require status check **CI result** only.
   (Check name appears only after one CI run on a PR.) Cloud session could not do it: the integration returns 403 and its `gh` token is invalid.
2. **Enable Dependabot alerts** (Security and quality → Enable). May depend on the dependency graph, which needs Pro or public: unverified on Free.
3. **Vercel (next big task):** make maximum use of the free (Hobby) tier. Not started. Plan:
   - Verify the real project settings (root directory should be repo root, build `node scripts/vercel-build.mjs`) instead of trusting docs.
   - Preview deployments per PR, deploy-only-after-CI, cron limits (sweep `0 20 * * *` UTC), function limits (`maxDuration: 300`, region `sin1`), build minutes, Web Analytics, firewall.
   - Read-only first. Ask before every write. Never read env values, only names.
   - Cloud session had the Vercel connector but it still needed a team-access approval for team `cppraja5722-gmailcoms-projects`. Locally use `vercel` CLI with `--project hire-lens` from a folder outside the repo (the repo is not `vercel link`ed).
4. After UI-polish Phase 1 is done: bump Zod and the other vulnerable packages, re-run `bun audit`, run CI.
5. Open question to the owner: whether to add a SECURITY.md contact email; whether to add a manual-trigger server-DB-test workflow later (needs a separate Neon CI branch + Actions secrets).

## Useful commands
```bash
cd client && bun run typecheck && bun run lint && bun run test
cd server && bun run typecheck && bun run lint
node scripts/vercel-build.mjs          # same build Vercel runs
cd client && bun audit --audit-level=high
```
`shared/` has a known pre-existing `tsc` failure (`company/normalize.ts:48`), left out of CI on purpose.

## Git conventions
- Develop on a branch, commit with clear messages, push; PRs only when the owner asks. Work so far lives on `claude/affectionate-keller-goibd1`.
