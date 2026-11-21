// Find candidates — 🧑‍💼 recruiter (/recruiter/candidates) · 🛡️ company admin
// (/admin/candidates). Search by meaning over everyone who ever applied
// (phases.md B13b): a recruiter searches the applicants of their OWN jobs, an
// admin those of the whole company — rejected, withdrawn and closed-job
// applicants included, so a past applicant can be found again for a new role.
//
// One row per PERSON: their best-matching application, with how many others
// they sent. A row opens that job's board with the person's panel open.
// People whose name or email contains the words come first; the rest are
// found by what their resume means. No score is shown — the list only orders.
//
// The search runs when it is SUBMITTED (Enter / the button), never while
// typing: a new search is one AI call and counts against the hour's limit.
// The words and the page live in the URL, so Back and a shared link work.

import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import type { CandidateHit } from "@shared/types";
import { SMART_Q_MAX, SMART_Q_MIN } from "../../lib/api";
import { useCandidateSearch } from "../../hooks/useSearch";
import { useSessionStore } from "../../stores/sessionStore";
import {
  Avatar,
  Badge,
  Banner,
  Button,
  Card,
  DataTable,
  EmptyState,
  PageHeader,
  Pagination,
  SkeletonTable,
  StageBadge,
  StateWrapper,
  type Column,
} from "../../components/ui";
import { SearchIcon, SparklesIcon, UsersIcon } from "../../components/ui/icons";
import { timeAgo } from "../../lib/utils/format";
import { playCue } from "../../lib/sound";

/** Shown while the box is empty: what "by meaning" can do. */
const EXAMPLES = ["backend engineer who worked with payments", "tests software for bugs", "customer service in a store"];

const columns: Column<CandidateHit>[] = [
  {
    key: "candidate",
    header: "Candidate",
    hideOnCard: true,
    cell: (c) => (
      <div className="flex min-w-0 items-center gap-3">
        <Avatar name={c.name} size="sm" />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-[var(--ink)]">{c.name}</p>
          <p className="truncate text-xs text-[var(--ink-muted)]">{c.email}</p>
        </div>
      </div>
    ),
  },
  {
    key: "application",
    header: "Applied to",
    cell: (c) => (
      <div className="min-w-0">
        <p className="truncate text-sm text-[var(--ink)]">{c.jobTitle}</p>
        <p className="text-xs text-[var(--ink-muted)]">
          {timeAgo(c.appliedAt)}
          {c.otherApplications > 0
            ? ` · +${c.otherApplications} other application${c.otherApplications === 1 ? "" : "s"}`
            : ""}
        </p>
      </div>
    ),
  },
  { key: "stage", header: "Stage", cell: (c) => <StageBadge stage={c.stage} /> },
  {
    key: "by",
    header: "Found by",
    cell: (c) =>
      c.by === "name" ? (
        <Badge size="sm" color="var(--info)">
          Name
        </Badge>
      ) : c.by === "words" ? (
        <Badge size="sm" color="var(--success)">
          Found in resume
        </Badge>
      ) : (
        <Badge size="sm" color="var(--role)">
          Meaning
        </Badge>
      ),
  },
];

export default function FindCandidates() {
  const user = useSessionStore((s) => s.user);
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const asked = (params.get("q") ?? "").trim();
  const page = Math.max(1, Number(params.get("page")) || 1);

  const search = useCandidateSearch(asked, page);
  const data = asked.length >= SMART_Q_MIN ? search.data : undefined;
  const pageCount = data ? Math.ceil(data.total / data.pageSize) : 0;
  const isAdmin = user?.role === "admin";

  const submit = (words: string) => {
    const next = words.trim();
    setParams(next ? { q: next } : {}, { replace: false });
  };
  const goToPage = (next: number) => {
    setParams(
      (prev) => {
        const out = new URLSearchParams(prev);
        if (next <= 1) out.delete("page");
        else out.set("page", String(next));
        return out;
      },
      { replace: false }
    );
    window.scrollTo({ top: 0 });
  };
  // Search by meaning is the one place the person waits on the AI and sees the
  // answer land, so it is the one place `aiDone` is heard. Read-only.
  const heardFor = useRef<string | null>(null);
  useEffect(() => {
    const key = `${asked}#${page}`;
    if (!data || data.smart !== "used" || heardFor.current === key) return;
    heardFor.current = key;
    playCue("aiDone");
  }, [data, asked, page]);

  // A page past the end (an old link): go to the last one.
  useEffect(() => {
    if (data && data.total > 0 && page > pageCount) goToPage(pageCount);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, page, pageCount]);

  const open = (c: CandidateHit) =>
    navigate(
      isAdmin
        ? `/admin/jobs/${c.jobId}?candidate=${encodeURIComponent(c.applicationId)}`
        : `/recruiter/jobs/${c.jobId}/board?candidate=${encodeURIComponent(c.applicationId)}`
    );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Find candidates"
        description={
          isAdmin
            ? "Search everyone who applied to your company's jobs — by name, or by what their resume says."
            : "Search everyone who applied to your jobs — by name, or by what their resume says."
        }
      />

      {/* Keyed by the words in the URL: the palette (or Back) can change them while this page is open. */}
      <SearchBox key={asked} asked={asked} onSubmit={submit} />

      {data?.smart === "busy" && (
        <Banner tone="warning">
          <strong>Smart search is busy — try again in a minute.</strong> These results are by name, email and the exact
          words in a resume only.
        </Banner>
      )}
      {data?.smart === "limit" && (
        <Banner tone="warning">
          <strong>You've used this hour's smart searches.</strong> These results are by name, email and the exact words in
          a resume only; a search you already made still works.
        </Banner>
      )}

      {asked.length < SMART_Q_MIN ? (
        <EmptyState
          icon={<UsersIcon size={24} />}
          title="Search your applicants"
          description={
            isAdmin
              ? "Everyone who applied to any of your company's jobs is here — also people who were rejected or whose job has closed. Describe who you need and open their application."
              : "Everyone who applied to any of your jobs is here — also people who were rejected or whose job has closed. Describe who you need and open their application."
          }
        />
      ) : (
        <StateWrapper
          isLoading={search.isLoading}
          isError={search.isError}
          error={search.error}
          data={data?.items}
          onRetry={() => search.refetch()}
          loading={<SkeletonTable rows={5} />}
          empty={
            <EmptyState
              icon={<SearchIcon size={24} />}
              title={`Nobody matches “${asked}”`}
              description="Try other words for the same idea, a broader description, one exact word from a resume, or a name. Only people who applied to jobs you can see are searched."
              action={{ label: "Clear the search", onClick: () => submit("") }}
            />
          }
        >
          {(rows) => (
            <div className="flex flex-col gap-4">
              <p className="text-sm text-[var(--ink-2)]" role="status">
                {data!.total} {data!.total === 1 ? "person" : "people"} found
                {pageCount > 1 ? ` — page ${page} of ${pageCount}` : ""}. Open a row to see their application.
              </p>
              <DataTable
                columns={columns}
                rows={rows}
                rowKey={(c) => c.candidateId}
                onRowClick={open}
                cardTitle={(c) => c.name}
                caption="Candidates matching your search"
              />
              <Pagination page={page} pageCount={pageCount} onChange={goToPage} label="Candidate results" />
            </div>
          )}
        </StateWrapper>
      )}
    </div>
  );
}

/** The search field, its hint and the example chips. */
function SearchBox({ asked, onSubmit: submit }: { asked: string; onSubmit: (words: string) => void }) {
  const [text, setText] = useState(asked);
  const tooShort = text.trim().length > 0 && text.trim().length < SMART_Q_MIN;
  return (
    <Card className="flex flex-col gap-3">
      <form noValidate
        role="search"
        className="flex flex-col gap-3 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim().length >= SMART_Q_MIN) submit(text);
        }}
      >
        <div className="relative flex-1">
          <SearchIcon
            size={20}
            aria-hidden
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--ink-muted)]"
          />
          <input
            type="search"
            value={text}
            maxLength={SMART_Q_MAX}
            onChange={(e) => setText(e.target.value)}
            placeholder="Describe who you're looking for, or type a name"
            aria-label="Search candidates"
            aria-describedby="find-candidates-hint"
            className="hl-input h-12 pl-11 text-base"
            autoFocus
          />
        </div>
        <Button type="submit" disabled={text.trim().length < SMART_Q_MIN} leftIcon={<SparklesIcon size={16} />}>
          Search
        </Button>
      </form>
      <p id="find-candidates-hint" className="text-xs text-[var(--ink-muted)]">
        {tooShort
          ? `Type at least ${SMART_Q_MIN} letters.`
          : "Smart search reads what a resume means, not only its exact words — describe the person you need."}
      </p>
      {!asked && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-[var(--ink-muted)]">Try:</span>
          {EXAMPLES.map((example) => (
            <button
              key={example}
              type="button"
              onClick={() => submit(example)}
              className="rounded-full border border-[var(--glass-border-soft)] bg-wash-2 px-3 py-1 text-xs font-medium text-[var(--ink-2)] transition-colors hover:bg-surface-solid/80 hover:text-[var(--ink)]"
            >
              {example}
            </button>
          ))}
        </div>
      )}
    </Card>
  );
}
