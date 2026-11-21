// Button — the single button primitive for the whole app.
// Variants follow design.md §6: primary = solid role/brand accent fill,
// secondary = glass fill, ghost = transparent, danger = destructive actions.

import { forwardRef, useCallback, useEffect, useRef } from "react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "../../lib/utils";
import { outcomeMark, pulseElement, whenSucceededSince } from "../../lib/pulse";
import { playCue } from "../../lib/sound";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "success";
type Size = "sm" | "md" | "lg";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  /** Shows a spinner and blocks clicks. */
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  fullWidth?: boolean;
}

const SIZES: Record<Size, string> = {
  // min-h keeps every control a comfortable touch target on mobile.
  sm: "text-sm px-3 py-2 min-h-9 gap-2",
  md: "text-sm px-4 py-3 min-h-11 gap-2",
  lg: "text-base px-5 py-3 min-h-12 gap-2",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    {
      variant = "primary",
      size = "md",
      loading = false,
      leftIcon,
      rightIcon,
      fullWidth,
      className,
      children,
      disabled,
      style,
      onClick,
      ...rest
    },
    ref
  ) {
    const isDisabled = disabled || loading;
    const own = useRef<HTMLButtonElement | null>(null);
    const setRef = useCallback(
      (node: HTMLButtonElement | null) => {
        own.current = node;
        if (typeof ref === "function") ref(node);
        else if (ref) ref.current = node;
      },
      [ref]
    );

    // Success pulse: when a button that was loading stops, and the request ended in a
    // success toast, one ring on the button (an error toast, or none, means no pulse).
    useEffect(() => {
      if (!loading) return;
      const mark = outcomeMark();
      return () => {
        whenSucceededSince(mark, () => {
          pulseElement(
            own.current,
            variant === "danger" ? "var(--danger)" : variant === "success" ? "var(--success)" : undefined
          );
        });
      };
    }, [loading, variant]);

    return (
      <button
        ref={setRef}
        data-variant={variant}
        disabled={isDisabled}
        // The press is heard, then the original handler runs exactly as it did
        // (sound.ts never throws, so a click can never be lost to it).
        onClick={(e) => {
          playCue(variant === "secondary" || variant === "ghost" ? "tap" : "press");
          onClick?.(e);
        }}
        className={cn(
          "hl-press inline-flex items-center justify-center r-md font-medium",
          "disabled:cursor-not-allowed disabled:opacity-55",
          SIZES[size],
          fullWidth && "w-full",
          variant === "primary" &&
            "text-ink-invert elev-1 hover:brightness-110 active:brightness-95",
          variant === "secondary" &&
            "glass text-[var(--ink)] hover:bg-wash-4 active:brightness-95",
          variant === "ghost" &&
            "text-[var(--ink-2)] hover:bg-wash-2 hover:text-[var(--ink)]",
          variant === "danger" &&
            "text-ink-invert elev-1 hover:brightness-110 active:brightness-95",
          variant === "success" &&
            "text-ink-invert elev-1 hover:brightness-110 active:brightness-95",
          className
        )}
        style={{
          ...(variant === "primary" ? { background: "var(--role-fill)" } : null),
          ...(variant === "danger" ? { background: "var(--danger-fill)" } : null),
          ...(variant === "success" ? { background: "var(--success-fill)" } : null),
          ...style,
        }}
        {...rest}
      >
        {loading ? (
          <span
            aria-hidden
            className="hl-spin h-4 w-4 rounded-full border-2 border-current border-t-transparent"
          />
        ) : (
          leftIcon
        )}
        {children}
        {!loading && rightIcon}
      </button>
    );
  }
);
