// The name box in the top bar (all four roles): a glass menu with who you are,
// a way to your account (a read-only profile for the super-admin, who has no
// password to change here) and Log out.
//
// Built on Radix Dropdown Menu (Phase 1): arrows, Home/End and type-ahead move
// between items, Escape closes and puts focus back on the name box.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { ROLE_LABEL, type Role, type User } from "@shared/types";
import { cn } from "../../lib/utils";
import { playCue, setSoundOn, useSoundOn } from "../../lib/sound";
import { Avatar } from "../ui";
import { ChevronDownIcon, LogOutIcon, UserIcon, VolumeOffIcon, VolumeOnIcon } from "../ui/icons";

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
  const soundOn = useSoundOn();
  const wrap = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  // The menu is drawn inside the page's `.hl-app`, so its tokens and role colour apply.
  const [portalEl, setPortalEl] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => setPortalEl(wrap.current?.closest<HTMLElement>(".hl-app") ?? null), []);

  // The keyboard starts on the first item, as it always has.
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const accountLabel = role === "superadmin" ? "View profile" : "Account";
  const item =
    "flex w-full cursor-pointer items-center gap-3 r-inner px-3 py-3 text-left text-sm font-medium text-[var(--ink)] no-underline outline-none transition-colors data-[highlighted]:bg-wash-3";

  return (
    <div ref={wrap} className="hidden md:block">
      <DropdownMenu.Root
        open={open}
        onOpenChange={(next) => {
          playCue(next ? "open" : "close");
          setOpen(next);
        }}
      >
        <DropdownMenu.Trigger asChild>
          <button
            type="button"
            aria-label={user?.name ? `${user.name}, account menu` : "Your account menu"}
            className={cn(
              "flex items-center gap-2 r-md px-2 py-2 transition-colors hover:bg-wash-3",
              open && "bg-wash-3"
            )}
          >
            <Avatar name={user?.name ?? "User"} size="sm" />
            <span className="hidden text-sm font-medium text-[var(--ink)] lg:block">{user?.name}</span>
            <ChevronDownIcon
              size={16}
              aria-hidden
              className={cn("hidden text-[var(--ink-muted)] transition-transform lg:block", open && "rotate-180")}
            />
          </button>
        </DropdownMenu.Trigger>

        <DropdownMenu.Portal container={portalEl ?? undefined}>
          <DropdownMenu.Content
            ref={menu}
            align="end"
            sideOffset={8}
            collisionPadding={16}
            loop
            aria-label="Account"
            data-hl-popup=""
            // Nearly opaque: a blurred panel inside the blurred top bar can't blur
            // the page behind the bar, so a see-through one shows the page through it.
            style={{ background: "var(--glass-bg-menu)" }}
            className="hl-popover glass-strong z-menu w-[min(18rem,calc(100vw-2rem))] overflow-hidden p-0"
          >
            <div className="flex items-center gap-3 border-b border-[var(--glass-border-soft)] px-4 py-4">
              <Avatar name={user?.name ?? "User"} size="md" />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[var(--ink)]">{user?.name}</p>
                <p className="truncate text-xs text-[var(--ink-muted)]">{user?.email}</p>
                <span
                  className="mt-1 inline-block rounded-full px-2 py-1 text-micro font-semibold"
                  style={{ background: "var(--role-soft)", color: "var(--role)" }}
                >
                  {ROLE_LABEL[role]}
                </span>
              </div>
            </div>
            <div className="p-2 [--pad:0.375rem] [--r-outer:var(--r-lg)]">
              <DropdownMenu.Item asChild>
                <Link to={accountPath} className={item}>
                  <UserIcon size={16} aria-hidden className="text-[var(--ink-2)]" />
                  {accountLabel}
                </Link>
              </DropdownMenu.Item>
              <DropdownMenu.Item
                asChild
                // Muting keeps the menu open, so the change can be heard (or not) at once.
                onSelect={(e) => {
                  e.preventDefault();
                  const next = !soundOn;
                  setSoundOn(next);
                  if (next) playCue("toggleOn");
                }}
              >
                <button type="button" className={item}>
                  {soundOn ? (
                    <VolumeOnIcon size={16} aria-hidden className="text-[var(--ink-2)]" />
                  ) : (
                    <VolumeOffIcon size={16} aria-hidden className="text-[var(--ink-2)]" />
                  )}
                  {soundOn ? "Mute sound" : "Unmute sound"}
                </button>
              </DropdownMenu.Item>
              <DropdownMenu.Item
                asChild
                disabled={signingOut}
                // Log out keeps the menu open and shows "Logging out…" until it is done.
                onSelect={(e) => {
                  e.preventDefault();
                  onSignOut();
                }}
              >
                <button
                  type="button"
                  disabled={signingOut}
                  aria-busy={signingOut}
                  className={cn(item, "data-[highlighted]:text-[var(--danger)] disabled:opacity-60")}
                >
                  <LogOutIcon size={16} aria-hidden />
                  {signingOut ? "Logging out…" : "Log out"}
                </button>
              </DropdownMenu.Item>
            </div>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </div>
  );
}
