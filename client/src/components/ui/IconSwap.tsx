// Icon crossfade + blur (docs/ui-polish-plan.md §5 `icon.swap`).
//
// Wrap an icon that changes with a state — copy → check, bell → bell-ringing — and
// give it an `id` for the state it shows. When the `id` changes the old glyph fades
// and blurs out WHILE the new one sharpens in (they overlap, no blank gap). The same
// `id` re-renders in place with no animation. Under reduced motion it is a plain fade.
//
//   <IconSwap id={copied ? "done" : "copy"}>{copied ? <CheckIcon size={16} /> : <CopyIcon size={16} />}</IconSwap>
//
// Pure CSS (styles/motion.css `.hl-icon-*`); the leaving glyph is removed by a timer
// so nothing is left behind where no animation runs (a test, a hidden tab).

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { DUR } from "../../lib/motion";

interface IconSwapProps {
  /** Names the state the icon shows; a new value starts the swap. */
  id: string | number;
  children: ReactNode;
  className?: string;
}

export function IconSwap({ id, children, className }: IconSwapProps) {
  const [last, setLast] = useState<{ id: string | number; node: ReactNode }>({ id, node: children });
  const [leaving, setLeaving] = useState<{ id: string | number; node: ReactNode } | null>(null);

  // Derived state: the first render with a new id keeps the old glyph as the leaver.
  if (last.id !== id) {
    setLeaving(last);
    setLast({ id, node: children });
  }

  useEffect(() => {
    if (!leaving) return;
    const t = window.setTimeout(() => setLeaving(null), DUR.fastOut + 40);
    return () => window.clearTimeout(t);
  }, [leaving]);

  return (
    <span className={`hl-icon-swap${className ? ` ${className}` : ""}`} aria-hidden>
      {leaving && (
        <span key={`out-${leaving.id}`} className="hl-icon-out">
          {leaving.node}
        </span>
      )}
      <span key={`in-${id}`} className={leaving ? "hl-icon-in" : undefined}>
        {children}
      </span>
    </span>
  );
}
