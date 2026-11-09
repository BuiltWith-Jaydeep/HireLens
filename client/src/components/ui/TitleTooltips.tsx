// One tooltip for the whole site (design.md §6). Every `title="…"` in the app
// would otherwise show the system's grey box; instead, while the pointer or
// keyboard focus is on such an element its title is lifted off (so the browser
// shows nothing), drawn here as a glass tip, and put back when it leaves.
//
// The tip itself is a Radix Tooltip (Phase 1) on an invisible anchor laid over the
// element, so placement, flipping at the screen edge and the tip's own layer come
// from Radix; finding the title and the 350 ms delay stay here.
//
// Mounted once, next to the Toaster. Nothing changes in the components: an
// icon button keeps its `title`, and gets an aria-label from it for the moment
// the title is lifted, so its accessible name never disappears.

import { useEffect, useRef, useState } from "react";
import * as Tooltip from "@radix-ui/react-tooltip";
import { cn } from "../../lib/utils";
import { DUR } from "../../lib/motion";
import { useSessionStore } from "../../stores/sessionStore";

interface Tip {
  text: string;
  /** The element's box; the tip is placed against it. */
  rect: { left: number; top: number; width: number; height: number };
}

const SHOW_DELAY_MS = 350;

export function TitleTooltips() {
  const role = useSessionStore((s) => s.user?.role);
  const [tip, setTip] = useState<Tip | null>(null);
  // The tip fades out (160 ms) before it is taken away; `closing` is that moment.
  const [closing, setClosing] = useState(false);
  const shown = useRef(false);
  const clearTimer = useRef<number | undefined>(undefined);
  const current = useRef<{ el: HTMLElement; title: string; labelled: boolean } | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const restore = () => {
      window.clearTimeout(timer.current);
      const held = current.current;
      current.current = null;
      if (shown.current) {
        shown.current = false;
        setClosing(true);
        window.clearTimeout(clearTimer.current);
        clearTimer.current = window.setTimeout(() => {
          setTip(null);
          setClosing(false);
        }, DUR.baseOut);
      }
      if (!held) return;
      if (held.el.isConnected && !held.el.hasAttribute("title")) held.el.setAttribute("title", held.title);
      if (held.labelled) held.el.removeAttribute("aria-label");
    };

    const enter = (target: EventTarget | null) => {
      if (!(target instanceof Element)) return;
      const el = target.closest<HTMLElement>("[title]");
      if (!el || el === current.current?.el) return;
      const title = el.getAttribute("title")?.trim();
      if (!title) return;
      restore();
      const labelled = !el.hasAttribute("aria-label") && !el.hasAttribute("aria-labelledby") && !el.textContent?.trim();
      el.removeAttribute("title");
      if (labelled) el.setAttribute("aria-label", title);
      current.current = { el, title, labelled };
      timer.current = window.setTimeout(() => {
        if (current.current?.el !== el || !el.isConnected) return;
        const r = el.getBoundingClientRect();
        window.clearTimeout(clearTimer.current);
        shown.current = true;
        setClosing(false);
        setTip({ text: title, rect: { left: r.left, top: r.top, width: r.width, height: r.height } });
      }, SHOW_DELAY_MS);
    };

    const onOver = (e: PointerEvent) => e.pointerType !== "touch" && enter(e.target);
    // Only keyboard focus (`:focus-visible`): a script moving focus after a
    // navigation must not pop a tip.
    const onFocus = (e: FocusEvent) => {
      if (e.target instanceof Element && e.target.matches(":focus-visible")) enter(e.target);
    };
    const onOut = (e: PointerEvent) => {
      const held = current.current;
      if (held && !held.el.contains(e.relatedTarget as Node | null)) restore();
    };
    const onFocusOut = () => restore();

    document.addEventListener("pointerover", onOver);
    document.addEventListener("pointerout", onOut);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("focusout", onFocusOut);
    document.addEventListener("pointerdown", restore, true);
    document.addEventListener("keydown", restore, true);
    window.addEventListener("scroll", restore, true);
    return () => {
      restore();
      window.clearTimeout(clearTimer.current);
      document.removeEventListener("pointerover", onOver);
      document.removeEventListener("pointerout", onOut);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("focusout", onFocusOut);
      document.removeEventListener("pointerdown", restore, true);
      document.removeEventListener("keydown", restore, true);
      window.removeEventListener("scroll", restore, true);
    };
  }, []);

  if (!tip) return null;
  return (
    <Tooltip.Provider delayDuration={0} skipDelayDuration={0}>
      <Tooltip.Root open={!closing}>
        <Tooltip.Trigger asChild>
          <span
            aria-hidden
            className="pointer-events-none fixed"
            style={{ left: tip.rect.left, top: tip.rect.top, width: tip.rect.width, height: tip.rect.height }}
          />
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <div className={cn("hl-app pointer-events-none fixed inset-0 z-tooltip", role && `role-${role}`)} style={{ background: "transparent" }}>
            <Tooltip.Content
              side="bottom"
              sideOffset={8}
              collisionPadding={16}
              className="hl-popover glass-strong max-w-[18rem] r-sm px-2.5 py-1.5 text-xs font-medium text-[var(--ink)]"
            >
              {tip.text}
            </Tooltip.Content>
          </div>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}
