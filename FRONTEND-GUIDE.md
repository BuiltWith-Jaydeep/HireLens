# HireLens — Frontend Guide

> **What this document is:** a complete map of the HireLens frontend — every folder,
> every page, how they connect, how data flows, and why each decision was made.
> Read this before changing anything.
>
> **Phase:** Frontend-only with mock data. No backend, no database, no real APIs.
> **Built against:** `Resources/prd.md`, `architecture.md`, `pages-and-dataflow.md`,
> `rules.md`, `design.md`.

---

## 1. The 30-second summary

HireLens is a **recruitment pipeline tracker**. Three roles share one login gate but
get three completely different experiences:

| Role | What they do | Accent color |
|---|---|---|
| **Candidate** | Browse jobs → apply with a resume → track their application's stage | Coral `#f97362` |
| **Recruiter** | Post jobs → move applicants across a Kanban board → score & note them | Purple `#8b5cf6` |
| **Admin** | See org-wide analytics → create recruiter accounts | Teal `#2da8b8` |

The core object is an **Application** (one per job+candidate pair). It has a `stage`
field: `applied → screening → interview → offer → hired / rejected`. The Kanban board
is just a *view* of applications grouped by that field — dragging a card changes one
field, and that single change is what triggers notifications.

---

## 2. Folder structure — what lives where

```
client/src/
├── types/                  ← START HERE. All TypeScript interfaces.
│   ├── user.ts               User, Role, CandidateProfile, ResumeFile
│   ├── job.ts                Job, JobType, JobStatus, JobInput
│   ├── application.ts        Application, Stage, STAGE_ORDER, STAGE_COLOR
│   ├── evaluation.ts         Evaluation (recruiter-only score + note)
│   ├── notification.ts       AppNotification
│   ├── analytics.ts          RecruiterAnalytics, OrgAnalytics
│   └── index.ts              Barrel — import everything from "../../types"
│
├── lib/
│   ├── api/                ← THE ADAPTER BOUNDARY (most important folder)
│   │   ├── mockData.ts       All seed arrays (12 users, 7 jobs, 19 applications…)
│   │   ├── store.ts          In-memory "database", seeded from mockData
│   │   ├── client.ts         latency(), maybeFail(), ApiError, clone(), nextId()
│   │   ├── jobs.ts           getJobs, getJob, createJob, updateJob, setJobStatus
│   │   ├── applications.ts   getApplications, applyToJob, updateApplicationStage
│   │   ├── evaluations.ts    getEvaluations, addEvaluation
│   │   ├── notifications.ts  getNotifications, markNotificationRead
│   │   ├── analytics.ts      getRecruiterAnalytics, getOrgAnalytics
│   │   ├── users.ts          getUsers, createRecruiter, getProfile, updateResume
│   │   ├── upload.ts         validateResume(), uploadResume() with progress
│   │   └── index.ts          Barrel
│   ├── validation/         ← Zod schemas (reusable on the backend later)
│   │   ├── jobSchema.ts       Job create/edit form
│   │   └── formSchemas.ts     Evaluation, create-recruiter, profile, apply
│   ├── utils/format.ts     ← timeAgo, formatSalaryRange, parseSalary, didYouMean
│   └── utils.ts            ← pre-existing cn() helper (untouched)
│
├── hooks/                  ← TanStack Query hooks. Pages call THESE, not the API.
│   ├── queryKeys.ts          Centralised cache keys
│   ├── useJobs.ts            useJobs, useJob, useRecruiterJobs, useCreateJob…
│   ├── useApplications.ts    useMyApplications, useUpdateStage (OPTIMISTIC)
│   ├── useEvaluations.ts     useEvaluations, useAddEvaluation
│   ├── useNotifications.ts   useNotifications, useMarkAllRead (optimistic)
│   ├── useAnalytics.ts       useRecruiterAnalytics, useOrgAnalytics
│   └── useUsers.ts           useUsers, useCreateRecruiter, useProfile
│
├── stores/                 ← Zustand: UI-ONLY state, never server data
│   ├── sessionStore.ts       Who is "logged in" (mock auth) + HOME_FOR_ROLE
│   └── uiStore.ts            Toasts + mobile nav open state
│
├── components/
│   ├── ui/                 ← The design system. 14 reusable primitives.
│   │   ├── Button, Card, Badge, Field, Avatar, Progress, Skeleton
│   │   ├── StateWrapper     ★ renders loading/empty/error/success
│   │   ├── EmptyState       ★ 3 flavours: Empty / NoResults / Achievement
│   │   ├── ErrorState       ★ what happened + why + action
│   │   ├── Modal            ★ focus-trapped dialog + ConfirmModal
│   │   ├── DataTable        ★ real table on desktop, stacked cards on mobile
│   │   ├── Toaster, ErrorBoundary, icons.tsx
│   │   └── index.ts          Barrel
│   └── shared/
│       ├── navConfig.tsx     Per-role nav definition (one source of truth)
│       ├── NotificationBell.tsx  Bell + unread badge + dropdown
│       └── JobCard.tsx       Job card for the listings grid
│
├── features/               ← Feature-scoped composite components
│   ├── auth/               ← PRE-EXISTING. NOT MODIFIED.
│   ├── apply/ApplyModal.tsx       Resume upload + progress + cover note
│   ├── kanban/
│   │   ├── CandidateCard.tsx      Draggable applicant card
│   │   ├── StageColumn.tsx        One droppable stage column
│   │   └── EvaluationPanel.tsx    Score + note modal, opened from a card
│   └── analytics/Charts.tsx       Recharts wrappers (stage, trend, time-in-stage)
│
├── layouts/
│   ├── AppShell.tsx        ← The responsive shell (sidebar/rail/drawer/tab bar)
│   ├── RoleLayouts.tsx       CandidateLayout / RecruiterLayout / AdminLayout
│   └── PublicAppLayout.tsx   Navbar + footer for the public job board
│
├── routes/RoleRoute.tsx    ← Route guards (UX only — real RBAC is backend)
│
├── pages/                  ← One thin component per page
│   ├── public/  PublicJobList, JobDetail
│   ├── candidate/ CandidateDashboard, MyApplications, ApplicationDetail,
│   │              CandidateProfile
│   ├── recruiter/ RecruiterDashboard, ManageJobs, JobForm, KanbanBoard,
│   │              RecruiterAnalytics
│   ├── admin/     AdminDashboard, UserManagement, OrgAnalytics
│   ├── shared/    NotificationsPage (reused by candidate + recruiter)
│   ├── DashboardRouter.tsx  ← /dashboard entry point after login
│   └── (LandingPage, NotFoundPage, ForgotPasswordPage — PRE-EXISTING)
│
├── styles/glass.css        ← The whole design system, scoped to `.hl-app`
├── app/QueryProvider.tsx   ← TanStack Query client
└── App.tsx                 ← The route tree
```

---

## 3. Complete page map & navigation

### Public (no login needed)

| Route | Page | Notes |
|---|---|---|
| `/` | LandingPage | **Pre-existing, untouched** |
| `/login` | LoginForm | **Pre-existing, untouched** |
| `/signup` | RoleSelector | **Pre-existing, untouched** |
| `/signup/candidate` | CandidateSignupForm | **Pre-existing, untouched** |
| `/signup/recruiter` | RecruiterSignupForm | **Pre-existing, untouched** |
| `/forgot-password` | ForgotPasswordPage | **Pre-existing, untouched** |
| `/dashboard` | **DashboardRouter** | Post-login entry; picks the role home |
| `/jobs` | PublicJobList | Search + filters + card grid |
| `/jobs/:id` | JobDetail | Full description + sticky Apply bar |
| `*` | NotFoundPage | **Pre-existing, untouched** |

### Candidate (`/app/*`) — coral accent

| Route | Page | What it does |
|---|---|---|
| `/app` | CandidateDashboard | Summary tiles + recent applications |
| `/app/applications` | MyApplications | Filter/sort table of every application |
| `/app/applications/:id` | ApplicationDetail | Stage timeline. **No scores/notes shown** |
| `/app/profile` | CandidateProfile | Profile form + resume upload |
| `/app/notifications` | NotificationsPage | In-app alerts, mark-as-read |

### Recruiter (`/recruiter/*`) — purple accent

| Route | Page | What it does |
|---|---|---|
| `/recruiter` | RecruiterDashboard | Tiles + their jobs with applicant counts |
| `/recruiter/jobs` | ManageJobs | Table with Board / Edit / Close actions |
| `/recruiter/jobs/new` | JobForm | Create a posting |
| `/recruiter/jobs/:id/edit` | JobForm | Edit (same component, prefilled) |
| `/recruiter/jobs/:id/board` | **KanbanBoard** | ★ The flagship drag-and-drop pipeline |
| `/recruiter/analytics` | RecruiterAnalytics | 4 Recharts, scoped to their data only |
| `/recruiter/notifications` | NotificationsPage | Same component, purple accent |

### Admin (`/admin/*`) — teal accent

| Route | Page | What it does |
|---|---|---|
| `/admin` | AdminDashboard | Org tiles + charts + per-recruiter cards |
| `/admin/users` | UserManagement | User list + **Create Recruiter** (the only path) |
| `/admin/analytics` | OrgAnalytics | Org-wide charts + recruiter breakdown table |

### The main user flows

```
LANDING (/)
   └─> Browse jobs (/jobs) ──> Job detail (/jobs/:id)
                                    │
                                    ├─ logged out ─> /login ─> /dashboard
                                    └─ candidate ──> [Apply modal]
                                                        │ upload resume + progress bar
                                                        ▼
                                              Application created (stage = "applied")
                                                        │
                                                        ▼
                                          /app/applications/:id  (timeline)

RECRUITER
   /recruiter ──> /recruiter/jobs ──> [Post a job] ──> /recruiter/jobs/new
                        │
                        └──> /recruiter/jobs/:id/board   ← Kanban
                                  │  drag card between columns
                                  │  = ONE stage change
                                  ├──> notification created for the candidate
                                  └──> click card ─> Evaluation panel (score + note)

ADMIN
   /admin ──> /admin/users ──> [Create recruiter] ──> new recruiter can log in
        └──> /admin/analytics
```

---

## 4. How data flows (the single most important concept)

Every data interaction follows exactly this path:

```
Page component
   ↓  calls a hook (never the API directly)
hooks/useX.ts            ← TanStack Query: caching, loading, error, optimistic updates
   ↓  calls an adapter function
lib/api/x.ts             ← THE BOUNDARY. Today: mock data + fake latency.
   ↓                        Tomorrow: fetch(`${VITE_API_URL}/api/...`)
lib/api/store.ts         ← in-memory database (seeded from mockData.ts)
   ↑
   └─ back up the chain ─> <StateWrapper> renders loading | empty | error | success
```

**Why this matters:** when the backend is built, you only change the *inside* of the
functions in `lib/api/*`. Every page, hook, and component stays exactly as it is.
That is the whole point of the adapter pattern.

**The rules:**
- A page must **never** import `mockData.ts`. Always go through `lib/api/*`.
- Server data lives in **TanStack Query**. UI state lives in **Zustand**. Never mix.
- Every fetch renders one of the **4 states** via `<StateWrapper>`.

### Example: the stage change (the pivotal event)

```
Recruiter drags Priya's card from Applied → Screening
   ↓
useUpdateStage.onMutate()        card moves INSTANTLY (optimistic), snapshot saved
   ↓
updateApplicationStage(id, stage)  adapter writes to the store
   ↓
   ├─ SUCCESS → notification row created for Priya → toast "moved to Screening"
   └─ FAILURE → onError() restores the snapshot → card rolls back → error toast
```

This is the one event that fans out. In the backend phase it will also send an email
through Resend — same trigger, one more side effect.

---

## 5. The 4-state rule (applied on every page)

`rules.md` requires every screen to handle four states. `<StateWrapper>` enforces it:

```tsx
<StateWrapper
  isLoading={query.isLoading}
  isError={query.isError}
  error={query.error}
  data={query.data}
  onRetry={() => query.refetch()}
  loading={<SkeletonGrid />}        // 1. LOADING  — skeleton matching the layout
  empty={<EmptyState … />}          // 2. EMPTY    — what it's for + how to start
>
  {(rows) => <Grid rows={rows} />}  // 3. SUCCESS
</StateWrapper>                     // 4. ERROR    — handled internally, with Retry
```

**Three kinds of empty state**, because they mean different things:

| Component | When | Example |
|---|---|---|
| `EmptyState` | Nothing here yet | "You haven't applied to any jobs yet → Browse roles" |
| `NoResultsState` | A search matched nothing | "No jobs match 'reactt'. Did you mean **react**?" |
| `AchievementState` | Empty is a **win** | "You're all caught up 🎉" (zero unread) |

**Errors never show raw technical detail.** `humanizeError()` turns anything into
*what happened + why + what to do next*.

---

## 6. Responsive design — three real layouts, not one scaled down

| Breakpoint | Navigation | Tables | Kanban |
|---|---|---|---|
| **Desktop** ≥1024px | 260px sidebar with labels | Real `<table>` | All 6 columns, horizontal scroll |
| **Tablet** 768–1023px | 72px icon-only rail | Real `<table>` | All 6 columns, horizontal scroll |
| **Mobile** <768px | Hamburger drawer + fixed bottom tab bar | **Converted to stacked cards** | One stage at a time via a picker |

`DataTable` takes ONE column definition and renders both the desktop table and the
mobile cards, so a page never maintains two markups.

Verified at 1440px, 820px and 390px: **zero horizontal overflow on every route.**

---

## 7. Design system (`styles/glass.css`)

Glassmorphism per `design.md`: frosted translucent panels over a soft gradient.

```
.glass          main panels     rgba(255,255,255,.55) + blur(16px)
.glass-strong   modals          rgba(255,255,255,.72) + blur(24px)
.glass-subtle   inner panels    rgba(255,255,255,.38) + blur(10px)
.glass-hover    interactive     lifts 2px + stronger shadow
```

**Scoping — important.** The landing page and auth screens are **dark**
(`body { background: #0a0a0a }`), and they were out of scope. `design.md` specifies a
**light** theme. So every rule in `glass.css` is scoped under `.hl-app`, which the app
shell renders. The dark landing/auth pages never see these rules, and inside `.hl-app`
the surface is fully repainted. **Nothing in the pre-existing pages changed.**

**Role accents.** `--role` is re-pointed by `.role-candidate` / `.role-recruiter` /
`.role-admin` on the shell, so every component tints itself automatically without any
per-role code.

**One cascade gotcha worth knowing:** `.hl-app .hl-input` has specificity (0,2,0),
which beats a Tailwind utility like `w-48` (0,1,0). So `width` and `padding` for
controls are declared inside `@layer base`, where utilities always win. Without this,
a `<select class="hl-select sm:w-48">` would ignore its own width class and starve its
flex siblings. (This was a real bug found and fixed during verification.)

---

## 8. Access control

**Frontend role-gating is UX only — it is NOT security.** `RoleRoute` redirects a user
who lands on the wrong role's route. Real enforcement is backend RBAC middleware,
because anyone can call the API directly with Postman.

**The recruiter-creation rule.** `prd.md` is emphatic: candidates self-register,
recruiters are created by an Admin, admins are seeded in the DB. `/admin/users` is the
only place `createRecruiter()` exists, and the role is assigned by the adapter — never
chosen from a dropdown.

> ⚠️ **Known conflict (decided, not accidental).** This project also ships a public
> `/signup/recruiter` wizard that predates the documentation and was out of scope for
> this phase. It remains fully functional and untouched. The documented admin-created
> path is implemented alongside it. If you want to enforce the docs strictly, remove
> the Recruiter card from `features/auth/RoleSelector.tsx` — nothing else depends on it.

---

## 9. Running and reviewing it

```bash
cd PROJECT/client
npm install          # if you haven't
npm run dev          # http://localhost:5173
```

The router is **HashRouter**, so URLs look like `http://localhost:5173/#/jobs`.

**To see all three roles:** go to `/#/dashboard` and pick a role. This is the
frontend-phase stand-in for a real session — the existing login form redirects here
after its mock sign-in (`user@example.com` / `Password1!`).

**Best pages to review first:**
1. `/#/jobs` — search, filters, "did you mean" recovery
2. `/#/recruiter/jobs/job-1/board` — the Kanban, drag a card between columns
3. `/#/admin/users` — resize to mobile to watch the table become cards

**To test error states:** open the browser console and run
`__hirelensFailureRate(0.5)` — half of all requests will now fail with human-readable
errors and Retry buttons. Set it back with `__hirelensFailureRate(0)`.

**Other commands:**
```bash
npm run build        # tsc -b && vite build — currently passes clean
npm run lint
```

---

## 10. What's left for the backend phase

Everything below the adapter boundary. **No page component needs to change.**

1. **Fill `server/`** with Express + Prisma; generate the schema from `types/*.ts`
   (they were written as a 1:1 draft of it).
2. **Swap each `lib/api/*` function body** from mock data to `fetch()`. Signatures
   stay identical.
3. **Reuse the Zod schemas** in `lib/validation/` to validate request bodies server-side.
4. **Real auth:** JWT in an httpOnly cookie; replace `sessionStore` + `DashboardRouter`
   with a real session check. Add backend RBAC middleware on every protected route.
5. **File storage:** `lib/api/upload.ts` currently simulates progress. Replace with a
   presigned Cloudflare R2 PUT + XHR progress event — the callback signature already
   matches.
6. **Email:** the stage-change handler in `applications.ts` writes a notification row.
   Add the Resend call next to it — one event, two side effects.
7. **Delete** `lib/api/mockData.ts` and `lib/api/store.ts`.

---

## 11. Quick reference — where to make common changes

| I want to… | Edit this |
|---|---|
| Change a color / spacing / the glass look | `styles/glass.css` |
| Add a nav item | `components/shared/navConfig.tsx` |
| Add a route | `App.tsx` |
| Change demo data | `lib/api/mockData.ts` |
| Change a form's validation | `lib/validation/*.ts` |
| Change how a page fetches | its hook in `hooks/`, not the page |
| Connect a real backend | the function bodies in `lib/api/*` — nothing else |
| Adjust a table's mobile layout | `components/ui/DataTable.tsx` (one place, both views) |

---

*Frontend phase built to `Resources/` documentation. Landing page, all auth screens,
and the 404 page were explicitly out of scope and are byte-for-byte unchanged.*
