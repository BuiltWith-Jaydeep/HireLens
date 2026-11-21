// Avatar with deterministic initials fallback (no external image needed).

import { initials } from "../../lib/utils/format";
import { cn } from "../../lib/utils";

interface AvatarProps {
  name: string;
  src?: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZES = {
  sm: "h-8 w-8 text-xs",
  md: "h-10 w-10 text-sm",
  lg: "h-14 w-14 text-base",
};

/** Stable hue per name so the same person keeps the same color. */
function hueFor(name: string) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 360;
  return h;
}

export function Avatar({ name, src, size = "md", className }: AvatarProps) {
  const hue = hueFor(name);

  if (src) {
    return (
      <img
        src={src}
        alt=""
        // Avatars come in lists — users, candidates, companies — so most of them
        // are below the fold on the page that holds them.
        loading="lazy"
        decoding="async"
        className={cn(
          "shrink-0 rounded-full object-cover ring-1 ring-wash-3",
          SIZES[size],
          className
        )}
      />
    );
  }

  // The initials are drawn by CSS (::before), not written as text: the avatar is decoration,
  // and a button that holds it keeps an accessible name that matches its visible label.
  return (
    <span
      aria-hidden
      data-initials={initials(name)}
      className={cn(
        "grid shrink-0 place-items-center rounded-full font-semibold ring-1 ring-wash-3 before:content-[attr(data-initials)]",
        SIZES[size],
        className
      )}
      style={{
        background: `hsl(${hue} var(--avatar-bg-s) var(--avatar-bg-l))`,
        color: `hsl(${hue} var(--avatar-fg-s) var(--avatar-fg-l))`,
      }}
    />
  );
}
