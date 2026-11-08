## What and why

<!-- One or two sentences. Link the bug id / phase item (e.g. BUG-0xx, UI polish Phase N). -->

## Changes

-

## How I checked it

- [ ] `cd client && bun run typecheck && bun run lint && bun run test`
- [ ] `cd server && bun run typecheck && bun run lint`
- [ ] Server code changed: ran `cd server && bun test` against the Neon **test** branch (CI does not run these)
- [ ] Schema changed: added a migration (CI's Prisma drift check must pass)
- [ ] UI changed: looked at it in the browser (phone width too) and checked the 4 states (loading, success, empty, error)

## Risk

<!-- Anything touching auth, uploads, emails, money, or personal data? Anything that needs an env var in Vercel? -->

## Docs

- [ ] Updated the relevant file in `docs/` (or nothing to update)
