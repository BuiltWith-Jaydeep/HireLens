# HireLens — Design System (Glassmorphism)

> The visual language for HireLens. **Glassmorphism only. ONE fixed theme — no
> dark/light toggle.** Built on Tailwind + shadcn/ui, with shadcn's tokens
> overridden to a glass look. Companion to [rules.md](rules.md) (glass styling is
> required on every page). **Last updated:** 2026-11-11 (UI polish Phase 9: dark-site tokens) · 2026-11-09 (UI polish Phase 5: no half-step spacing, the 2 px `mt-nudge`, 12 px chip icons, `--*-fill` button shades, Kanban card radius) · 2026-11-09 (UI polish Phase 2: the motion system, §7) · 2026-11-08 (UI polish Phase 1: tokens only — radius, type, spacing, elevation, layers, overlays, icons, Radix behind Modal / Select / menus / tooltips) · 2026-10-11 (the site's own dropdown, tooltip, scrollbar, KPI tile, bell and account menu in §6) · 2026-10-04 (B13a + B13b: the command palette and the search components in §6) · 2026-10-02 (file paths after the move to `shared/`; four role accents) · 2026-09-27

---

## 1. Design direction

**Glassmorphism:** frosted, semi-transparent "glass" panels floating over a soft,
colorful gradient background — with background blur (`backdrop-filter`), subtle
1px light borders, and soft shadows to give depth. Clean, modern, premium.

**Non-negotiables**
- **No dark/light switch.** One theme only. Do not build a `ThemeProvider` toggle.
- **The background is a soft gradient**, not flat — it's what makes the blur read as glass.
- **Glass panels, not solid cards.** Content sits on translucent, blurred surfaces.
- **Per-role accent tint** (coral / purple / teal / amber) on a shared neutral glass base, so the four roles feel distinct but part of one system.

---

## 2. Color tokens

> Single theme. Define these as CSS variables in `src/index.css` (inside
> `@layer base { :root { ... } }`), then reference via Tailwind. These override
> shadcn's default light/dark tokens.

### App background (the gradient behind the glass)
```css
--bg-gradient: linear-gradient(135deg, #eef2ff 0%, #f5e9ff 40%, #e9f6ff 100%);
/* soft indigo → lilac → sky. This colorful base is what makes glass read as glass. */
--bg-solid-fallback: #eef1f8;   /* if a browser can't do the gradient */
```

### Neutral / glass surface tokens
```css
--glass-bg:            rgba(255, 255, 255, 0.55);   /* main glass panel fill */
--glass-bg-strong:     rgba(255, 255, 255, 0.72);   /* modals, elevated panels */
--glass-bg-subtle:     rgba(255, 255, 255, 0.38);   /* secondary/inner panels */
--glass-border:        rgba(255, 255, 255, 0.60);   /* 1px top-light border */
--glass-border-soft:   rgba(255, 255, 255, 0.35);
--glass-shadow:        0 8px 32px rgba(31, 38, 135, 0.12);   /* soft depth */
--glass-shadow-lg:     0 12px 40px rgba(31, 38, 135, 0.18);
--glass-blur:          16px;    /* backdrop-filter blur amount */
--glass-blur-strong:   24px;    /* modals */
```

### Text / ink (on glass, must stay readable — dark ink on light glass)
```css
--ink:        #1e2233;   /* primary text */
--ink-2:      #4a5069;   /* secondary text */
--ink-muted:  #8b90a6;   /* placeholder / hints / meta */
--ink-invert: #ffffff;   /* text on a colored accent fill */
```

### Accent — neutral/brand (used app-wide, e.g. primary buttons on shared pages)
```css
--accent:        #6366f1;   /* indigo — the shared brand accent */
--accent-hover:  #4f46e5;
--accent-soft:   rgba(99, 102, 241, 0.14);   /* tinted glass fill */
```

### Per-role accent tints (role distinction — from the handoff)
```css
/* Candidate — coral */
--role-candidate:       #f97362;
--role-candidate-soft:  rgba(249, 115, 98, 0.14);

/* Recruiter — purple */
--role-recruiter:       #8b5cf6;
--role-recruiter-soft:  rgba(139, 92, 246, 0.14);

/* Company admin — blue/teal */
--role-admin:           #2da8b8;
--role-admin-soft:      rgba(45, 168, 184, 0.14);

/* Super-admin (HireLens platform) — amber */
--role-superadmin:      #d97706;
--role-superadmin-soft: rgba(217, 119, 6, 0.14);
```
> Apply the role accent to that role's layout: nav active state, primary buttons,
> focus rings, key headings. The glass base stays identical across roles — only
> the accent tint changes, so the app feels unified.

### Semantic status colors (pipeline stages + feedback)
```css
--success: #22b07d;   --success-soft: rgba(34, 176, 125, 0.15);
--warning: #e0a83b;   --warning-soft: rgba(224, 168, 59, 0.15);
--danger:  #e5535b;   --danger-soft:  rgba(229, 83, 91, 0.15);
--info:    #3b9ae0;   --info-soft:    rgba(59, 154, 224, 0.15);

/* Pipeline stage colors (used on Kanban column headers + status badges) */
--stage-applied:    #6b7280;   /* grey  */
--stage-screening:  #3b9ae0;   /* blue  */
--stage-interview:  #8b5cf6;   /* purple*/
--stage-offer:      #e0a83b;   /* amber */
--stage-hired:      #22b07d;   /* green */
--stage-rejected:   #e5535b;   /* red   */
--stage-withdrawn:  #9aa0b4;   /* muted grey */
```

**Stages are per job, so colors follow the stage's *role*, not its name** (`stageColor()` in `shared/types/application.ts`): Applied → grey; the job's final stage (whatever it is called) → green; Rejected → red; Withdrawn → muted grey; middle stages cycle blue → purple → amber by position. The same colors drive the progress buckets in analytics (Applied / In progress / Selected / Rejected / Withdrawn).

**Score colors** (AI scores, `scoreColor()` in `shared/scoring.ts`): 80–100 → `--success`, 60–79 → `--warning`, below 60 → `--danger`, no score → muted. Always shown with the number, never color alone.

**Capacity meter** (`CapacityMeter`): confirmed / vacancies bar — normal below capacity, success at capacity, warning over capacity, with a text label.

---

## 3. The glass panel recipe

Every "card" / panel / modal is a glass surface. The core recipe:

```css
.glass {
  background: var(--glass-bg);
  backdrop-filter: blur(var(--glass-blur));
  -webkit-backdrop-filter: blur(var(--glass-blur));   /* Safari */
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-shadow);
  border-radius: 16px;
}
```

As a Tailwind utility (add to `index.css` `@layer components`):
```css
@layer components {
  .glass {
    @apply rounded-2xl border;
    background: var(--glass-bg);
    backdrop-filter: blur(var(--glass-blur));
    -webkit-backdrop-filter: blur(var(--glass-blur));
    border-color: var(--glass-border);
    box-shadow: var(--glass-shadow);
  }
  .glass-strong {           /* modals / elevated */
    @apply rounded-2xl border;
    background: var(--glass-bg-strong);
    backdrop-filter: blur(var(--glass-blur-strong));
    -webkit-backdrop-filter: blur(var(--glass-blur-strong));
    border-color: var(--glass-border);
    box-shadow: var(--glass-shadow-lg);
  }
  .glass-subtle {           /* inner / secondary panels */
    @apply rounded-xl border;
    background: var(--glass-bg-subtle);
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    border-color: var(--glass-border-soft);
  }
}
```

> **Reskinning shadcn:** shadcn components (Card, Dialog, DropdownMenu, Popover,
> Sheet) render solid by default. Override them to use the glass tokens — apply
> `.glass` / `.glass-strong` to their surface, and point their CSS variables
> (`--background`, `--card`, `--popover`, `--border`) at the glass values above.
> Keep shadcn for behavior/accessibility (focus trap, keyboard nav); change only
> the surface styling.

---

### Auth screens, signup wizards and the hidden gate (2026-09-30)
- **Auth pages** (`/login`, `/verify-email`, `/setup-account`, `/forgot-password`) use the dark
  `AuthLayout` (particle canvas, glass card). The 6-digit code uses six square boxes
  (`OtpInput`) with a cyan focus ring.
- **Signup wizards** (candidate, recruiter, company) share one look: dark teal-navy gradient, logo,
  3-dot stepper, three 440 px glass cards sliding sideways (inactive cards dimmed, blurred and
  `aria-hidden`). Recruiter + company wizards are built from `features/auth/signup/SignupKit.tsx`
  so they can't drift apart. The role selector shows three equal cards.
- **Hidden super-admin gate** (`LensGate`): a pointer trail in a cyan → amber gradient with a soft
  glow follows a circle drawn around the lens logo; the ring fills with progress, "focuses"
  (scale pulse) when closed, spins while checking, turns gold on success, and the passphrase
  pill dissolves (fade + blur + scale) on failure. `prefers-reduced-motion` disables the pulse and
  spin. Nothing in the idle UI hints at it.
- **Emails** (B7): one HTML layout for every email — dark gradient header with the lens drawn in CSS, a white card, the role-free accent of its kind, the code as six large boxes. Motion (lens pulse, digits rising in, header sweep, button glow) plays in Apple Mail / iOS Mail and is ignored by Gmail and Outlook, where the same email is a still. `server/src/lib/emailTemplate.ts`.
- **Legal pages** use the light glass public layout with a readable measure (`max-w-3xl`).

## 4. Typography

- **Font:** Inter (or the shadcn default `sans`). One family, weights 400/500/600/700.
- **Scale (tokens in `styles/tokens.css`):** micro 11 px (`text-micro`: badges, counters) · small 12 px (`text-xs`) · body 14 px (`text-sm`) · base 16 px · h3 18 px (`text-lg`) · h2 20 px (`text-xl`) · h1 30 px (`text-3xl`) · display 48 px (`text-5xl`). The names `text-micro / small / body / h3 / h2 / h1 / display` also exist. Page title `text-2xl/3xl font-bold`; section heading `text-lg font-semibold`; meta `text-xs text-[--ink-muted]`. **No `text-[13px]`-style sizes** — use a step of the scale (rule 22).
- **Color:** primary text `--ink`, secondary `--ink-2`, hints `--ink-muted`. On an accent-filled button, `--ink-invert`.
- Keep text **on glass legible** — never light-grey text on translucent white. Test contrast.

---

## 5. Spacing, radius, elevation

- **Radius (tokens `--r-xs 4 / sm 8 / md 12 / lg 16 / xl 24 / 2xl 32`, utilities `r-xs … r-2xl`, `r-t-*`, `r-b-*`):** panels `r-lg` (16 px), inputs/buttons `r-md` (12 px), small controls and list rows `r-sm` (8 px), pills/badges `rounded-full` (`--r-full` in CSS). They are named `--r-*`, not `--radius-*`, because Tailwind v4 owns `--radius-*`: redefining it would change every `rounded-*` class, the landing page's included. **Nested radius = outer − padding:** a rounded child sitting inside a padded rounded parent gets `r-inner` with the parent's `--r-outer` and `--pad` set (the dropdown list, the account menu and the palette rows do); a child is never rounder than its parent. Where the padding is larger than the radius the child is not near the corner and keeps its own token. Kanban cards sit in a 12 px-radius column with 12 px padding, so they take `r-sm` (8 px, class `hl-kcard`), never the panel's 16 px.
- **Spacing:** 4-pt scale — 4, 8, 12, 16, 20, 24, 32, 40, 48, 64 px (`--space-*`; Tailwind steps 1, 2, 3, 4, 5, 6, 8, 10, 12, 16). **Group by distance:** the gap inside a group is smaller than the gap between groups. Panel padding `p-5`/`p-6`, section gaps `gap-6`. Half steps (`p-1.5`, `gap-2.5`) are off the scale and fail `bun run lint` (removed in Phase 5; the landing, site and intro CSS are warnings until Phase 9). The one exception is the **optical nudge**: `mt-nudge` (2 px, `--space-nudge`) lowers an icon beside text so it lines up with the first line (`mt-nudge-up` raises it).
- **Elevation:** glass uses `--glass-shadow(-lg)`; solid surfaces use `elev-1 … elev-5` (`--elev-*`), never `shadow-lg`. Focus rings are `--ring-role` / `--ring-danger`.
- **Layers (global z-index):** `z-sticky 30 · z-sidebar 40 · z-menu 50 · z-palette 90 · z-modal 100 · z-toast 200 · z-popover 300 · z-tooltip 400`. Inside one component `z-0/10/20` are fine.
- **Overlays and the dark pages:** `--wash-1…4` (white on glass: hover rows, tracks), `--shade-1…3` / `--scrim` (black tints), `--surface-solid`, `--glass-bg-menu`, and the `--dark-*` palette for the signup wizards, intro and error shell. The dark landing / site / intro CSS uses a value-named palette (`--c-white-a12`, `--c-1c1f20` …) hoisted from the old literals in Phase 1 with no visual change; Phase 9 renames the landing ones by role. **Phase 9 adds dark-site tokens** for the landing, `/stories` and `/contact` (`--site-danger`, `--site-success`, `--site-candidate / -recruiter / -admin / -super` with `-soft`, `--site-fill-purple / -coral` for white text on the coded screens, `--site-tint*` for the story cards, `--lens-glow-*`, shadow shapes `--bar-top`, `--halo-*`, `--underline-1`): the app's `--danger`, `--success` and `--role-*` exist only inside `.hl-app`, so the dark pages cannot use them.
- **Optical alignment (judge by eye, note fixes per component):** a play or arrow icon is nudged toward its visual centre, not its box centre; an icon and its label are spaced with the `gap` tokens; text baselines line up across a row.
- **Elevation is done with blur + shadow, not heavy borders.** Layer glass on glass sparingly (too many stacked blurs get muddy — use `.glass-subtle` for inner panels).

---

## 6. Component styling guidance

| Element | Glass treatment |
|---|---|
| **Navbar / sidebar** | `.glass` bar, role accent on the active item + logo |
| **Cards (job, application)** | `.glass`, hover → slightly stronger bg + `--glass-shadow-lg` lift |
| **Modal / Dialog / Sheet** | `.glass-strong` over a dimmed+blurred backdrop (`bg-black/20 backdrop-blur-sm`) |
| **Kanban column** | `.glass-subtle` column body; column header tinted with its stage color; Rejected/Withdrawn system columns sit at the end, visually separated |
| **Kanban card** | `.glass` card; while dragging, raise opacity + `--glass-shadow-lg` |
| **Exam column** | Same column as any stage (header tinted with its stage color) plus a small muted **"Exam"** tag with the clipboard-check icon, a one-line result summary (results · awaiting · attended · absent · passed · failed) and a secondary **Import results** button under the header. Never a separate screen or a different look. |
| **Exam result on a card** | Only on cards in an exam column: a role-tinted marks pill ("42/50 · 84%", "#2" for later attempts), an `--info` category pill and a Passed (`--success`) / Failed (`--danger`) badge — always text + color. "Awaiting result" in muted ink when there's none. |
| **Import results dialog** | `Modal` size lg. Top: a `--role-soft` fact strip (job, exam stage, who can receive results, max marks, pass mark). Steps: dashed drop zone → `Progress` bar while reading → "Parsing…" status → column-mapping table with a select per field → filter chips with counts (Detected / Matched / Needs review / Unmatched / Invalid / Excluded) → row table with a status badge and per-row actions. Simulated PDF/OCR shows a **warning banner**. Mapping errors use `--danger-soft` rows with `role="alert"`. |
| **Pipeline builder — exam stage** | An **Exam** toggle button on each middle stage row (filled with the role accent when on). Exam settings open underneath on a `--role-soft` panel. Locked (disabled + explanation) once the stage holds results. |
| **Buttons (primary)** | Solid **fill shade** of the role accent (`--role-fill`: the role hue darkened just enough for 4.5:1 with white; danger / success buttons use `--danger-fill` / `--success-fill`, unread badges `--danger-fill`), `--ink-invert` text, `r-md`. The plain role colour stays for text, chips, borders and rings. |
| **Buttons (secondary)** | `.glass` fill, `--ink` text, subtle border |
| **Inputs** | Translucent fill (`rgba(255,255,255,0.4)`), `--glass-border-soft`, focus ring in the role/brand accent |
| **Badges (stage/status)** | `*-soft` tinted fill + matching solid text color |
| **Toast** | `.glass-strong`, accent/status left border |
| **Skeletons** | Translucent shimmer blocks matching the glass surface (not solid grey) |
| **Banner** | Inline glass strip with a status-colored edge — capacity reached, job closing, closed (read-only) |
| **Score badge / ring** | Match score pill on Kanban cards; ring + verdict + tips on the resume score card |
| **Command palette** (B13a, `components/shared/CommandPalette.tsx`) | Ctrl+K / ⌘K, or the top bar's search button (it shows the shortcut; an icon on a phone). `.glass-strong` panel over the page, **dimmed and blurred — the page stays visible**. A typing row, then groups with small uppercase headings (Recent · Pages · Actions · Jobs). A row: icon · name with the typed letters in bold · a quiet hint on the right (the job's place and status badge, "You are here", "On this page"). The chosen row is filled with `--role-soft` and its icon takes `--role`. A footer strip with the keys (`↑ ↓` move · `Enter` open · `Esc` close). While jobs load: three skeleton rows in the Jobs group only; nothing found: one line. Motion: drops from the top edge, 300 ms in / 240 ms out; rows arrive 30 ms apart while it opens; a fade under `prefers-reduced-motion` (§7). Phone: a full-width sheet from the top, rows at least 44 px, no key strip. Focus goes into the box and back to where it was. |
| **Board search** (B13b, `features/kanban/BoardSearch.tsx`) | One glass strip above the score filter: a search field, a small `--role-soft` "Smart search" mark and a "Search resumes" button. Under it one status line: a chip "3 matches · Clear", where the matches sit ("Applied (1) · Screening (2)"), and — in `--warning` — "Smart search is busy…". On the board a matching card gets a 2 px `--role` ring (`.hl-card-match`), the others dim to 40% (`.hl-card-dim`, back to 85% on hover / focus). **Cards never move or disappear.** |
| **Find candidates** (B13b) | A large search field with a Search button, one hint line and three example chips while it is empty; results in the shared `DataTable` (cards on a phone) with a `StageBadge` and a "Found by" badge (Name / Resume); `Pagination`; the busy / limit message as a warning `Banner`. |
| **Tables at laptop width** (final check, 2026-11-11) | At 1366 px the root font is 18 px and the page area is 1022 px wide. A `DataTable` must fit that without sideways scroll and without its action buttons wrapping: give the less important columns `className: "hidden 2xl:table-cell"` (Manage jobs hides Salary and Posted below 1536 px), cap long titles (`max-w`, with a `title=`), keep action groups `sm:flex-nowrap`. Check a new table at 1920 and 1366. |
| **Dropdown** (`Select`, 2026-10-11) | A button in the `.hl-select` look that opens a `.glass-strong` list (portal, flips above when there is no room, scrolls past 18 rem). Chosen row: bold + check in `--role`; hovered / arrowed row: `--role-soft`; a disabled option is dimmed. On the dark signup wizards `tone="dark"`. Esc closes the list and not the dialog around it. |
| **Tooltip** (`TitleTooltips`) | `.glass-strong` pill, 12 px, 350 ms after hover or on focus, under the element (above near the bottom edge). Replaces every `title=` — never the system's grey box. |
| **Scrollbar** (`index.css`) | One bar everywhere: 12 px, transparent track, rounded grey-violet thumb (indigo on hover), **no arrow buttons**. |
| **KPI tile** (`StatTile` with `to` / `onClick`) | The tile is one link: `.glass-hover` lift, a small arrow at the right that nudges and turns `--role` on hover, the normal focus ring. Same-page targets scroll and flash (`hl-flash`). |
| **Notification bell** | One short wiggle (450 ms), the glyph becomes a ringing bell while something is unread, and the badge pulses when the unread count rises; none under reduced motion (§7). |
| **Account menu** | The name box opens a `.glass-strong` menu: avatar, name, email, role pill; *Account* (super-admin: *View profile*, a read-only page) and *Log out*. ↑ ↓ move, Esc closes. |
| **Icons** (`components/ui/icons.tsx`) | **Lucide only**, stroke **1.75**, sizes **16 / 20 / 24**, plus **12 inside a badge or chip only** (the `size` prop is typed to those four). Every icon is imported from `components/ui/icons.tsx`: a direct `lucide-react` import fails ESLint (`no-restricted-imports`) and a hand-drawn `<svg>` fails the token check. Exceptions carry a `token-ok` comment: the logo drawings, the lens gate, the intro artwork, the Instagram / GitHub glyphs (Lucide has no brand marks) and charts. |
| **Radix behind our names** (Phase 1) | `Modal` = Radix Dialog; `Select`'s popup = Radix Popover (the listbox, roles and keys are ours); `AccountMenu` = Radix Dropdown Menu; the bell's panel = Radix Popover; `TitleTooltips` still finds `title=` itself and draws the tip with Radix Tooltip. Same names, props, labels and keyboard behaviour as before. A popup drawn outside a dialog (a Select list, a menu, a toast) carries `data-hl-popup`, so a click on it is not a click "outside" the dialog. |
| **Recommended for you · Similar roles** (B13b) | The existing `JobCard`s under one heading — never a score or a percentage. No resume / nothing close: one `.glass-subtle` line with a link, not an empty block. On the public board, jobs found by meaning sit under a small "Related to what you meant" heading after the word matches. |

---

## 7. Motion

> One system (UI polish Phase 2, 2026-11-09). Every animation and transition in the app world (`.hl-app`) uses a preset from `client/src/styles/motion.css`; `client/src/lib/motion.ts` mirrors the numbers for the few places JavaScript needs them (`motion.test.ts` fails if they drift). Rule 23 in [rules.md](rules.md) is the checklist, and `bun run lint` fails on a raw duration or easing curve.

| Preset | Value | Used for |
|---|---|---|
| `--ease-out` | `cubic-bezier(0.22, 1, 0.36, 1)` | every entrance (and Tailwind's default `transition-*` easing inside `.hl-app`) |
| `--ease-in` | `cubic-bezier(0.55, 0, 1, 0.45)` | every exit |
| `--ease-in-out` | `cubic-bezier(0.65, 0, 0.35, 1)` | movement across the screen (the Kanban drop arc) |
| `--dur-fast` / `-out` | 150 / 120 ms | press, hover, focus, small icon swaps |
| `--dur-base` / `-out` | 200 / 160 ms | dropdowns, popovers, menus, tooltips, toasts (band 150–250 ms) |
| `--dur-slow` / `-out` | 300 / 240 ms | modals, bottom sheets, the palette, the page entrance, the Kanban drop |
| exit rule | entrance × 0.8 | every exit is 20% shorter than its entrance |
| `--stagger-row` | 30 ms | neighbouring rows / cards / tiles; the first ten, then no extra delay |
| `--press-scale` | 0.97 | a button, an interactive card or a chip while pressed |
| `--pop-scale` | 0.95 | a popover starts here and opens FROM its trigger (Radix's transform-origin), closes back to it |
| `--knob-stretch` | 1.12 | a switch knob or slider thumb 12% wider while pressed, then settles |
| `--dur-pulse` | 450 ms | the success pulse: one ring that grows and fades |
| `--dur-wiggle` | 450 ms | the bell's single wiggle |
| loops | 1400 / 700 / 1100 ms | skeleton shimmer, spinner, "stalled" breathe — loops are not eased |

**Where each one lives**
- **Popovers** (`Select` list, account menu, bell panel, tooltips): class `hl-popover`. Radix sets `data-state` and the transform origin, so the panel opens out of its trigger from scale 0.95 and, on close, shrinks back into it; Radix keeps it mounted until the exit has played.
- **Modal / sheet:** `hl-modal-root` / `-overlay` / `-panel`. Desktop: the panel rises 8 px and scales up from 0.95 (300 ms in, 240 ms out). Below 640 px it is a bottom sheet that slides up. The root only holds the exit open; overlay and panel animate on their own, because an ancestor with opacity would switch the backdrop blur off while it fades.
- **Command palette:** hangs from the top edge (`hl-drop-in`); held by Radix `Presence` while it exits. Its rows arrive 30 ms apart only while it is opening (`data-fresh`), not on every keystroke.
- **Toasts:** rise in at 200 ms and fade out at 160 ms; a dismissed toast keeps its place until it has gone.
- **Lists:** `hl-stagger` on a container (table body, the mobile card list, the bell's list) or `hl-stagger-item` on an item that sits in its own grid (KPI tiles, job cards). Only on first appearance: rows already on screen when data refreshes are not re-created. Kanban cards are deliberately NOT staggered (they are drag-and-drop items).
- **Press:** `hl-press` (Button, pagination cells, score chips, status tabs); interactive `.glass-hover` cards shrink to 0.97 when pressed.
- **Success pulse:** `pulseElement(el)` / `firePulse(id)` in `lib/pulse.ts`. A `Button` pulses by itself when it stops loading and the request ended in `toast.success` (an error toast, or none, means no pulse). Also: a Kanban card once its move is saved (`data-pulse-id="app:<id>"`), an access request card once the server confirms, the copy button.
- **Icon swap:** `<IconSwap id="…">` — the old glyph fades and blurs out while the new one sharpens in, overlapping (copy → check, bell → ringing bell while something is unread). Auth screens adopt it in Phase 4.
- **Loading → content:** content that arrives after a skeleton fades in (`hl-reveal`, `display: contents`, so no layout change). The skeleton itself does not fade out; a true overlap comes with Phase 3's section wrappers.
- **Kanban drop:** the dragged card flies a curve (a quadratic arc, 24–80 px of lift) into its column, by dnd-kit's `dropAnimation` (`lib/dragArc.ts`). What the drop does is unchanged.
- **Bell:** one short wiggle (450 ms) and a danger-coloured pulse on its badge when the unread count rises; none under reduced motion.

**Reduced motion** (`prefers-reduced-motion: reduce`): fades and colour only. Entrances become a 150 ms fade, exits a 120 ms fade; transforms and sizes jump; no stagger, shimmer, wiggle, arc or press scale; the success pulse becomes a colour wash; a spinner "breathes" (opacity) so a wait still looks like a wait. The Kanban card drops without a flight.

**Not covered here:** the landing, site, intro and marketing CSS (Phase 9) still keep their own timing; the token check lists their raw durations as warnings. The 404 and its game, the system screens and the email web view (Phase 8) use the presets (the finished-bar grow is `hl-bar` in `motion.css`).

## 8. Accessibility on glass (don't lose this to aesthetics)

- **Contrast first.** Frosted glass can wash out text — always verify `--ink` on the actual glass fill meets contrast; darken ink or strengthen the glass bg if needed.
- Keep shadcn's built-in focus rings/keyboard nav — just recolor to the accent.
- Don't rely on color alone for pipeline stage — pair the stage color with a text label.
- `backdrop-filter` fallback: provide `--bg-solid-fallback` and a solid-ish glass bg so the UI is still readable where blur isn't supported.

---

## 9. Quick "is it on-brand?" checklist

- [ ] Soft gradient background visible behind panels.
- [ ] Content sits on translucent, **blurred** glass surfaces (not solid cards).
- [ ] 1px light border + soft shadow on panels.
- [ ] Correct **role accent** applied (coral / purple / teal / amber) — base glass identical across roles.
- [ ] Text is dark-on-light and **legible** on the glass.
- [ ] Rounded-2xl panels, rounded-xl controls.
- [ ] **No** dark/light toggle anywhere.
- [ ] shadcn components reskinned to glass (surface only; behavior untouched).
- [ ] **Tokens only** (rule 22): no raw colour, `rounded-lg`-style radius, `shadow-*`, global z-index or `text-[Npx]`; icons from `components/ui/icons.tsx`. `bun run lint` checks this.

---

## 10. Deviations from UML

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
| 10 | Save Job, Schedule Interview, Email Candidate, Export, Change Password, Delete Account | Not built yet (Change Password planned in B17) | Out of this phase's scope |
| 11 | Notifications in-app only | In-app everywhere; signup emails are real since B7 (Gmail SMTP, branded HTML); approval, rejection and company-disabled emails since B8; hiring-event emails since B15 (a candidate's receipt and selection, close requested, capacity reached, the closing report) | Approvals need email: the applicant can't log in yet |
| 12 | No exams and no result import | **Exam stage type** with per-stage config; Excel/CSV import with mapping, matching (ID → email → name), preview and confirm; attempts kept; nothing auto-moves. Since B14 results are stored on the server and a PDF is really read (its own text, OCR for a scan) | Campus/exam hiring |
| 13 | Delete recruiter reassigns active jobs; disable not modelled | Disabling **or** deleting a recruiter is blocked until every non-closed job (published, closing **and draft**) is reassigned to another **active recruiter of the same company** | Nothing is left with someone who can't log in |
| 14 | One organisation; one seeded admin | **Multi-company platform** for companies of any field: each company has exactly one admin (CEO/owner) who registers it publicly (`/signup/company`, one company per website); every admin read/write is scoped to their company; candidates are global | HireLens serves many companies |
| 15 | No platform-owner role | **Super-admin** (seeded 4th role): reviews company registrations and name/website/LinkedIn changes, disables/enables companies, manages industries and global templates, reads the full audit log — never a company's candidates. Logs in only through a hidden gesture gate on `/login` | Governance without data access |
| 16 | No audit trail | **Audit log** of approvals, rejections, account and company changes (company admin: own company; super-admin: all) | S16 accountability |
