// Select — the site's own dropdown (design.md §6). A drop-in for a native
// <select>: same `value` / `onChange(e.target.value)` / <option> children, so a
// page changes only its tag. The system's option list can't be styled, which is
// why it's rebuilt here: a button that opens a glass listbox.
//
// The popup sits on a Radix Popover (position, flip when there is no room, the
// popup's own layer); the listbox inside, its roles and keys are ours.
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
  useMemo,
  useRef,
  useState,
} from "react";
import type { ButtonHTMLAttributes, KeyboardEvent, ReactElement, ReactNode } from "react";
import * as Popover from "@radix-ui/react-popover";
import { cn } from "../../lib/utils";
import { playCue } from "../../lib/sound";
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
    playCue("tap");
    // Inside the page's `.hl-app` (so its tokens and role colour apply), else the body.
    setPortalRoot(
      tone === "dark"
        ? (triggerRef.current?.closest<HTMLElement>(".hl-night") ?? document.body)
        : (triggerRef.current?.closest<HTMLElement>(".hl-app") ?? document.body)
    );
    setActive(selectedIndex >= 0 && !options[selectedIndex].disabled ? selectedIndex : firstEnabled(0, 1));
    setOpen(true);
  };

  const choose = (i: number) => {
    const opt = options[i];
    if (!opt || opt.disabled) {
      if (opt?.disabled) playCue("blocked");
      return;
    }
    playCue("select");
    close(true);
    if (opt.value !== current) onChange?.({ target: { value: opt.value, name }, currentTarget: { value: opt.value, name } });
  };

  // Resize and scrolling of anything but the list close it (an outside click is
  // closed by the Popover below).
  useEffect(() => {
    if (!open) return;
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
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("keydown", onEscape, true);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open, close]);

  // Keep the active row in view while arrowing through a long list.
  useEffect(() => {
    if (!open || active < 0) return;
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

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
    <Popover.Root open={open} onOpenChange={(next) => !next && close()}>
      <Popover.Anchor asChild>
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
            dark ? "hl-nselect-btn" : "hl-select hl-select-btn",
            disabled && "cursor-not-allowed opacity-60",
            className
          )}
        >
          <span className={cn("min-w-0 flex-1 truncate", dark && "block", selected?.value === "" && (dark ? "hl-nselect-ph" : "text-[var(--ink-muted)]"))}>
            {selected ? selected.label : " "}
          </span>
          {dark && <ChevronDownIcon size={16} aria-hidden className="hl-nselect-chev" />}
        </button>
      </Popover.Anchor>

      {portalRoot && (
        <Popover.Portal container={portalRoot}>
          <Popover.Content
            asChild
            side="bottom"
            align="start"
            sideOffset={6}
            collisionPadding={8}
            // Focus stays on the button (aria-activedescendant); the list never takes it.
            onOpenAutoFocus={(e) => e.preventDefault()}
            onCloseAutoFocus={(e) => e.preventDefault()}
            // A click on the button itself is handled by the button (it toggles).
            onInteractOutside={(e) => {
              if (triggerRef.current?.contains(e.target as Node)) e.preventDefault();
            }}
          >
            <ul
              ref={listRef}
              id={listId}
              role="listbox"
              tabIndex={-1}
              data-hl-popup=""
              style={{
                minWidth: "max(var(--radix-popover-trigger-width), 10rem)",
                maxWidth: "min(28rem, calc(100vw - 16px))",
                maxHeight: "min(18rem, var(--radix-popover-content-available-height))",
              }}
              className={cn(
                "hl-popover hl-scroll z-popover overflow-y-auto p-2 [--pad:0.375rem]",
                dark
                  ? "hl-nselect-list"
                  : "[--r-outer:var(--r-lg)] glass-strong"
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
                      "flex cursor-pointer items-center gap-2 r-inner px-3 py-2 text-sm",
                      o.disabled && "cursor-not-allowed opacity-50",
                      dark
                        ? cn("hl-nselect-opt", i === active && !o.disabled && "is-active", isSelected && "is-selected")
                        : cn("text-[var(--ink)]", i === active && !o.disabled && "bg-[var(--role-soft)]", isSelected && "font-semibold")
                    )}
                  >
                    <span className="min-w-0 flex-1 break-words">{o.label}</span>
                    {isSelected && <CheckIcon size={16} aria-hidden className={cn("shrink-0", dark ? "hl-nselect-check" : "text-[var(--role)]")} />}
                  </li>
                );
              })}
            </ul>
          </Popover.Content>
        </Popover.Portal>
      )}
    </Popover.Root>
  );
}
