// Select — the site's own dropdown (design.md §6). A drop-in for a native
// <select>: same `value` / `onChange(e.target.value)` / <option> children, so a
// page changes only its tag. The system's option list can't be styled, which is
// why it's rebuilt here: a button that opens a glass listbox.
//
// Accessibility: the button is role="combobox" with a role="listbox" popup and
// aria-activedescendant; ↑ ↓ Home End move, Enter / Space choose, Esc closes
// (and stops there, so a dialog around it stays open), letters jump to a match.

import {
  Children,
  Fragment,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ButtonHTMLAttributes, CSSProperties, KeyboardEvent, ReactElement, ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "../../lib/utils";
import { CheckIcon, ChevronDownIcon } from "./icons";

interface Opt {
  value: string;
  label: ReactNode;
  text: string;
  disabled: boolean;
}

type OptionProps = { value?: string | number; disabled?: boolean; children?: ReactNode };

const textOf = (node: ReactNode): string => {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement(node)) return textOf((node.props as { children?: ReactNode }).children);
  return "";
};

/** The <option> elements among `children`, through fragments and .map() arrays. */
function collect(children: ReactNode, out: Opt[]) {
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    const el = child as ReactElement<OptionProps>;
    if (el.type === Fragment) {
      collect(el.props.children, out);
      return;
    }
    if (el.type !== "option") return;
    const text = textOf(el.props.children);
    out.push({
      value: el.props.value === undefined ? text : String(el.props.value),
      label: el.props.children,
      text,
      disabled: Boolean(el.props.disabled),
    });
  });
}

/** What `onChange` receives — the part of a native change event the pages read. */
export interface SelectChange {
  target: { value: string; name: string };
  currentTarget: { value: string; name: string };
}

export interface SelectProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "value" | "onChange" | "children" | "type" | "role"> {
  /** `undefined` (nothing chosen yet) is the same as an empty string. */
  value: string | number | undefined;
  onChange?: (e: SelectChange) => void;
  children: ReactNode;
  /** `dark` is for the signup wizards, which sit on the dark gradient. */
  tone?: "glass" | "dark";
}

const MAX_LIST_PX = 288;

export function Select({ value, onChange, children, tone = "glass", className, disabled, name = "", onBlur, onKeyDown, ...rest }: SelectProps) {
  const options = useMemo(() => {
    const out: Opt[] = [];
    collect(children, out);
    return out;
  }, [children]);

  const current = value === undefined ? "" : String(value);
  const selectedIndex = options.findIndex((o) => o.value === current);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [box, setBox] = useState<CSSProperties | null>(null);
  const [portalRoot, setPortalRoot] = useState<HTMLElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: "", at: 0 });
  const listId = useId();

  const close = useCallback((refocus = false) => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus();
  }, []);

  const firstEnabled = (from: number, step: 1 | -1) => {
    for (let i = from; i >= 0 && i < options.length; i += step) if (!options[i].disabled) return i;
    return -1;
  };

  const openList = () => {
    if (disabled) return;
    // Inside the page's `.hl-app` (so its tokens and role colour apply), else the body.
    setPortalRoot(tone === "dark" ? document.body : (triggerRef.current?.closest<HTMLElement>(".hl-app") ?? document.body));
    setActive(selectedIndex >= 0 && !options[selectedIndex].disabled ? selectedIndex : firstEnabled(0, 1));
    setOpen(true);
  };

  const choose = (i: number) => {
    const opt = options[i];
    if (!opt || opt.disabled) return;
    close(true);
    if (opt.value !== current) onChange?.({ target: { value: opt.value, name }, currentTarget: { value: opt.value, name } });
  };

  // Place the list under the button, or above it when there is no room below.
  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;
    const r = triggerRef.current.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - 12;
    const above = r.top - 12;
    const up = below < 180 && above > below;
    const room = Math.max(120, up ? above : below);
    const width = Math.max(r.width, 160);
    setBox({
      position: "fixed",
      left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)),
      ...(up ? { bottom: window.innerHeight - r.top + 6 } : { top: r.bottom + 6 }),
      minWidth: width,
      maxWidth: "min(28rem, calc(100vw - 16px))",
      maxHeight: Math.min(MAX_LIST_PX, room),
    });
  }, [open]);

  // Outside click, resize and scrolling of anything but the list close it.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t) || listRef.current?.contains(t)) return;
      close();
    };
    const onScroll = (e: Event) => {
      if (!listRef.current?.contains(e.target as Node)) close();
    };
    const onResize = () => close();
    // Escape closes the list and goes no further: a dialog around it (which
    // listens on the document, in the capture phase) must stay open. The
    // window's capture phase runs before the document's.
    const onEscape = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      e.preventDefault();
      close(true);
    };
    window.addEventListener("keydown", onEscape, true);
    document.addEventListener("mousedown", onDown);
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("keydown", onEscape, true);
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open, close]);

  // Keep the active row in view while arrowing through a long list.
  useEffect(() => {
    if (!open || active < 0) return;
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, active, box]);

  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    onKeyDown?.(e);
    if (e.defaultPrevented || disabled) return;
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        openList();
      }
      return;
    }
    switch (e.key) {
      case "Escape":
        e.preventDefault();
        e.stopPropagation();
        close(true);
        return;
      case "Tab":
        close();
        return;
      case "ArrowDown":
        e.preventDefault();
        setActive((a) => {
          const n = firstEnabled(a + 1, 1);
          return n < 0 ? a : n;
        });
        return;
      case "ArrowUp":
        e.preventDefault();
        setActive((a) => {
          const n = firstEnabled(a - 1, -1);
          return n < 0 ? a : n;
        });
        return;
      case "Home":
        e.preventDefault();
        setActive(firstEnabled(0, 1));
        return;
      case "End":
        e.preventDefault();
        setActive(firstEnabled(options.length - 1, -1));
        return;
      case "Enter":
      case " ":
        e.preventDefault();
        choose(active);
        return;
    }
    // Type-ahead: letters typed quickly build one word; jump to the first match.
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const now = Date.now();
      typed.current.text = (now - typed.current.at > 700 ? "" : typed.current.text) + e.key.toLowerCase();
      typed.current.at = now;
      const hit = options.findIndex((o) => !o.disabled && o.text.toLowerCase().startsWith(typed.current.text));
      if (hit >= 0) setActive(hit);
    }
  };

  const dark = tone === "dark";

  return (
    <>
      <button
        {...rest}
        ref={triggerRef}
        type="button"
        role="combobox"
        name={name}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        onClick={() => (open ? close() : openList())}
        onKeyDown={onKey}
        onBlur={(e) => {
          onBlur?.(e);
        }}
        className={cn(
          dark ? "flex items-center justify-between gap-2 text-left" : "hl-select hl-select-btn",
          disabled && "cursor-not-allowed opacity-60",
          className
        )}
      >
        <span className={cn("min-w-0 flex-1 truncate", dark && "block", selected?.value === "" && (dark ? "text-slate-400" : "text-[var(--ink-muted)]"))}>
          {selected ? selected.label : " "}
        </span>
        {dark && <ChevronDownIcon size={16} aria-hidden className={cn("shrink-0 text-slate-400 transition-transform", open && "rotate-180")} />}
      </button>

      {open &&
        box &&
        portalRoot &&
        createPortal(
          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            tabIndex={-1}
            style={box}
            className={cn(
              "hl-pop hl-scroll z-[300] overflow-y-auto p-1.5",
              dark
                ? "rounded-xl border border-white/15 bg-slate-900/95 text-white shadow-2xl backdrop-blur-xl"
                : "glass-strong"
            )}
          >
            {options.map((o, i) => {
              const isSelected = i === selectedIndex;
              return (
                <li
                  key={`${o.value}-${i}`}
                  id={`${listId}-${i}`}
                  role="option"
                  data-index={i}
                  data-value={o.value}
                  aria-selected={isSelected}
                  aria-disabled={o.disabled || undefined}
                  // mousedown would pull focus off the button before the click lands.
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => !o.disabled && setActive(i)}
                  onClick={() => choose(i)}
                  className={cn(
                    "flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm",
                    o.disabled && "cursor-not-allowed opacity-50",
                    dark
                      ? cn("text-slate-100", i === active && !o.disabled && "bg-white/10", isSelected && "font-semibold text-cyan-300")
                      : cn("text-[var(--ink)]", i === active && !o.disabled && "bg-[var(--role-soft)]", isSelected && "font-semibold")
                  )}
                >
                  <span className="min-w-0 flex-1 break-words">{o.label}</span>
                  {isSelected && <CheckIcon size={15} aria-hidden className={cn("shrink-0", dark ? "text-cyan-300" : "text-[var(--role)]")} />}
                </li>
              );
            })}
          </ul>,
          portalRoot
        )}
    </>
  );
}
