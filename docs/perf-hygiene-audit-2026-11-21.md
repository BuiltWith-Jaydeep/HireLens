# Performance & hygiene audit — 2026-11-21

Run against `main` (after PR #62) and the live site at `hire-lens-wheat.vercel.app`.

**Headline: most of the checklist was already done.** Four of the eight items needed
no work at all. Two were fixed. Two are report-only by your choice.

| # | Item | Verdict |
| --- | --- | --- |
| 1 | Compress every image | ⚠️ Opportunity, **not done** (you chose to skip) |
| 2 | Lazy-load below the fold | ✅ **Fixed** — was mostly done already |
| 3 | Self-host fonts | ✅ **Fixed** |
| 4 | DB indexes | ✅ Already done — no change needed |
| 5 | Paginate long lists | ✅ Already done — no change needed |
| 6 | Cache repeat requests | ✅ Already done — no change needed |
| 7 | Unused / vulnerable packages | ✅ None unused · ⚠️ 11 advisories, **1 reachable** (report only) |
| 8 | Lighthouse | ✅ 100 / 100 / 100 |

---

## 1. Images — not changed

| Where | Size | Note |
| --- | --- | --- |
| `docs/assets/screenshots/*.png` (6 files) | **1.6 MB** | Repo weight only — never served to a user |
| `server/src/lib/email/heroes/*.gif` (14 files) | **2.5 MB** | Left alone deliberately: these are your B15 email heroes and look tuned to the 300/400/480 size tiers |
| `client/public/og-image.png` | **204 KB** | The only one a visitor can fetch, and only when a link is unfurled |

Nothing here is on the critical path of a page load. The og-image is the one worth
compressing some day (~204 KB → ~60 KB as WebP, but WhatsApp/Slack unfurling prefers PNG/JPEG,
so it is not a free swap). **No change made.**

## 2. Lazy-loading — fixed

Already correct where it mattered most: `Stories.tsx` and `StoriesPage.tsx` had
`loading="lazy"` **plus** `width`/`height`, which is why CLS measures 0.00.

Three genuinely below-the-fold images were missing it:

- `components/ui/Avatar.tsx` — the big one. Avatars appear in every list (users,
  candidates, companies), so most are off-screen on load.
- `pages/super/SuperCompanies.tsx` — company logos in the card grid.
- `components/landing/Team.tsx` — the team photo fallback.

Added `loading="lazy"` + `decoding="async"` to those three only. **Not** added to the
hero, nav, auth or logo images (above the fold — lazy there would *hurt* LCP), nor to
user-generated previews, which are local blobs with nothing to defer.

## 3. Fonts — fixed, and measurably worth it

`index.html` loaded Outfit and Plus Jakarta Sans from `fonts.googleapis.com`. Both are
genuinely used — the landing intro, the marketing pages (`--site-display` / `--site-body`)
and the night auth screens (`--night-*`) — so removal was not an option; self-hosting was.

The performance trace proves the cost. The Google stylesheet was **one of only three
render-blocking requests** on `/jobs`:

| Request | Blocking | Duration | Cache-Control |
| --- | --- | --- | --- |
| `assets/index-*.css` (ours) | yes | 147 ms | `public, max-age=31536000, immutable` |
| `assets/SiteNav-*.css` (ours) | yes | 145 ms | `public, max-age=31536000, immutable` |
| **`fonts.googleapis.com/css2?…`** | **yes** | **98 ms** | **`private, max-age=86400`** |

Three things were wrong with it: it blocked render, it could only be cached for a day
and `private` means no CDN caching, and it was only step one — the actual font files then
came from a *second* origin (`fonts.gstatic.com`) after that stylesheet parsed.

**Fix:** `@fontsource-variable/outfit` and `@fontsource-variable/plus-jakarta-sans`,
imported at the top of `src/index.css`. Same two families, same variable weight ranges
(400–900 and 400–800), same `font-display: swap`, latin + latin-ext.

Result: the fonts are now hashed Vite assets on our own origin with
`immutable, 1 year`, two third-party origins disappear from the critical path, and no
visitor's browser contacts Google. Lighthouse estimated **FCP/LCP saving ≈ 86 ms**.

Built output: 5 woff2 files; an English visitor downloads 2 of them (~60 KB), which is
what they were downloading from Google anyway.

## 4. Database indexes — already done

**55 `@@index` / `@@unique` declarations across 30 models.** Nothing to add.

Ten models carry none, and all ten are correct as they stand: they are small lookup or
singleton tables (`Industry`, `FreeEmailDomain`, `CompanyNameStopword`,
`SecondLevelSuffix`, `SharedHost`, `PlatformSetting`, `SuperadminGate`, `AiKey`,
`RateLimit`) where a scan beats an index, plus `Embedding`, whose vector lookups do not
use a B-tree. **No change made.**

## 5. Pagination — already done

`components/ui/Pagination.tsx` is a shared, numbered control with first/last/neighbour
windowing and `…` gaps, already used by the long lists. Server-side paging is in the
query layer (`page`/`pageSize`, `total`). **No change made.**

## 6. Caching — already done

- TanStack Query: `staleTime: 30_000`, `refetchOnWindowFocus: false`,
  `refetchOnReconnect: true`, retries that stop at 4xx. Repeat requests inside 30 s do
  not hit the network at all.
- `Cache-Control` on file routes (`private, max-age=45`, and a longer window for logos).
- `no-store` on the API index, which is correct for authenticated JSON.
- Static assets: `public, max-age=31536000, immutable` from Vercel.

One opportunity remains and was **not** taken (you chose to skip it): the public
endpoints — job board and public job detail — are `no-store` like everything else, so a
visitor's job list is computed fresh every time. `s-maxage` + `stale-while-revalidate`
on those two would let Vercel's edge serve them. It touches server code, so it belongs
in its own change.

## 7. Packages

**No unused production dependencies in either package.** Every candidate my scan raised
turned out to be a `@types/*` package (used implicitly by `tsc`) or a build/lint plugin
referenced from a config file rather than an import.

Also already handled: `server/src/generated/` (2.7 MB of Prisma client) is gitignored
and rebuilt by `postinstall` — correctly kept out of the repo.

### Advisories — 11 total, but only one is reachable

Nothing here is a vulnerability in a package you chose; all are transitive.

| Package | Path | Severity | Reachable in production? |
| --- | --- | --- | --- |
| **`qs`** | `express › body-parser › qs` | moderate ×3 | **YES — this is the only one** |
| `effect` | `prisma › @prisma/config › effect` | **high** | No — Prisma CLI, build time only |
| `fast-uri` | `prisma › @prisma/dev › … › ajv` | moderate ×2, low ×2 | No — Prisma dev tooling |
| `glob`, `minimatch` | `@sentry/node › @sentry/bundler-plugins › glob` | moderate ×2 | No — bundler plugin, build time |
| `minimatch` | `eslint`, `typescript-eslint` | moderate | No — lint only |
| `qs` | `supertest › superagent` | moderate | No — tests only |

The `high` one looks alarming but is a ReDoS in the Prisma **CLI's** config parser: it
never runs in your deployed API.

The one that matters is `qs` under Express's body parser, which does parse real request
query strings. Fixing it is a single `overrides` entry or an Express bump. Per your
instruction this is **reported, not changed**.

Separately: `xlsx` is installed from the SheetJS CDN tarball rather than npm. That is
correct and deliberate — the npm `xlsx` package is abandoned at a vulnerable version;
the CDN build is the maintained one. **Leave it as it is.**

## 8. Lighthouse — `hire-lens-wheat.vercel.app/jobs`, mobile

| Category | Score |
| --- | --- |
| Accessibility | **100** |
| Best Practices | **100** |
| SEO | **100** |
| Agentic Browsing | 75 |

54 audits passed, 1 failed. The only failure is `ard-schema` — a missing
`/.well-known/ard.json` for the brand-new Agentic Resource Discovery spec. It is not a
performance, accessibility or SEO problem and almost nothing implements it yet.

Core Web Vitals from the trace (cold load, no throttling):

| Metric | Value | Rating |
| --- | --- | --- |
| LCP | **1189 ms** | Good (budget 2500 ms) |
| CLS | **0.00** | Perfect |
| TTFB | 145 ms | Good |

LCP is 145 ms waiting on the server and **1044 ms of render delay** — the React bundle
parsing and the first paint, not the network. The font fix takes ~86 ms off that. The
next lever would be the 649 KB `index-*.js` entry chunk, which is a code-splitting job,
not a quick win.

## 9. Dead code — reported, not removed

A scan for exported symbols never referenced in another non-test file returns 274 hits.
**I did not act on any of them,** because the scan cannot tell dead code from a
legitimate public API, and almost every sample I checked was a false positive: test
helpers used only by tests, types consumed via inference, and constants imported from
`server/prisma/seed/` (outside the scanned roots — `BCRYPT_COST` is imported there, for
example).

Unused *exports* also cost nothing at runtime: ESM named exports are tree-shaken, so
they are not in the shipped bundle. Deleting them is churn with real risk and no user
benefit, which is exactly what you asked me to avoid.

The one tidy-up that is genuinely safe, if you ever want it: nine icons exported from
`components/ui/icons.tsx` that nothing imports (`ChevronRightIcon`, `TrendingUpIcon`,
`PipelineIcon`, `TargetIcon`, `UserXIcon`, `MailCheckIcon`, `FlagIcon`, `CrownIcon`,
`XCircleIcon`).
