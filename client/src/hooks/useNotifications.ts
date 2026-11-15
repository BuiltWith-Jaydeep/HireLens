// Notification hooks. Mark-as-read is optimistic so the unread badge updates
// instantly (pages-and-dataflow.md §9). The list is the signed-in user's own
// (the server reads the cookie); `userId` only keys the cache per user.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  markNotificationsUnread,
} from "../lib/api";
import type { AppNotification } from "@shared/types";
import { invalidateHiringScreens, qk } from "./queryKeys";

/** The bell asks the server for new notices this often while the tab is
 *  visible, and also refetches on window focus (bug batch 2026-10-18). */
export const NOTIFICATIONS_REFETCH_MS = 15_000;

export function useNotifications(userId: string | undefined) {
  const qc = useQueryClient();
  const queryKey = qk.notifications(userId ?? "");
  return useQuery({
    queryKey,
    queryFn: async () => {
      const next = await getNotifications();
      // A notice that wasn't in the last answer means somebody else changed
      // something (a move, a withdrawal, a new applicant): the open hiring
      // screens are read again, so they catch up within one poll.
      const seen = qc.getQueryData<AppNotification[]>(queryKey);
      if (seen && next.some((n) => !seen.some((s) => s.id === n.id))) invalidateHiringScreens(qc);
      return next;
    },
    enabled: Boolean(userId),
    refetchInterval: NOTIFICATIONS_REFETCH_MS,
    // S-012: not while the tab is hidden, and a second look inside the same minute
    // (another component, a focus) reuses the answer instead of asking again.
    refetchIntervalInBackground: false,
    staleTime: NOTIFICATIONS_REFETCH_MS - 5_000,
    refetchOnWindowFocus: true,
  });
}

export function useMarkNotificationRead(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => markNotificationRead(id),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: qk.notifications(userId) });
      const previous = qc.getQueryData<AppNotification[]>(qk.notifications(userId));
      qc.setQueryData<AppNotification[]>(qk.notifications(userId), (old) =>
        (old ?? []).map((n) => (n.id === id ? { ...n, read: true } : n))
      );
      return { previous };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.previous) qc.setQueryData(qk.notifications(userId), ctx.previous);
    },
    // Re-read what the server saved: a refetch that was already on its way
    // when the row was clicked must not bring the old "unread" back.
    onSettled: () => {
      qc.invalidateQueries({ queryKey: qk.notifications(userId) });
    },
  });
}

export function useMarkAllRead(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => markAllNotificationsRead(),
    onMutate: async () => {
      await qc.cancelQueries({ queryKey: qk.notifications(userId) });
      const previous = qc.getQueryData<AppNotification[]>(qk.notifications(userId));
      qc.setQueryData<AppNotification[]>(qk.notifications(userId), (old) =>
        (old ?? []).map((n) => ({ ...n, read: true }))
      );
      return { previous };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.previous) qc.setQueryData(qk.notifications(userId), ctx.previous);
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: qk.notifications(userId) });
    },
  });
}

/** Undo for "Mark all read". */
export function useMarkUnread(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) => markNotificationsUnread(ids),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: qk.notifications(userId) });
    },
  });
}
