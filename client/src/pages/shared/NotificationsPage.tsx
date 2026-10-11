// Notifications — 🧑 Candidate + 🧑‍💼 Recruiter + 🛡️ Admin (same pattern, role
// accent comes from the layout). pages-and-dataflow.md §9 / §21.
// Each row carries its kind (e.g. "Capacity reached") and deep-links to the
// job or application it's about.
//
// Rule 5 is the star: an empty list is an ACHIEVEMENT ("You're all caught
// up 🎉"), not a "no data" message. Mark-as-read is optimistic.

import { useNavigate } from "react-router-dom";
import {
  useMarkAllRead,
  useMarkUnread,
  useMarkNotificationRead,
  useNotifications,
} from "../../hooks/useNotifications";
import { useSessionStore } from "../../stores/sessionStore";
import { usePageActions } from "../../hooks/usePalette";
import { toast } from "../../stores/uiStore";
import {
  AchievementState,
  Button,
  PageHeader,
  SkeletonRows,
  StateWrapper,
  humanizeError,
} from "../../components/ui";
import { BellIcon, CheckIcon } from "../../components/ui/icons";
import { timeAgo } from "../../lib/utils/format";
import type { AppNotification } from "@shared/types";
import { NOTIFICATION_KIND_LABEL } from "@shared/types";
import { cn } from "../../lib/utils";
import { EmailUpdatesSwitch } from "../../components/shared/EmailUpdatesSwitch";

export default function NotificationsPage() {
  const user = useSessionStore((s) => s.user);
  const navigate = useNavigate();
  const query = useNotifications(user?.id);
  const markRead = useMarkNotificationRead(user?.id ?? "");
  const markAll = useMarkAllRead(user?.id ?? "");
  const markUnread = useMarkUnread(user?.id ?? "");
  // The optimistic change is rolled back on a failure; say why (Rule 9.3, audit CL-017).
  const failed = (what: string) => (err: unknown) => {
    const { message, action } = humanizeError(err);
    toast.error(what, `${message} ${action}`);
  };
  const markOneRead = (id: string) =>
    markRead.mutate(id, { onError: failed("Couldn't mark it as read") });
  const markAllWithUndo = () => {
    const ids = query.data?.filter((n) => !n.read).map((n) => n.id) ?? [];
    markAll.mutate(undefined, {
      onSuccess: () =>
        toast.undo(
          `Marked ${ids.length} notification${ids.length === 1 ? "" : "s"} as read`,
          undefined,
          () => markUnread.mutate(ids, { onError: failed("Couldn't undo that") })
        ),
      onError: failed("Couldn't mark them all as read"),
    });
  };

  const unread = query.data?.filter((n) => !n.read).length ?? 0;
  // Ctrl+K offers it too (B13a) — through this page's own handler, so the Undo stays.
  usePageActions(
    unread > 0
      ? [{ id: "mark-all-read", label: "Mark all read", icon: <CheckIcon size={18} />, keywords: "notifications clear", run: markAllWithUndo }]
      : []
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Notifications"
        description={
          unread > 0
            ? `${unread} unread ${unread === 1 ? "update" : "updates"}`
            : "Updates about your jobs and applications appear here."
        }
        action={
          unread > 0 ? (
            <Button
              variant="secondary"
              onClick={markAllWithUndo}
              loading={markAll.isPending}
              leftIcon={<CheckIcon size={16} />}
            >
              Mark all read
            </Button>
          ) : undefined
        }
      />

      <StateWrapper
        isLoading={query.isLoading}
        isError={query.isError}
        error={query.error}
        data={query.data}
        onRetry={() => query.refetch()}
        loading={<SkeletonRows count={4} />}
        empty={
          <AchievementState
            title="You're all caught up 🎉"
            description="No new notifications. We'll let you know the moment something changes."
          />
        }
      >
        {(rows) => (
          <ul className="flex flex-col gap-3">
            {rows.map((n) => (
              <li key={n.id}>
                <NotificationRow
                  notification={n}
                  onOpen={() => {
                    if (!n.read) markOneRead(n.id);
                    if (n.href) navigate(n.href);
                  }}
                  onMarkRead={() => markOneRead(n.id)}
                />
              </li>
            ))}
          </ul>
        )}
      </StateWrapper>

      {user?.role === "recruiter" && <EmailUpdatesSwitch />}
    </div>
  );
}

function NotificationRow({
  notification: n,
  onOpen,
  onMarkRead,
}: {
  notification: AppNotification;
  onOpen: () => void;
  onMarkRead: () => void;
}) {
  return (
    <div
      className={cn(
        "glass flex items-start gap-3 p-4 transition-colors",
        !n.read && "border-l-4"
      )}
      style={!n.read ? { borderLeftColor: "var(--role)" } : undefined}
    >
      <span
        className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-lg"
        style={{
          background: n.read ? "rgba(255,255,255,0.5)" : "var(--role-soft)",
          color: n.read ? "var(--ink-muted)" : "var(--role)",
        }}
        aria-hidden
      >
        <BellIcon size={17} />
      </span>

      <div className="min-w-0 flex-1">
        <p
          className={cn(
            "text-sm text-[var(--ink)]",
            !n.read && "font-medium"
          )}
        >
          {n.message}
        </p>
        <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
          <span className="font-medium text-[var(--ink-2)]">{NOTIFICATION_KIND_LABEL[n.kind]}</span>
          {" · "}
          {timeAgo(n.createdAt)}
          {!n.read && (
            <>
              {" · "}
              <span style={{ color: "var(--role)" }}>Unread</span>
            </>
          )}
        </p>

        <div className="mt-2 flex flex-wrap gap-2">
          {n.href && (
            <Button size="sm" variant="secondary" onClick={onOpen}>
              View
            </Button>
          )}
          {!n.read && (
            <Button size="sm" variant="ghost" onClick={onMarkRead}>
              Mark as read
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
