// The command palette (phases.md B13a): Ctrl+K / ⌘K anywhere inside the app, or
// the search button in the top bar (the only way in on a phone) → type a few
// letters → jump to a page, run an action or open a job.
//
// Not an AI feature: pages and actions are filtered here, jobs are a plain
// word search on the server (what it searches depends on who is signed in).
//
// Mounted once in AppShell, so all four roles get it. The list, the arrow keys
// and the listbox semantics come from `cmdk`; the look is ours (design.md §3:
// glass-strong over a dimmed, blurred page; the role accent marks the row).
//
// RULES
//  • It never opens on top of another dialog — that dialog owns the keyboard.
//  • Pages come from NAV[role], the list the sidebar uses: the two can't disagree.
//  • A page's own actions are run by the page (usePageActions), so its confirm
//    and its Undo are never skipped. Nothing destructive is offered here.
//  • Leaving a page that holds unsaved work asks "Discard?" first.
//  • "Recent" lives in this browser only and is wiped at sign-out (lib/recent.ts).
//    A job that can no longer be opened drops out of it.
//  • The job search failing hides the Jobs group; pages and actions keep working.

import { useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { Command } from "cmdk";
import { Presence } from "@radix-ui/react-presence";
import { JOB_STATUS_LABEL, type JobHit, type Role } from "@shared/types";
import { PALETTE_Q_MAX, PALETTE_Q_MIN, SMART_Q_MIN } from "../../lib/api";
import { pushRecent, readRecent, setRecent, type RecentItem } from "../../lib/recent";
import { goHint } from "../../lib/shortcuts";
import { playCue } from "../../lib/sound";
import { useDebounced, useOpenableJobs, usePaletteJobs } from "../../hooks/useSearch";
import { useSessionStore } from "../../stores/sessionStore";
import { useUiStore, type PageAction } from "../../stores/uiStore";
import { cn } from "../../lib/utils";
import { isApple } from "../../lib/utils/platform";
import { ConfirmModal, JobStatusBadge } from "../ui";
import {
  BriefcaseIcon,
  ClockIcon,
  KeyboardIcon,
  LogOutIcon,
  PlusIcon,
  SearchIcon,
  UserPlusIcon,
  UsersIcon,
} from "../ui/icons";
import { NAV } from "./navConfig";

/** Wait this long after the last key before asking the server for jobs. */
const JOBS_DELAY_MS = 250;

interface Entry {
  id: string;
  label: string;
  icon: ReactNode;
  /** Extra words the search finds this row by. */
  keywords?: string;
  hint?: ReactNode;
  run: () => void;
}

/** Where a job opens for each role (the super-admin has no jobs). */
const JOB_ROUTE: Record<Role, ((id: string) => string) | null> = {
  recruiter: (id) => `/recruiter/jobs/${id}/board`,
  admin: (id) => `/admin/jobs/${id}`,
  candidate: (id) => `/jobs/${id}`,
  superadmin: null,
};

/** Every typed word must appear in the row's text. */
function matches(text: string, q: string): boolean {
  const hay = text.toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => hay.includes(word));
}

/** The label with the typed letters in bold. */
function Marked({ text, q }: { text: string; q: string }) {
  const needle = q.trim();
  const at = needle ? text.toLowerCase().indexOf(needle.toLowerCase()) : -1;
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <strong className="font-semibold text-[var(--ink)]">{text.slice(at, at + needle.length)}</strong>
      {text.slice(at + needle.length)}
    </>
  );
}

interface CommandPaletteProps {
  role: Role;
  onSignOut: () => void;
}

export function CommandPalette({ role, onSignOut }: CommandPaletteProps) {
  const open = useUiStore((s) => s.paletteOpen);
  const setOpen = useUiStore((s) => s.setPaletteOpen);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== "k") return;
      // The browser's own Ctrl+K (its search bar) never fires inside the app.
      e.preventDefault();
      const isOpen = useUiStore.getState().paletteOpen;
      // Another dialog owns the keyboard: the palette stays shut.
      // (The palette's own panel, still fading out, does not count.)
      if (
        !isOpen &&
        Array.from(document.querySelectorAll('[role="dialog"][aria-modal="true"]')).some((d) => !d.closest(".hl-palette"))
      )
        return;
      setOpen(!isOpen);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [setOpen]);

  // Signing out or changing page by any other way closes it.
  useEffect(() => () => setOpen(false), [setOpen]);

  // Heard when it opens and when it goes, however it was opened or closed.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open !== wasOpen.current) playCue(open ? "open" : "close");
    wasOpen.current = open;
  }, [open]);

  // Presence keeps the panel mounted while it animates out (160 ms shorter than it came in).
  return (
    <Presence present={open}>
      <Panel role={role} onSignOut={onSignOut} onClose={() => setOpen(false)} closing={!open} />
    </Presence>
  );
}

function Panel({
  role,
  onSignOut,
  onClose,
  closing,
  ref,
}: CommandPaletteProps & { onClose: () => void; closing: boolean; ref?: Ref<HTMLDivElement> }) {
  const user = useSessionStore((s) => s.user);
  const navigate = useNavigate();
  const location = useLocation();
  const pageActions = useUiStore((s) => s.pageActions);
  const unsavedWork = useUiStore((s) => s.unsavedWork);
  const setUnsavedWork = useUiStore((s) => s.setUnsavedWork);

  // The rows arrive 30 ms apart only while the palette is opening, not on every keystroke.
  const [fresh, setFresh] = useState(true);
  useEffect(() => {
    const t = window.setTimeout(() => setFresh(false), 600);
    return () => window.clearTimeout(t);
  }, []);

  const [q, setQ] = useState("");
  const typed = q.trim();
  const asked = useDebounced(typed, JOBS_DELAY_MS);
  const [stored] = useState<RecentItem[]>(() => (user ? readRecent(user.id) : []));
  /** A choice waiting for "Discard your changes?". */
  const [leaving, setLeaving] = useState<(() => void) | null>(null);

  // Focus returns to where it was; the page behind doesn't scroll.
  const cameFrom = useRef<HTMLElement | null>(null);
  useEffect(() => {
    cameFrom.current = document.activeElement as HTMLElement | null;
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
      cameFrom.current?.focus?.();
    };
  }, []);

  // ---- Recent: a job that can no longer be opened drops out ----------------
  const recentJobIds = useMemo(() => stored.flatMap((r) => (r.kind === "job" && r.jobId ? [r.jobId] : [])), [stored]);
  const openable = useOpenableJobs(recentJobIds, true);
  const recent = useMemo(() => {
    // Until the server has answered, the list is shown as it was remembered.
    if (!openable.data) return stored;
    const live = new Map(openable.data.map((j) => [j.id, j]));
    return stored
      .filter((r) => r.kind !== "job" || (r.jobId && live.has(r.jobId)))
      .map((r) => (r.kind === "job" && r.jobId ? { ...r, label: live.get(r.jobId)!.title } : r));
  }, [stored, openable.data]);
  useEffect(() => {
    if (user && openable.data) setRecent(user.id, recent);
  }, [openable.data, recent, user]);

  // ---- Jobs: the server, after two letters ---------------------------------
  const jobRoute = JOB_ROUTE[role];
  const wantsJobs = Boolean(jobRoute) && typed.length >= PALETTE_Q_MIN;
  const jobs = usePaletteJobs(asked, wantsJobs);
  const jobsLoading = wantsJobs && (asked !== typed || jobs.isLoading);
  const jobHits: JobHit[] = wantsJobs && asked === typed && !jobs.isError ? (jobs.data ?? []) : [];

  // ---- What can be chosen --------------------------------------------------
  /** Leave the page — after "Discard?" when it holds unsaved work. */
  const leave = (action: () => void) => {
    if (unsavedWork) setLeaving(() => action);
    else action();
  };
  const go = (to: string, remember?: RecentItem) =>
    leave(() => {
      if (remember && user) pushRecent(user.id, remember);
      onClose();
      navigate(to);
    });

  const pages: Entry[] = NAV[role].map((item) => ({
    id: `page:${item.to}`,
    label: item.label,
    icon: item.icon,
    hint: (item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)) ? "You are here" : goHint(role, item.to),
    run: () => go(item.to, { kind: "page", to: item.to, label: item.label }),
  }));

  const onPage: Entry[] = Object.values(pageActions)
    .flat()
    .map((a: PageAction) => ({
      id: `here:${a.id}`,
      label: a.label,
      icon: a.icon ?? <PlusIcon size={20} />,
      keywords: a.keywords,
      hint: "On this page",
      run: () => {
        onClose();
        a.run();
      },
    }));

  // Only what the sidebar doesn't already offer as a page.
  const roleActions: Entry[] = [
    ...(role === "recruiter"
      ? [{ id: "act:create-job", label: "Create job", icon: <PlusIcon size={20} />, keywords: "new post job posting", run: () => go("/recruiter/jobs/new") }]
      : []),
    ...(role === "admin"
      ? [{ id: "act:add-recruiter", label: "Add recruiter", icon: <UserPlusIcon size={20} />, keywords: "new create invite team", run: () => go("/admin/recruiters?new=1") }]
      : []),
    {
      id: "act:shortcuts",
      label: "Keyboard shortcuts",
      icon: <KeyboardIcon size={20} />,
      keywords: "keys help hotkeys",
      hint: "?",
      run: () => {
        onClose();
        useUiStore.getState().setShortcutsOpen(true);
      },
    },
    {
      id: "act:log-out",
      label: "Log out",
      icon: <LogOutIcon size={20} />,
      keywords: "sign out logout",
      run: () =>
        leave(() => {
          onClose();
          onSignOut();
        }),
    },
  ];

  const canFindCandidates = (role === "recruiter" || role === "admin") && typed.length >= SMART_Q_MIN;
  const findCandidates: Entry | null = canFindCandidates
    ? {
        id: "act:find-candidates",
        label: `Find candidates matching “${typed}”`,
        icon: <UsersIcon size={20} />,
        hint: "Smart search",
        run: () => go(`/${role}/candidates?q=${encodeURIComponent(typed)}`),
      }
    : null;

  const filter = (list: Entry[]) => (typed ? list.filter((e) => matches(`${e.label} ${e.keywords ?? ""}`, typed)) : list);
  const shownPages = filter(pages);
  const shownActions = [...filter([...onPage, ...roleActions]), ...(findCandidates ? [findCandidates] : [])];
  // Recent is the "nothing typed yet" view: never an empty box on the first open.
  const shownRecent: Entry[] = typed
    ? []
    : recent.map((r) => ({
        id: `recent:${r.to}`,
        label: r.label,
        icon: r.kind === "job" ? <BriefcaseIcon size={20} /> : <ClockIcon size={20} />,
        hint: r.kind === "job" ? "Job" : "Page",
        run: () => go(r.to, r),
      }));

  // A failed job search is not "nothing matches" (audit CL-016): its own line, below.
  const jobsFailed = wantsJobs && asked === typed && jobs.isError;
  const nothing =
    shownRecent.length + shownPages.length + shownActions.length + jobHits.length === 0 && !jobsLoading && !jobsFailed;

  const row = (e: Entry) => (
    <Command.Item
      key={e.id}
      value={e.id}
      onSelect={() => {
        playCue("select");
        e.run();
      }}
      className="hl-palette-item"
    >
      <span className="hl-palette-icon" aria-hidden>
        {e.icon}
      </span>
      <span className="min-w-0 flex-1 truncate">
        <Marked text={e.label} q={typed} />
      </span>
      {e.hint && <span className="shrink-0 text-xs text-[var(--ink-muted)]">{e.hint}</span>}
    </Command.Item>
  );

  return createPortal(
    <div
      ref={ref}
      data-state={closing ? "closed" : "open"}
      className={cn("hl-app hl-palette fixed inset-0 z-palette flex items-start justify-center", `role-${role}`)}
    >
      <div className="hl-palette-backdrop absolute inset-0 bg-scrim backdrop-blur-sm" onClick={onClose} aria-hidden />

      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search pages, actions and jobs"
        className={cn(
          "hl-palette-panel glass-strong relative z-10 flex max-h-[85vh] w-full flex-col overflow-hidden",
          // Phone: a full-width sheet from the top. Tablet and up: a centred panel.
          "rounded-t-none r-b-lg sm:mt-[12vh] sm:max-w-xl sm:r-lg"
        )}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            onClose();
          }
          // The typing box keeps the focus: the rows are reached with the arrows.
          if (e.key === "Tab") e.preventDefault();
        }}
      >
        <Command label="Command palette" shouldFilter={false} loop>
          <div className="flex items-center gap-3 border-b border-[var(--glass-border-soft)] px-4">
            <SearchIcon size={20} aria-hidden className="shrink-0 text-[var(--ink-muted)]" />
            <Command.Input
              autoFocus
              value={q}
              onValueChange={(v) => setQ(v.slice(0, PALETTE_Q_MAX))}
              placeholder={jobRoute ? "Search pages, actions and jobs…" : "Search pages and actions…"}
              className="hl-palette-input"
            />
            <button
              type="button"
              onClick={onClose}
              aria-label="Close search"
              className="shrink-0 r-sm px-2 py-1 text-xs font-medium text-[var(--ink-muted)] transition-colors hover:bg-wash-3 hover:text-[var(--ink)]"
            >
              <span className="sm:hidden">Close</span>
              <kbd className="hidden sm:inline">Esc</kbd>
            </button>
          </div>

          <Command.List className="hl-scroll hl-palette-list" data-fresh={fresh}>
            {shownRecent.length > 0 && <Command.Group heading="Recent">{shownRecent.map(row)}</Command.Group>}
            {shownPages.length > 0 && <Command.Group heading="Pages">{shownPages.map(row)}</Command.Group>}
            {shownActions.length > 0 && <Command.Group heading="Actions">{shownActions.map(row)}</Command.Group>}

            {jobsLoading && (
              <Command.Group heading="Jobs">
                <Command.Loading>
                  <div className="flex flex-col gap-1 px-1 pb-1" aria-label="Searching jobs">
                    {[0, 1, 2].map((i) => (
                      <div key={i} className="hl-skeleton h-11" />
                    ))}
                  </div>
                </Command.Loading>
              </Command.Group>
            )}
            {!jobsLoading && jobHits.length > 0 && jobRoute && (
              <Command.Group heading="Jobs">
                {jobHits.map((job) =>
                  row({
                    id: `job:${job.id}`,
                    label: job.title,
                    icon: <BriefcaseIcon size={20} />,
                    hint: (
                      <span className="flex items-center gap-2">
                        <span className="hidden max-w-[10rem] truncate sm:inline">
                          {role === "candidate" ? job.companyName : job.location}
                        </span>
                        {role === "candidate" ? null : <JobStatusBadge status={job.status} size="sm" />}
                        <span className="sr-only">{JOB_STATUS_LABEL[job.status]}</span>
                      </span>
                    ),
                    run: () => {
                      const to = jobRoute(job.id);
                      go(to, { kind: "job", to, label: job.title, jobId: job.id });
                    },
                  })
                )}
              </Command.Group>
            )}

            {jobsFailed && (
              <p className="px-4 py-3 text-center text-sm text-[var(--ink-2)]" role="alert">
                Couldn't search jobs — check your connection and keep typing to try again.
              </p>
            )}

            {nothing && (
              <p className="px-4 py-8 text-center text-sm text-[var(--ink-2)]" role="status">
                Nothing matches “{typed}”. Try a page name{jobRoute ? " or a job title" : ""}.
              </p>
            )}
          </Command.List>

          {/* The keys — hidden on a phone, where there are none. */}
          <div className="hidden items-center gap-4 border-t border-[var(--glass-border-soft)] px-4 py-2 text-xs text-[var(--ink-muted)] sm:flex">
            <span>
              <kbd>↑</kbd> <kbd>↓</kbd> move
            </span>
            <span>
              <kbd>Enter</kbd> open
            </span>
            <span>
              <kbd>Esc</kbd> close
            </span>
          </div>
        </Command>
      </div>

      <ConfirmModal
        open={leaving !== null}
        onClose={() => setLeaving(null)}
        onConfirm={() => {
          const action = leaving;
          setLeaving(null);
          setUnsavedWork(false);
          action?.();
        }}
        title="Discard your changes?"
        description="You have unsaved changes on this page. If you leave now, they'll be lost."
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        destructive
      />
    </div>,
    document.body
  );
}

/** The top bar's way in — and how people learn the shortcut exists. */
export function PaletteButton() {
  const setOpen = useUiStore((s) => s.setPaletteOpen);
  const shortcut = isApple() ? "⌘K" : "Ctrl K";
  return (
    <button
      type="button"
      onClick={() => setOpen(true)}
      aria-label="Search"
      aria-keyshortcuts={isApple() ? "Meta+K" : "Control+K"}
      title={`Search (${shortcut})`}
      className={cn(
        "flex h-10 shrink-0 items-center gap-2 r-md text-sm text-[var(--ink-muted)] transition-colors hover:bg-wash-3 hover:text-[var(--ink)]",
        "w-10 justify-center md:w-auto md:justify-start md:border md:border-[var(--glass-border-soft)] md:bg-wash-1 md:px-3"
      )}
    >
      <SearchIcon size={20} aria-hidden />
      {/* The name "Search" matches the visible word. The key hint is drawn by CSS, not
          read (aria-keyshortcuts already says it), so the name matches the visible label. */}
      <span className="hidden md:inline">Search</span>
      <kbd aria-hidden data-key={shortcut} className="hidden before:content-[attr(data-key)] md:inline" />
    </button>
  );
}
