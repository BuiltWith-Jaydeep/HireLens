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
import { qk } from "./queryKeys";

/** The bell asks the server for new notices this often (owner decision, B8). */
export const NOTIFICATIONS_REFETCH_MS = 60_000;

export function useNotifications(userId: string | undefined) {
  return useQuery({
    queryKey: qk.notifications(userId ?? ""),
    queryFn: () => getNotifications(),
    enabled: Boolean(userId),
    refetchInterval: NOTIFICATIONS_REFETCH_MS,
  });
}

/** Unread count for the navbar bell badge. */
export function useUnreadCount(userId: string | undefined) {
  const { data } = useNotifications(userId);
  return data?.filter((n) => !n.read).length ?? 0;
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
