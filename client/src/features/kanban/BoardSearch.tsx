// The Kanban board's search box (phases.md B13b) — used by the recruiter's
// board and the admin's read-only one.
//
// THREE KINDS OF MATCH, WORDS FIRST (owner decisions 2026-10-04):
//   • a name or an email — found here, at once, while typing (no request);
//   • the typed words IN a resume — asked of the server on Enter: "chess"
//     finds the resume that says chess (every typed word must be there);
//   • what a resume MEANS — the same request: "tests software for bugs" finds
//     the QA engineer whose resume never uses those words.
// The board lights the matches up and dims the rest; nothing moves.
//
// When the AI can't be asked (busy, or this hour's smart searches are used
// up) the box says so and the name and exact-word matches still work —
// nothing fails.

import { useEffect, useMemo, useState } from "react";
import type { Application } from "@shared/types";
import { SMART_Q_MAX, SMART_Q_MIN } from "../../lib/api";
import { useApplicantSearch } from "../../hooks/useSearch";
import { Button, Card } from "../../components/ui";
import { SearchIcon, SparklesIcon, XIcon } from "../../components/ui/icons";

/** Letters needed before names are matched. */
const NAME_MIN = 2;

interface BoardSearchProps {
  jobId: string;
  apps: Application[];
  /** The matching application ids, or null when nothing is being searched. */
  onHighlight: (ids: ReadonlySet<string> | null) => void;
}

export function BoardSearch({ jobId, apps, onHighlight }: BoardSearchProps) {
  const [text, setText] = useState("");
  /** The words last sent to the server (Enter). Typing again clears them. */
  const [asked, setAsked] = useState("");
  const typed = text.trim();
  const smart = useApplicantSearch(jobId, asked);
  const answered = asked !== "" && asked === typed ? smart.data : undefined;

  const byName = useMemo(() => {
    if (typed.length < NAME_MIN) return [];
    const needle = typed.toLowerCase();
    return apps.filter((a) => a.candidateName.toLowerCase().includes(needle) || a.candidateEmail.toLowerCase().includes(needle)).map((a) => a.id);
  }, [apps, typed]);

  const matched = useMemo(() => {
    if (typed.length < NAME_MIN) return null;
    const onBoard = new Set(apps.map((a) => a.id));
    return new Set([...byName, ...(answered?.ids ?? []).filter((id) => onBoard.has(id))]);
  }, [apps, byName, answered, typed]);

  // A Set is a new object on every render: tell the board only when its content changes.
  const signature = matched ? [...matched].sort().join(",") : null;
  useEffect(() => {
    onHighlight(matched);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);
  useEffect(() => () => onHighlight(null), [onHighlight]);

  const clear = () => {
    setText("");
    setAsked("");
  };
  const canAsk = typed.length >= SMART_Q_MIN && asked !== typed;
  const loading = asked !== "" && asked === typed && smart.isFetching;
  const failed = asked !== "" && asked === typed && smart.isError;

  /** Where the matches sit — useful on a phone, which shows one stage at a time. */
  const places = useMemo(() => {
    if (!matched || matched.size === 0) return "";
    const counts = new Map<string, number>();
    for (const a of apps) if (matched.has(a.id)) counts.set(a.stage.name, (counts.get(a.stage.name) ?? 0) + 1);
    return [...counts].map(([stage, n]) => `${stage} (${n})`).join(" · ");
  }, [apps, matched]);

  return (
    <Card padded={false} className="flex flex-col gap-2 p-3">
      <form noValidate
        role="search"
        className="flex flex-col gap-2 sm:flex-row sm:items-center"
        onSubmit={(e) => {
          e.preventDefault();
          if (typed.length >= SMART_Q_MIN) setAsked(typed);
        }}
      >
        <div className="relative flex-1">
          <SearchIcon
            size={16}
            aria-hidden
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-muted)]"
          />
          <input
            type="search"
            value={text}
            maxLength={SMART_Q_MAX}
            onChange={(e) => {
              setText(e.target.value);
              setAsked("");
            }}
            placeholder="Find applicants — a name, or what you're looking for"
            aria-label="Search this job's applicants"
            aria-describedby="board-search-status"
            className="hl-input pl-10"
          />
        </div>
        <div className="flex items-center gap-2">
          <span
            className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold"
            style={{ background: "var(--role-soft)", color: "var(--role)" }}
            title="Press Enter to search resumes — the typed words, and what they mean"
          >
            <SparklesIcon size={16} aria-hidden />
            Smart search
          </span>
          <Button type="submit" size="sm" variant="secondary" disabled={!canAsk} loading={loading}>
            Search resumes
          </Button>
        </div>
      </form>

      <div id="board-search-status" role="status" className="flex min-h-5 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--ink-2)]">
        {typed.length < NAME_MIN && (
          <span className="text-[var(--ink-muted)]">
            Type a name to find someone, or describe who you need — “worked with payments” — and press Enter.
          </span>
        )}
        {matched && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-wash-3 py-0.5 pl-2.5 pr-1 font-semibold text-[var(--ink)]">
            {matched.size} {matched.size === 1 ? "match" : "matches"}
            <button
              type="button"
              onClick={clear}
              className="inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-medium text-[var(--ink-2)] transition-colors hover:bg-surface-solid hover:text-[var(--ink)]"
            >
              <XIcon size={16} aria-hidden />
              Clear
            </button>
          </span>
        )}
        {places && <span>{places}</span>}
        {matched && canAsk && !loading && <span className="text-[var(--ink-muted)]">Names only so far — press Enter to search inside resumes.</span>}
        {loading && <span>Reading resumes…</span>}
        {answered?.smart === "busy" || failed ? (
          <span style={{ color: "var(--warning)" }}>Smart search is busy — try again in a minute. Showing names and exact words only.</span>
        ) : null}
        {answered?.smart === "limit" && (
          <span style={{ color: "var(--warning)" }}>You've used this hour's smart searches. Showing names and exact words only.</span>
        )}
        {answered?.smart === "used" && answered.unsearchable > 0 && (
          <span className="text-[var(--ink-muted)]">
            {answered.unsearchable} {answered.unsearchable === 1 ? "resume" : "resumes"} can't be searched by meaning yet (not read, or a scan).
          </span>
        )}
      </div>
    </Card>
  );
}
