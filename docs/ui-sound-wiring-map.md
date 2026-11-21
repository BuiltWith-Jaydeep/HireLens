# UI sound — wiring map

The build plan for `docs/ui-sound-proposal.md`. Branch: `feat/ui-sound` (off `main`).

## The one safety rule

`playCue()` **cannot throw, cannot block, and returns nothing.** Every call site is
fire-and-forget. It is always added *beside* existing logic — never in place of it,
never as a guard, never changing a return value or a component's props.

Concretely, three patterns and nothing else:

1. **Composed handler.** The original handler is kept exactly as it was; a cue is
   played immediately before it runs.
   ```ts
   onClick={(e) => { playCue("press"); onClick?.(e); }}
   ```
   If the cue ever threw, the handler would not run — so `playCue` swallows everything
   internally (`try/catch`) and is unit-tested for it.
2. **Extra line in an effect that already exists.** No new effect, no new dependency,
   no new render.
3. **New leaf component** (`SoundCard`, `SoundNotice`) that no existing code depends on.

No component gains a required prop. No handler signature changes. No server call,
no schema change, no migration, no new dependency.

## New files

| File | What |
| --- | --- |
| `client/src/lib/sound.ts` | engine + 25-cue table + on/off state (localStorage `hl-sound`) |
| `client/src/lib/sound.test.ts` | mute, the 50 ms gate, reduced-motion default, never-throws |
| `client/src/components/shared/SoundCard.tsx` | the Account page row (on/off + volume) |
| `client/src/components/shared/SoundNotice.tsx` | the one-time "Sound is on — mute" pill |

### `lib/sound.ts` surface

```ts
playCue(name: Cue): void          // safe, gated, throttled 50 ms
isSoundOn(): boolean
setSoundOn(on: boolean): void     // persists to localStorage, notifies subscribers
useSoundOn(): boolean             // useSyncExternalStore, for the UI controls
getVolume() / setVolume(v)        // 0–0.6, default 0.3
```

Gates inside `playCue`, in order: off → return; `document.hidden` → return; under
50 ms since the last cue → return; no `AudioContext` → return; anything throws →
caught and ignored.

Default on first ever visit: **on**, unless `prefers-reduced-motion: reduce`, then off.

## Existing files — exact hook point

| File | Hook point | Cue | Why it can't change behaviour |
| --- | --- | --- | --- |
| `lib/pulse.ts` | one line inside `signalOutcome` | `success` / `error` | the function's contract (stamp + notify listeners) is untouched; the line is added last |
| `stores/uiStore.ts` | `toast.info` helper | `info` | same shape, same return value |
| `components/ui/Button.tsx` | destructure `onClick`, compose | `press` (primary/danger/success), `tap` (secondary/ghost) | original `onClick` still called with the same event; disabled buttons fire no click, so nothing changes there |
| `components/ui/Switch.tsx` | compose the existing `onClick` | `toggleOn` / `toggleOff` | `onChange(!checked)` still runs, unchanged |
| `components/ui/Select.tsx` | inside `choose(i)` | `select`, or `blocked` on a disabled option | the early `return` for a disabled option is unchanged; the cue is added before it |
| `components/ui/Select.tsx` | inside `openList()` | `tap` | a pure UI-state function |
| `components/ui/Modal.tsx` | effect on `open` false→true (ref-guarded, fires on mount-while-open) | `open`, or `warning` for a destructive `ConfirmModal` | a read-only effect; it never calls `onClose` |
| `components/ui/Modal.tsx` | one `handleClose` used by both the ✕ and `onOpenChange` | `close` | both already called `onClose()`; they now call the same wrapper that calls `onClose()` |
| `components/ui/Pagination.tsx` | the three `onChange` call sites | `navigate` | `onChange(n)` still receives the same number |
| `components/ui/Toaster.tsx` | the action button's `onClick` | `undo` when the label is "Undo" | `toast.onAction()` then `dismiss()` run exactly as before |
| `components/shared/NotificationBell.tsx` | the existing "unread went up" effect | `notify` | one line in an effect that already runs |
| `components/shared/NotificationBell.tsx` | compose `Popover onOpenChange` | `open` / `close` | `setOpen(next)` still called |
| `components/shared/AccountMenu.tsx` | compose `DropdownMenu onOpenChange` | `open` / `close` | `setOpen(next)` still called |
| `components/shared/AccountMenu.tsx` | **new menu item** "Mute sound" / "Unmute" | — | a sibling item; the existing Account and Log out items are untouched |
| `components/shared/CommandPalette.tsx` | the `open` state the store already holds, and `a.run()` / `e.run` | `open` / `close` / `select` | `run()` is called after the cue, unchanged |
| `features/kanban/PipelineBoard.tsx` | `handleDragStart` | `dragLift` | the cue is added before the existing `setDragging` |
| `features/kanban/PipelineBoard.tsx` | `handleDragEnd`, after the target is computed | `drop` when `checkMove(...).ok`, else `invalidDrop` | `checkMove` is the same pure function the board already calls for `dropState`; `onMove(app, target)` is still called in every case it was before — the cue does not decide anything |
| `features/apply/ApplyModal.tsx` | right after `setPhase("done")` | `submitted` | after the await chain has already succeeded |
| `features/apply/ApplyModal.tsx` | the existing `onDrop` | `drop` | added before the existing file handling |
| `features/exam/ExamImportModal.tsx` | the existing `onDrop` | `drop` | same |
| `features/auth/signup/LogoDrop.tsx` | the existing `onDrop` | `drop` | same |
| `pages/shared/FindCandidates.tsx` | effect on search-by-meaning results arriving | `aiDone` | read-only effect on query data |
| `pages/shared/AccountPage.tsx` | `<SoundCard />` added to the page | — | a new sibling card |
| `App.tsx` | `<SoundNotice />` beside `<Toaster />` | — | a new leaf, outside `<Routes>` |
| `components/intro/IntroGate.tsx` | the existing `setEnabled(soundOn && mode !== "reduced")` gains `&& isSoundOn()`, plus a subscription so muting mid-intro is heard | — | the landing intro keeps its own cues; it only gains the global mute |

## Deliberately not wired

- **Hover and typing.** uisfx and typeui both ship them; on a dense Kanban board or a
  long job description they become noise.
- **Page scroll.** typeui ships it; wrong for a product people read in.
- **`celebrate`.** Reserved and in the table, but only fired where a celebration already
  exists on screen — the apply success panel uses `submitted`; approval and hire land as
  toasts, which already play `success`. Wiring it anywhere else would mean inventing a moment.
- **Resume AI scoring.** It happens on the server during apply; the client has no
  "AI finished" event for it, so `aiDone` is wired only to search-by-meaning results.
- **`blocked`.** Disabled buttons fire no DOM click, so it is wired only where a real
  refusal has a handler: a disabled option in `Select`.

## Test plan

1. `bun run test` in `client` — the whole existing suite, before and after, to prove nothing moved.
2. New `lib/sound.test.ts`: muted plays nothing; the 50 ms gate drops the second cue;
   reduced motion defaults to off; `playCue` with a broken `AudioContext` does not throw;
   `setSoundOn` persists and notifies.
3. `bun run lint` and `bun run typecheck`.
4. `bun run build` — confirms the bundle check still passes.
5. One manual pass in a visible browser: landing → login → dashboard → board drag →
   apply → toasts → bell → mute from the menu → reload (mute remembered).
