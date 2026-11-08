// Button — the single button primitive for the whole app.
// Variants follow design.md §6: primary = solid role/brand accent fill,
// secondary = glass fill, ghost = transparent, danger = destructive actions.

import { forwardRef } from "react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "../../lib/utils";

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
  sm: "text-sm px-3 py-1.5 min-h-9 gap-1.5",
  md: "text-sm px-4 py-2.5 min-h-11 gap-2",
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
      ...rest
    },
    ref
  ) {
    const isDisabled = disabled || loading;

    return (
      <button
        ref={ref}
        disabled={isDisabled}
        className={cn(
          "inline-flex items-center justify-center rounded-xl font-medium transition-all duration-150",
          "disabled:cursor-not-allowed disabled:opacity-55",
          SIZES[size],
          fullWidth && "w-full",
          variant === "primary" &&
            "text-white shadow-sm hover:brightness-110 active:brightness-95",
          variant === "secondary" &&
            "glass text-[var(--ink)] hover:bg-white/70 active:brightness-95",
          variant === "ghost" &&
            "text-[var(--ink-2)] hover:bg-white/50 hover:text-[var(--ink)]",
          variant === "danger" &&
            "text-white shadow-sm hover:brightness-110 active:brightness-95",
          variant === "success" &&
            "text-white shadow-sm hover:brightness-110 active:brightness-95",
          className
        )}
        style={{
          ...(variant === "primary" ? { background: "var(--role)" } : null),
          ...(variant === "danger" ? { background: "var(--danger)" } : null),
          ...(variant === "success" ? { background: "var(--success)" } : null),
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
