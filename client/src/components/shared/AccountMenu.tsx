// The name box in the top bar (all four roles): a glass menu with who you are,
// a way to your account (a read-only profile for the super-admin, who has no
// password to change here) and Log out.

import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ROLE_LABEL, type Role, type User } from "@shared/types";
import { cn } from "../../lib/utils";
import { Avatar } from "../ui";
import { ChevronDownIcon, LogOutIcon, UserIcon } from "../ui/icons";

interface AccountMenuProps {
  user: User | null;
  role: Role;
  /** Where "Account" / "View profile" goes. */
  accountPath: string;
  onSignOut: () => void;
  signingOut: boolean;
}

export function AccountMenu({ user, role, accountPath, onSignOut, signingOut }: AccountMenuProps) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
        return;
      }
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const items = [...(wrap.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? [])];
      if (!items.length) return;
      e.preventDefault();
      const at = items.indexOf(document.activeElement as HTMLElement);
      const next = e.key === "ArrowDown" ? (at + 1) % items.length : (at - 1 + items.length) % items.length;
      items[next]?.focus();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Focus the first item when the menu opens, so the keyboard is already in it.
  useEffect(() => {
    if (open) wrap.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [open]);

  const accountLabel = role === "superadmin" ? "View profile" : "Account";

  return (
    <div ref={wrap} className="relative hidden md:block">
      <button
        ref={trigger}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Your account menu"
        className={cn(
          "flex items-center gap-2 rounded-xl px-2 py-1.5 transition-colors hover:bg-white/60",
          open && "bg-white/60"
        )}
      >
        <Avatar name={user?.name ?? "User"} size="sm" />
        <span className="hidden text-sm font-medium text-[var(--ink)] lg:block">{user?.name}</span>
        <ChevronDownIcon
          size={15}
          aria-hidden
          className={cn("hidden text-[var(--ink-muted)] transition-transform lg:block", open && "rotate-180")}
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Account"
          // Nearly opaque: a blurred panel inside the blurred top bar can't blur
          // the page behind the bar, so a see-through one shows the page through it.
          style={{ background: "rgba(255, 255, 255, 0.97)" }}
          className="hl-pop glass-strong absolute right-0 z-50 mt-2 w-[min(18rem,calc(100vw-2rem))] overflow-hidden p-0"
        >
          <div className="flex items-center gap-3 border-b border-[var(--glass-border-soft)] px-4 py-3.5">
            <Avatar name={user?.name ?? "User"} size="md" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[var(--ink)]">{user?.name}</p>
              <p className="truncate text-xs text-[var(--ink-muted)]">{user?.email}</p>
              <span
                className="mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold"
                style={{ background: "var(--role-soft)", color: "var(--role)" }}
              >
                {ROLE_LABEL[role]}
              </span>
            </div>
          </div>
          <div className="p-1.5">
            <Link
              to={accountPath}
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium text-[var(--ink)] no-underline transition-colors hover:bg-white/60"
            >
              <UserIcon size={16} aria-hidden className="text-[var(--ink-2)]" />
              {accountLabel}
            </Link>
            <button
              type="button"
              role="menuitem"
              onClick={onSignOut}
              disabled={signingOut}
              aria-busy={signingOut}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-[var(--ink)] transition-colors hover:bg-white/60 hover:text-[var(--danger)] disabled:opacity-60"
            >
              <LogOutIcon size={16} aria-hidden />
              {signingOut ? "Logging out…" : "Log out"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
