// "View in browser" (phases.md B15): the animated copy of an email that holds
// no code and no person's name — the capacity notice and a job's closing
// report. Everything shown comes from the signed link itself; an old or
// changed link shows "expired".

import { motion, useReducedMotion } from "framer-motion";
import { Link, useParams } from "react-router-dom";
import { Card, ErrorState, PageHeader, Skeleton } from "../../components/ui";
import { useEmailView } from "../../hooks/useEmailUpdates";
import { ApiError, type EmailView } from "../../lib/api";

const HEADLINE: Record<EmailView["kind"], { eyebrow: string; title: string; text: string }> = {
  "capacity-reached": {
    eyebrow: "Capacity reached",
    title: "Every seat has a candidate",
    text: "The number of selected candidates reached the job's vacancies. The job stays open until someone closes it.",
  },
  "job-closed": {
    eyebrow: "Job closed",
    title: "The closing report",
    text: "How this job ended — counts only, no candidate names.",
  },
};

const SHADES = ["var(--role)", "var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)"];

export default function EmailViewPage() {
  const { token } = useParams();
  const view = useEmailView(token);
  const still = useReducedMotion();
  const rise = (i: number) =>
    still ? {} : { initial: { opacity: 0, y: 16 }, animate: { opacity: 1, y: 0 }, transition: { delay: 0.12 * i, duration: 0.5 } };

  if (view.isLoading) {
    return (
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  // Only the server's 404 means "old or changed link"; a network or server
  // failure is not an expired link, and it can be tried again (audit CL-014).
  const expired = view.error instanceof ApiError && view.error.status === 404;
  if (view.isError && !expired) {
    return (
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
        <ErrorState error={view.error} onRetry={() => void view.refetch()} />
      </div>
    );
  }
  if (view.isError || !view.data) {
    return (
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
        <PageHeader title="This link has expired" description="A link from an email works for 24 hours." />
        <Card>
          <p className="text-[var(--ink-muted)]">
            The numbers are still in HireLens.{" "}
            <Link to="/login" className="font-semibold underline">
              Sign in
            </Link>{" "}
            to see them.
          </p>
        </Card>
      </div>
    );
  }

  const data = view.data;
  const head = HEADLINE[data.kind];
  const total = data.split?.parts.reduce((sum, p) => sum + p.value, 0) ?? 0;
  const pct = data.meter && data.meter.of > 0 ? Math.min(100, Math.round((data.meter.value / data.meter.of) * 100)) : 0;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <motion.div {...rise(0)}>
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-[var(--ink-muted)]">{head.eyebrow}</p>
        <PageHeader title={head.title} description={`"${data.title}" — ${head.text}`} />
      </motion.div>

      {data.meter && (
        <motion.div {...rise(1)}>
          <Card>
            <div className="flex items-center justify-between text-sm font-semibold text-[var(--ink)]">
              <span>{data.meter.label}</span>
              <span>
                {data.meter.value} of {data.meter.of}
              </span>
            </div>
            <div className="mt-3 h-3 overflow-hidden rounded-full bg-shade-2">
              <motion.div
                className="h-full rounded-full"
                style={{ background: "var(--role)" }}
                initial={still ? false : { width: 0 }}
                animate={{ width: `${pct}%` }}
                transition={{ delay: 0.3, duration: 0.9, ease: "easeOut" }}
              />
            </div>
          </Card>
        </motion.div>
      )}

      {data.split && total > 0 && (
        <motion.div {...rise(2)}>
          <Card>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--ink-muted)]">{data.split.title}</p>
            <div className="mt-3 flex h-4 overflow-hidden rounded-full bg-shade-2">
              {data.split.parts
                .filter((p) => p.value > 0)
                .map((p, i) => (
                  <motion.div
                    key={p.label}
                    title={`${p.label}: ${p.value}`}
                    style={{ background: SHADES[i % SHADES.length] }}
                    initial={still ? false : { width: 0 }}
                    animate={{ width: `${(p.value / total) * 100}%` }}
                    transition={{ delay: 0.4 + i * 0.12, duration: 0.7, ease: "easeOut" }}
                  />
                ))}
            </div>
            <ul className="mt-4 grid gap-2 sm:grid-cols-2">
              {data.split.parts.map((p, i) => (
                <li key={p.label} className="flex items-center justify-between gap-3 text-sm text-[var(--ink)]">
                  <span className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 r-xs" style={{ background: SHADES[i % SHADES.length] }} aria-hidden />
                    {p.label}
                  </span>
                  <span className="font-bold">{p.value}</span>
                </li>
              ))}
            </ul>
          </Card>
        </motion.div>
      )}

      {data.table && data.table.rows.length > 0 && (
        <motion.div {...rise(3)}>
          <Card>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--ink-muted)]">{data.table.title}</p>
            <ul className="mt-2 divide-y divide-shade-2">
              {data.table.rows.map((r) => (
                <li key={r.label} className="flex items-center justify-between py-2.5 text-sm text-[var(--ink)]">
                  <span>{r.label}</span>
                  <span className="font-bold">{r.value}</span>
                </li>
              ))}
            </ul>
          </Card>
        </motion.div>
      )}

      <p className="text-sm text-[var(--ink-muted)]">
        This page shows only what the email's link carried and stops working 24 hours after the email was sent.{" "}
        <Link to="/login" className="font-semibold underline">
          Sign in
        </Link>{" "}
        for the full picture.
      </p>
    </div>
  );
}
