# HireLens UI sound — proposal (2026-11-21)

Status: **approved 2026-11-21 and built** on `feat/ui-sound`. The wiring is in
`docs/ui-sound-wiring-map.md`; the engine is `client/src/lib/sound.ts`. Uncommitted,
pending the owner's listen-through.

## Where this came from

Studied the three reference libraries that were open:

| Site | What it is | What we took |
| --- | --- | --- |
| [uisfx.com](https://uisfx.com) | 936 sounds — 78 semantic cues × 12 "feels", MIT code / CC0 audio | **The event vocabulary.** Its 78-cue list is the most complete map of "what an interface should make a sound for". Its *Soft* feel ("rounded felt, warm and reassuring") is exactly the character chosen. |
| [bencho.dev/sounds](https://bencho.dev/sounds) | 182 sounds, synthesised in the browser, 8 families | **The approach.** Proof that browser synthesis beats audio files for UI: no downloads, no licence, per-interaction shaping. |
| [typeui.sh/ui-sounds](https://www.typeui.sh/ui-sounds) | ~120 sounds demoed on real working components | **The per-component thinking** — paired open/close cues, separate hover vs select in menus, error tiers from restrained to assertive. |

## Decisions taken

| | |
| --- | --- |
| Scope | Everywhere — public pages and all four roles |
| Default | **On**, with a one-time "Sound is on — mute" pill on the first visit |
| Character | **Warm & tonal** — soft sine/triangle in D major pentatonic, low-passed at 5 kHz |
| Source | **Synthesised in the browser.** No audio files, no npm package, no network, ~4 KB |

Nothing is copied from those sites: the tones are written from scratch in Web Audio.

## The cue table — 25 sounds, 4 tiers

### Tier 1 — micro (under 100 ms, very quiet)

| Cue | Sound | Fires on |
| --- | --- | --- |
| `tap` | soft dry tap | secondary/ghost/icon buttons, close ✕, pagination arrows, filter chips on the job board and board filter panel |
| `press` | rounded press | every primary `Button` — Save, Post job, Apply, Send, Sign in, Confirm |
| `toggleOn` | rising click | `Switch` on: email updates, Remember me, super-admin update switches, "accepting applications" |
| `toggleOff` | falling click | the same switches off |
| `check` | two bright notes | checkbox ticked, radio chosen, candidate selected for a bulk action, skill added |
| `uncheck` | single soft note | checkbox cleared, candidate deselected, filter removed |
| `select` | dry blip | option chosen in `Select`, stage picked, Ctrl+K result picked, star rating set |
| `navigate` | muted step | tab change, sidebar nav, route change, next/previous page, apply-wizard and exam-setup steps |

### Tier 2 — transitions (120–300 ms)

| Cue | Sound | Fires on |
| --- | --- | --- |
| `open` | soft rise + air | Modal, drawer, dialog, evaluation panel, Ctrl+K palette, bell dropdown, account menu |
| `close` | soft fall + air | the same surfaces closing, including Escape |
| `expand` | light lift | accordion/FAQ, job details expanded, table row expanded, "show more" |
| `collapse` | light settle | the same, collapsed |
| `dragLift` | card lifts | Kanban candidate card picked up; file dragged over the resume dropzone |
| `drop` | warm thud | card dropped in a valid stage; file accepted; exam import landed |
| `invalidDrop` | dull refusal | card dropped where it cannot go; wrong file type or over 5 MB; a move the rules block |

### Tier 3 — outcomes (250–600 ms)

These attach to the **existing** outcome signal (`lib/pulse.ts` → `signalOutcome`), which
`toast.success` and `toast.error` already call — so most of the app is covered by one change.

| Cue | Sound | Fires on |
| --- | --- | --- |
| `success` | warm three-note rise | every `toast.success` — profile saved, job posted, candidate moved, user created, email sent |
| `error` | two soft falling notes | every `toast.error` — validation failed, request failed, wrong password, AI budget out, upload rejected |
| `warning` | two gentle pulses | warning banners: closing a job locks its details, AI key running low, unsaved work |
| `info` | single calm note | neutral `toast.info` — nothing to export, already up to date, draft restored |
| `undo` | two notes falling back | the Undo button in a toast was pressed and the change rolled back |
| `remove` | low thud + sweep | destructive commit: candidate rejected, user disabled, job deleted, resume removed |
| `blocked` | flat dull knock | refused before it started: disabled button, rate limit, 10 applies/day, no permission |

### Tier 4 — moments (600–1100 ms, rare)

| Cue | Sound | Fires on |
| --- | --- | --- |
| `notify` | soft bell pair | a new unread notification arrives while the page is open (the 60 s poll) |
| `submitted` | four-note rise + air | application submitted, job published, offer sent, candidate invited, results released |
| `celebrate` | five-note bloom | account approved, moved to Offer / hired, signup completed, exam passed |
| `aiDone` | shimmer pair | AI finished: resume scored, match explained, smart search landed, exam auto-graded |

## Rules the system follows

- **One sound at a time.** A click that also raises a toast plays the toast only (50 ms gate).
- **Never on hover, never on scroll, never on typing.** Only a deliberate action, or an arrival.
- **Silent in a background tab** — a notification never fires while HireLens is off screen.
- **On by default, honestly.** Browsers block audio before the first gesture, so the first sound
  anyone hears is their own first click; a one-time pill then offers "mute".
- **Muted in one click** from the account menu, and from a Sound row on the Account page.
  Remembered per device in `localStorage`, so it works for guests too.
- **Off automatically** when the OS asks for reduced motion, until the person turns it on.
- **Nothing new on the server.** No migration, no API, no schema change.

## What implementation touches

| File | Change |
| --- | --- |
| `client/src/lib/sound.ts` | new — the engine and the 25-cue table (~4 KB) |
| `client/src/lib/pulse.ts` | `signalOutcome` also plays `success` / `error` |
| `client/src/stores/uiStore.ts` | `toast.warning`/`info`/`undo` paths play their cue; new `soundOn` state |
| `client/src/components/ui/Button.tsx` | `press` / `tap` by variant, `blocked` when disabled |
| `client/src/components/ui/Switch.tsx`, `Select.tsx`, `Modal.tsx`, `Toaster.tsx`, `Pagination.tsx` | their own cues |
| `client/src/components/shared/NotificationBell.tsx` | `notify` on a new unread |
| `client/src/components/shared/CommandPalette.tsx`, `AccountMenu.tsx` | `open` / `close` / `select` |
| `client/src/features/kanban/*` | `dragLift` / `drop` / `invalidDrop` / `remove` |
| `client/src/features/apply/ApplyModal.tsx`, `features/upload/*`, `features/exam/*` | `submitted`, drop cues, `aiDone` |
| `client/src/pages/shared/AccountPage.tsx` | Sound row (on/off + volume) |
| `client/src/components/intro/introSound.ts` | shares the new master gain and mute setting |
| tests | a `sound.test.ts` for the gate, the mute, and the reduced-motion default |

Estimated: one pass, no new dependency, no bundle-size concern.
