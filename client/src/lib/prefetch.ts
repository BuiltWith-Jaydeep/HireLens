// Warm a page before it is opened (Phase 6): when a link is hovered or focused
// for a moment, fetch the page's code and the data it will ask for first, so
// the click shows content at once. Nothing here changes what a page does — the
// page still runs its own queries; a fresh answer in the cache is just reused.
//
// It stays out of the way: not on touch screens, not with Data Saver or a slow
// connection, a short pause before it starts (a mouse passing over a link starts
// nothing), and a failed warm-up is silent — the page then loads as it always did.

import { useCallback, useEffect, useRef } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { Role } from "@shared/types";
import {
  getApplications,
  getExamResults,
  getJob,
  getJobOverview,
  getMyApplications,
  getProfile,
  getRecruiterApplications,
  getRecruiterJobs,
} from "./api";
import { qk } from "../hooks/queryKeys";
import { useSessionStore } from "../stores/sessionStore";

/** Milliseconds a pointer must rest on a link before anything is fetched. */
export const PREFETCH_DELAY_MS = 100;
/** A warmed answer is reused for this long (the same as the app's default stale time). */
const WARM_STALE_MS = 30_000;

/** Page code by route. The same modules App.tsx loads, so the browser shares the files. */
const CHUNKS: [RegExp, () => Promise<unknown>][] = [
  [/^\/app$/, () => import("../pages/candidate/CandidateDashboard")],
  [/^\/app\/applications$/, () => import("../pages/candidate/MyApplications")],
  [/^\/app\/applications\/[^/]+$/, () => import("../pages/candidate/ApplicationDetail")],
  [/^\/app\/profile$/, () => import("../pages/candidate/CandidateProfile")],
  [/^\/jobs$/, () => import("../pages/public/PublicJobList")],
  [/^\/jobs\/[^/]+$/, () => import("../pages/public/JobDetail")],
  [/^\/recruiter$/, () => import("../pages/recruiter/RecruiterDashboard")],
  [/^\/recruiter\/jobs$/, () => import("../pages/recruiter/ManageJobs")],
  [/^\/recruiter\/jobs\/[^/]+\/board$/, () => import("../pages/recruiter/KanbanBoard")],
  [/^\/recruiter\/analytics$/, () => import("../pages/recruiter/RecruiterAnalytics")],
  [/^\/admin$/, () => import("../pages/admin/AdminDashboard")],
  [/^\/admin\/jobs$/, () => import("../pages/admin/AdminJobs")],
  [/^\/admin\/jobs\/[^/]+$/, () => import("../pages/admin/AdminJobDetail")],
  [/^\/admin\/recruiters$/, () => import("../pages/admin/Recruiters")],
  [/^\/admin\/users$/, () => import("../pages/admin/UserManagement")],
  [/^\/admin\/analytics$/, () => import("../pages/admin/OrgAnalytics")],
  [/^\/admin\/company$/, () => import("../pages/admin/CompanyProfile")],
  [/^\/(recruiter|admin)\/candidates$/, () => import("../pages/shared/FindCandidates")],
  [/^\/(app|recruiter|admin|super)\/notifications$/, () => import("../pages/shared/NotificationsPage")],
  [/^\/(app|recruiter|admin)\/account$/, () => import("../pages/shared/AccountPage")],
  [/^\/(admin|super)\/audit$/, () => import("../pages/shared/AuditLogPage")],
  [/^\/super$/, () => import("../pages/super/SuperDashboard")],
  [/^\/super\/requests$/, () => import("../pages/super/SuperRequests")],
  [/^\/super\/companies$/, () => import("../pages/super/SuperCompanies")],
  [/^\/super\/industries$/, () => import("../pages/super/SuperIndustries")],
  [/^\/super\/templates$/, () => import("../pages/super/SuperTemplates")],
  [/^\/super\/lookups$/, () => import("../pages/super/SuperLookups")],
  [/^\/super\/settings$/, () => import("../pages/super/SuperSettings")],
  [/^\/super\/ai$/, () => import("../pages/super/SuperAiUsage")],
  [/^\/super\/email$/, () => import("../pages/super/SuperEmail")],
  [/^\/super\/health$/, () => import("../pages/super/SuperHealth")],
];

/** The page code for a path, or undefined for a page that has none to warm. */
export function chunkFor(path: string): (() => Promise<unknown>) | undefined {
  const clean = path.split(/[?#]/)[0] ?? path;
  return CHUNKS.find(([pattern]) => pattern.test(clean))?.[1];
}

interface Viewer {
  id: string;
  role: Role;
}

/** Ask for the data a page asks for first. Keys and functions are the pages' own. */
export function warmData(qc: QueryClient, viewer: Viewer, path: string): void {
  const clean = path.split(/[?#]/)[0] ?? path;
  const warm = (queryKey: readonly unknown[], queryFn: () => Promise<unknown>) =>
    void qc.prefetchQuery({ queryKey, queryFn, staleTime: WARM_STALE_MS });

  let m: RegExpMatchArray | null;
  if (viewer.role === "candidate") {
    if (clean === "/app" || clean === "/app/applications") warm(qk.myApplications(viewer.id), () => getMyApplications());
    else if (clean === "/app/profile") warm(qk.profile(viewer.id), () => getProfile());
  }
  if (viewer.role === "recruiter") {
    if (clean === "/recruiter" || clean === "/recruiter/jobs") warm(qk.recruiterJobs(viewer.id), () => getRecruiterJobs());
    if (clean === "/recruiter") warm(qk.recruiterApplications(viewer.id), () => getRecruiterApplications());
    if ((m = clean.match(/^\/recruiter\/jobs\/([^/]+)\/board$/))) {
      const id = m[1]!;
      warm([...qk.job(id), viewer.id], () => getJob(id));
      warm(qk.applications(id), () => getApplications(id));
      warm(qk.examResults(id), () => getExamResults(id));
    }
  }
  if (viewer.role === "admin" && (m = clean.match(/^\/admin\/jobs\/([^/]+)$/))) {
    const id = m[1]!;
    warm(qk.jobOverview(id), () => getJobOverview(id));
    warm(qk.applications(id), () => getApplications(id));
    warm(qk.examResults(id), () => getExamResults(id));
  }
  if ((m = clean.match(/^\/jobs\/([^/]+)$/))) {
    const id = m[1]!;
    warm([...qk.job(id), viewer.id], () => getJob(id));
  }
}

/** False on touch screens, with Data Saver, or on a slow connection. */
export function canWarm(): boolean {
  if (typeof window === "undefined") return false;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (conn?.saveData) return false;
  if (conn?.effectiveType && /(^|-)2g$/.test(conn.effectiveType)) return false;
  if (typeof window.matchMedia === "function" && window.matchMedia("(hover: none)").matches) return false;
  return true;
}

/**
 * `const warm = usePrefetcher();` then `<Link to={p} {...warm(p)} />`: after a
 * short rest on the link (or keyboard focus) its page code and data are fetched.
 */
export function usePrefetcher() {
  const qc = useQueryClient();
  const user = useSessionStore((s) => s.user);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const open = timers.current;
    return () => {
      for (const t of open.values()) clearTimeout(t);
      open.clear();
    };
  }, []);

  return useCallback(
    (path: string) => {
      const stop = () => {
        const t = timers.current.get(path);
        if (t) clearTimeout(t);
        timers.current.delete(path);
      };
      const start = () => {
        if (timers.current.has(path) || !canWarm()) return;
        timers.current.set(
          path,
          setTimeout(() => {
            timers.current.delete(path);
            void chunkFor(path)?.()?.catch(() => undefined);
            if (user) warmData(qc, { id: user.id, role: user.role }, path);
            else if (/^\/jobs\/[^/]+$/.test(path)) warmData(qc, { id: "", role: "candidate" }, path);
          }, PREFETCH_DELAY_MS)
        );
      };
      return { onMouseEnter: start, onFocus: start, onMouseLeave: stop, onBlur: stop };
    },
    [qc, user]
  );
}
