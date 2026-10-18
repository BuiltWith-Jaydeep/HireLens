// One tooltip for the whole site (design.md §6). Every `title="…"` in the app
// would otherwise show the system's grey box; instead, while the pointer or
// keyboard focus is on such an element its title is lifted off (so the browser
// shows nothing), drawn here as a glass tip, and put back when it leaves.
//
// Mounted once, next to the Toaster. Nothing changes in the components: an
// icon button keeps its `title`, and gets an aria-label from it for the moment
// the title is lifted, so its accessible name never disappears.

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "../../lib/utils";
import { useSessionStore } from "../../stores/sessionStore";

interface Tip {
  text: string;
  x: number;
  y: number;
  above: boolean;
}

const SHOW_DELAY_MS = 350;

export function TitleTooltips() {
  const role = useSessionStore((s) => s.user?.role);
  const [tip, setTip] = useState<Tip | null>(null);
  const current = useRef<{ el: HTMLElement; title: string; labelled: boolean } | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const restore = () => {
      window.clearTimeout(timer.current);
      const held = current.current;
      current.current = null;
      setTip(null);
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
        const above = window.innerHeight - r.bottom < 56 && r.top > 56;
        setTip({
          text: title,
          x: Math.min(Math.max(r.left + r.width / 2, 16), window.innerWidth - 16),
          y: above ? r.top - 8 : r.bottom + 8,
          above,
        });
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
  return createPortal(
    <div className={cn("hl-app pointer-events-none fixed inset-0 z-[400]", role && `role-${role}`)} style={{ background: "transparent" }}>
      <div
        role="tooltip"
        className="glass-strong absolute max-w-[18rem] rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--ink)]"
        style={{
          left: tip.x,
          top: tip.y,
          transform: `translate(-50%, ${tip.above ? "-100%" : "0"})`,
        }}
      >
        {tip.text}
      </div>
    </div>,
    document.body
  );
}
