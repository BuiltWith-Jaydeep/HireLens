// The building blocks of the two company-side signups in "night glass" (recruiter +
// company): fields, the sliding wizard card, the live card beside it, answer notes and
// the progress veil. Pure presentation — each form keeps its own schema and API call.
// Markup and wording follow bug/New Design/signup-{recruiter,company}.html.

import { useEffect, useRef, useState } from "react";
import type { ComponentType, ReactNode, RefObject } from "react";
import type { FieldValues, Path, UseFormReturn } from "react-hook-form";
import { Link } from "react-router-dom";
import { NightGlass } from "../../../components/night/NightGlass";
import { NightPage, type NightRole } from "../../../components/night/NightPage";
import { useGlassLight } from "../../../components/night/useGlassLight";
import { linkedInKey, websiteKey } from "@shared/company/normalize";
import { Select } from "../../../components/ui/Select";
import {
  AlertIcon,
  CheckIcon,
  EyeIcon,
  EyeOffIcon,
  InfoIcon,
  KeyIcon,
  WarningIcon,
  type IconProps,
} from "../../../components/ui/icons";
import { usePageMeta } from "../../../hooks/usePageMeta";
import { pick } from "../../../lib/utils/pick";
import { PASSWORD_RULES, useFieldView } from "./nightForm";
import { fxReduced } from "./signupFx";
import "./signupNight.css";

type Icon = ComponentType<IconProps>;

// ------------------------------------------------------------------ fields ---

export function FieldMsg({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="hl-msg" role="alert" data-field-error>
      <AlertIcon size={16} aria-hidden />
      <span>{message}</span>
    </p>
  );
}

interface FieldShellProps {
  id: string;
  label: ReactNode;
  optional?: boolean;
  icon?: Icon;
  tick?: boolean;
  error?: string;
  ok?: boolean;
  hint?: ReactNode;
  /** Under the hint: live lines such as the website key. */
  after?: ReactNode;
  /** Right of the label (a counter). */
  top?: ReactNode;
  hidden?: boolean;
  children: ReactNode;
}

/** Label + control + hint + error: the one shape of every night field. */
export function NightFieldShell({ id, label, optional, icon: Ico, tick, error, ok, hint, after, top, hidden, children }: FieldShellProps) {
  if (hidden) return null;
  return (
    <div className={`hl-field${error ? " is-invalid" : ok ? " is-valid" : ""}`} data-tick={tick ? "" : undefined}>
      <div className="flex items-baseline justify-between gap-3">
        <label className="hl-label" htmlFor={id}>
          {label}
          {optional ? <span className="hl-opt"> (optional)</span> : null}
        </label>
        {top}
      </div>
      <div className="hl-control">
        {Ico ? <Ico size={16} className="hl-ico" aria-hidden /> : null}
        {children}
        {tick ? <CheckIcon size={16} className="hl-valid-tick" aria-hidden /> : null}
      </div>
      {hint ? <p className="hl-hint">{hint}</p> : null}
      {after}
      <FieldMsg id={`${id}-err`} message={error} />
    </div>
  );
}

interface TextProps<T extends FieldValues> {
  form: UseFormReturn<T>;
  name: Path<T>;
  id: string;
  label: ReactNode;
  optional?: boolean;
  icon?: Icon;
  placeholder?: string;
  hint?: ReactNode;
  after?: ReactNode;
  type?: string;
  autoComplete?: string;
  inputMode?: "text" | "numeric" | "email" | "url";
  maxLength?: number;
  /** Runs on every keystroke: keep only what the field accepts (digits for a mobile). */
  sanitize?: (value: string) => string;
  /** Extra attributes on the <input>, e.g. autocapitalize. */
  inputProps?: Record<string, string | boolean>;
  hidden?: boolean;
}

/** A single-line react-hook-form text field. */
export function NightText<T extends FieldValues>({
  form,
  name,
  id,
  label,
  optional,
  icon,
  placeholder,
  hint,
  after,
  type = "text",
  autoComplete,
  inputMode,
  maxLength,
  sanitize,
  inputProps,
  hidden,
}: TextProps<T>) {
  const view = useFieldView(form, name);
  const reg = form.register(name);
  return (
    <NightFieldShell id={id} label={label} optional={optional} icon={icon} tick error={view.error} ok={view.ok} hint={hint} after={after} hidden={hidden}>
      <input
        {...reg}
        {...inputProps}
        id={id}
        type={type}
        className="hl-input"
        placeholder={placeholder}
        autoComplete={autoComplete}
        inputMode={inputMode}
        maxLength={maxLength}
        aria-invalid={view.error ? true : undefined}
        aria-describedby={view.error ? `${id}-err` : undefined}
        onChange={(e) => {
          if (sanitize) e.target.value = sanitize(e.target.value);
          return reg.onChange(e);
        }}
      />
    </NightFieldShell>
  );
}

interface AreaProps<T extends FieldValues> {
  form: UseFormReturn<T>;
  name: Path<T>;
  id: string;
  label: ReactNode;
  optional?: boolean;
  placeholder?: string;
  hint?: ReactNode;
  rows?: number;
  max: number;
  tick?: boolean;
  /** Appended to the counter ("· 12 more needed"). */
  counterNote?: string;
}

/** The "About the company" box with its live counter. */
export function NightArea<T extends FieldValues>({ form, name, id, label, optional, placeholder, hint, rows = 4, max, tick, counterNote = "" }: AreaProps<T>) {
  const view = useFieldView(form, name);
  const n = String(view.value ?? "").length;
  const counter = (
    <span className={`hl-counter${n > max ? " is-over" : ""}`} aria-live="polite">
      {n.toLocaleString("en-IN")} / {max.toLocaleString("en-IN")}
      {counterNote}
    </span>
  );
  return (
    <div className={`hl-field${view.error ? " is-invalid" : view.ok && tick ? " is-valid" : ""}`}>
      <div className="flex items-baseline justify-between gap-3">
        <label className="hl-label" htmlFor={id}>
          {label}
          {optional ? <span className="hl-opt"> (optional)</span> : null}
        </label>
        {counter}
      </div>
      <textarea
        {...form.register(name)}
        id={id}
        rows={rows}
        className="hl-input"
        placeholder={placeholder}
        aria-invalid={view.error ? true : undefined}
        aria-describedby={view.error ? `${id}-err` : undefined}
      />
      {hint ? <p className="hl-hint">{hint}</p> : null}
      <FieldMsg id={`${id}-err`} message={view.error} />
    </div>
  );
}

/** "8+ characters · A number · A symbol", ticked off live (rules.md Rule 7.5). */
export function NightChecks({ value }: { value: string }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-label="Password rules">
      {PASSWORD_RULES.map((rule) => {
        const ok = rule.test(value);
        return (
          <li key={rule.label} className={ok ? "text-[var(--night-ok)]" : "text-[var(--night-ink-4)]"}>
            <span aria-hidden>{ok ? "✓" : "○"}</span> {rule.label}
            <span className="hl-sr-only">{ok ? " — done" : " — still needed"}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** Under the website box: the key the company is matched by, and a warning for a shared host. */
export function WebsiteKeyLine({ value, lists, label = "We'll match you by:", suffix, sharedNote = "Shared host — your admin will be told." }: {
  value: string;
  lists: { sharedHosts: string[]; secondLevelSuffixes: string[] } | undefined;
  label?: string;
  /** Text after the key ("· one admin per website"). */
  suffix?: string;
  sharedNote?: string;
}) {
  const key = value.trim() ? websiteKey(value, lists ?? { sharedHosts: [], secondLevelSuffixes: [] }) : null;
  if (!key || !key.key.includes(".")) return null;
  return (
    <div className={`hl-keyline${key.sharedHost ? " hl-keyline--warn" : ""}`} key={key.key} aria-live="polite">
      {key.sharedHost ? <WarningIcon size={16} aria-hidden /> : <KeyIcon size={16} aria-hidden />}
      <span>
        {label} <code>{key.key}</code>
        {suffix ? ` ${suffix}` : null}
        {key.sharedHost ? <span className="hl-sub">{sharedNote}</span> : null}
      </span>
    </div>
  );
}

/** Under the LinkedIn box: a company page (best) or a personal profile (accepted). */
export function LinkedInKindLine({ value, companyHint = "The best link for finding your company." }: { value: string; companyHint?: string }) {
  const li = value.trim() ? linkedInKey(value) : null;
  if (!li) return null;
  const company = li.kind === "company";
  return (
    <div className={`hl-keyline ${company ? "hl-keyline--ok" : "hl-keyline--info"}`} key={li.key} aria-live="polite">
      {company ? <CheckIcon size={16} aria-hidden /> : <InfoIcon size={16} aria-hidden />}
      <span>
        {company ? "Company page" : "Personal profile"}: <code>{li.key}</code>
        <span className="hl-sub">{company ? companyHint : "That's accepted. A company page is the best link, if your company has one."}</span>
      </span>
    </div>
  );
}

export function NightPassword<T extends FieldValues>({ form, name, id, icon }: { form: UseFormReturn<T>; name: Path<T>; id: string; icon: Icon }) {
  const [shown, setShown] = useState(false);
  const view = useFieldView(form, name);
  const reg = form.register(name);
  const Ico = icon;
  return (
    <div className={`hl-field${view.error ? " is-invalid" : ""}`}>
      <label className="hl-label" htmlFor={id}>
        Password
      </label>
      <div className="hl-control">
        <Ico size={16} className="hl-ico" aria-hidden />
        <input
          {...reg}
          id={id}
          type={shown ? "text" : "password"}
          className="hl-input hl-input--end"
          autoComplete="new-password"
          placeholder="••••••••"
          aria-invalid={view.error ? true : undefined}
          aria-describedby={view.error ? `${id}-err` : undefined}
        />
        <button type="button" className="hl-end-btn" onClick={() => setShown((s) => !s)} aria-label={shown ? "Hide password" : "Show password"}>
          {shown ? <EyeOffIcon size={16} aria-hidden /> : <EyeIcon size={16} aria-hidden />}
        </button>
      </div>
      <NightChecks value={String(view.value ?? "")} />
      <FieldMsg id={`${id}-err`} message={view.error} />
    </div>
  );
}

interface SelectProps<T extends FieldValues> {
  form: UseFormReturn<T>;
  name: Path<T>;
  id: string;
  label: ReactNode;
  placeholder: string;
  options: { value: string; label: string }[];
  disabled?: boolean;
  hint?: ReactNode;
}

/** A glass dropdown field. Starts empty ("Choose…") and says what is missing on leaving. */
export function NightSelect<T extends FieldValues>({ form, name, id, label, placeholder, options, disabled, hint }: SelectProps<T>) {
  const view = useFieldView(form, name);
  const bound = pick(form, name);
  return (
    <div className={`hl-field${view.error ? " is-invalid" : ""}`}>
      <label className="hl-label" htmlFor={id}>
        {label}
      </label>
      <Select
        tone="dark"
        id={id}
        name={bound.name}
        value={bound.value}
        disabled={disabled}
        onChange={bound.onChange}
        onBlur={() => form.trigger(name)}
        aria-invalid={view.error ? true : undefined}
        aria-describedby={view.error ? `${id}-err` : undefined}
      >
        <option value="">{placeholder}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>
      {hint}
      <FieldMsg id={`${id}-err`} message={view.error} />
    </div>
  );
}

/** The terms box: a custom tick, the whole line is the target. */
export function NightTick<T extends FieldValues>({ form, name, id, children }: { form: UseFormReturn<T>; name: Path<T>; id: string; children: ReactNode }) {
  const view = useFieldView(form, name);
  return (
    <div className={`hl-field${view.error ? " is-invalid" : ""}`}>
      <label className="hl-tick" htmlFor={id}>
        <input {...form.register(name)} id={id} type="checkbox" aria-invalid={view.error ? true : undefined} />
        <span className="hl-box">
          <CheckIcon size={16} aria-hidden />
        </span>
        <span>{children}</span>
      </label>
      <FieldMsg id={`${id}-err`} message={view.error} />
    </div>
  );
}

export function TermsText() {
  return (
    <>
      I agree to the{" "}
      <Link to="/terms" target="_blank" className="hl-link">
        Terms
      </Link>{" "}
      and{" "}
      <Link to="/privacy" target="_blank" className="hl-link">
        Privacy Policy
      </Link>
      .
    </>
  );
}

// ------------------------------------------------------------ the page frame ---

/** The night page of a company-side signup: brand bar, then the wizard beside the live card. */
export function SignupPage({ role, documentTitle, sending, children }: { role: NightRole; documentTitle: string; sending: boolean; children: ReactNode }) {
  usePageMeta(documentTitle);
  const [logoFailed, setLogoFailed] = useState(false);
  return (
    <NightPage role={role}>
      <div className={`hl-sg-page${sending ? " is-sending" : ""}`}>
        <header className="hl-sg-top">
          <Link to="/" className="hl-sg-brand" aria-label="HireLens home">
            {logoFailed ? (
              <span>HIRELENS</span>
            ) : (
              <img src="/photoes/logo.webp" width={1200} height={310} alt="HireLens" onError={() => setLogoFailed(true)} />
            )}
          </Link>
          <span className="hl-sg-aside">
            Already on HireLens?{" "}
            <Link to="/login" className="hl-link">
              Log in
            </Link>
          </span>
        </header>
        <main className="hl-sg">{children}</main>
      </div>
    </NightPage>
  );
}

interface FrameProps {
  step: number;
  labels: string[];
  eyebrow: string;
  title: string;
  lede: ReactNode;
  foot: ReactNode;
  /** One element per step (each a <form>). */
  children: ReactNode[];
}

/** The glass card with the stepper and the sliding steps. Only the current step is exposed to assistive tech. */
export function WizardFrame({ step, labels, eyebrow, title, lede, foot, children }: FrameProps) {
  const viewRef = useRef<HTMLDivElement>(null);
  const stepRefs = useRef<(HTMLDivElement | null)[]>([]);
  const first = useRef(true);

  useEffect(() => {
    const view = viewRef.current;
    const el = stepRefs.current[step - 1];
    if (!view || !el) return;
    const size = () => {
      view.style.height = `${el.offsetHeight}px`;
    };
    size();
    let watch: ResizeObserver | undefined;
    if (typeof ResizeObserver !== "undefined") {
      watch = new ResizeObserver(size);
      watch.observe(el);
    }
    // A new step takes the cursor to its first field once it has slid in.
    let timer: number | undefined;
    if (!first.current) {
      timer = window.setTimeout(
        () => el.querySelector<HTMLElement>("input:not([type=file]):not([type=checkbox]), textarea, [role=combobox]")?.focus({ preventScroll: true }),
        fxReduced() ? 0 : 420
      );
    }
    first.current = false;
    return () => {
      watch?.disconnect();
      window.clearTimeout(timer);
    };
  }, [step]);

  return (
    <NightGlass className="hl-sg-form hl-enter" aria-labelledby="hl-sg-title">
      <div className="hl-sg-head">
        <span className="hl-eyebrow">{eyebrow}</span>
        <h1 className="hl-sg-title" id="hl-sg-title">
          {title}
        </h1>
        <p className="hl-sg-lede">{lede}</p>
      </div>

      <ol className="hl-stepper" aria-label="Signup steps">
        {labels.map((l, i) => (
          <li key={l} className={`hl-dot${i + 1 === step ? " is-now" : i + 1 < step ? " is-done" : ""}`} aria-current={i + 1 === step ? "step" : undefined}>
            <span>{l}</span>
          </li>
        ))}
      </ol>

      <div className="hl-view" ref={viewRef}>
        <div className="hl-track" style={{ transform: `translateX(${-(step - 1) * 100}%)` }}>
          {children.map((child, i) => (
            <div
              key={i}
              ref={(el) => {
                stepRefs.current[i] = el;
              }}
              className={`hl-step${i + 1 === step ? " is-active" : ""}`}
              aria-hidden={i + 1 === step ? undefined : true}
              inert={i + 1 === step ? undefined : true}
            >
              {child}
            </div>
          ))}
        </div>
      </div>

      <div className="hl-sg-foot">{foot}</div>
    </NightGlass>
  );
}

export function StepHead({ id, title, hint }: { id: string; title: string; hint: ReactNode }) {
  return (
    <div className="hl-step__head">
      <h2 className="hl-step__title" id={id}>
        {title}
      </h2>
      <p className="hl-step__hint">{hint}</p>
    </div>
  );
}

// ---------------------------------------------------------------- live card ---

/** Tilts the card toward the pointer (fine pointers only, never under reduced motion). */
function useTilt(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (fxReduced() || !window.matchMedia?.("(pointer: fine)").matches) return;
    const clamp = (v: number) => Math.max(-1, Math.min(1, v));
    const move = (e: PointerEvent) => {
      const card = ref.current;
      if (!card) return;
      const r = card.getBoundingClientRect();
      const dx = clamp((e.clientX - (r.left + r.width / 2)) / (window.innerWidth / 2));
      const dy = clamp((e.clientY - (r.top + r.height / 2)) / (window.innerHeight / 2));
      card.style.setProperty("--ty", `${(dx * 5).toFixed(2)}deg`);
      card.style.setProperty("--tx", `${(-dy * 4).toFixed(2)}deg`);
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, [ref]);
}

export function LiveCard({ cardRef, className = "", children }: { cardRef: RefObject<HTMLDivElement | null>; className?: string; children: ReactNode }) {
  useGlassLight(cardRef);
  useTilt(cardRef);
  return (
    <article ref={cardRef} className={`hl-glass hl-lcard ${className}`.trim()}>
      {children}
    </article>
  );
}

interface AsideProps {
  label: string;
  stripAvatar: ReactNode;
  stripName: string;
  pct: number;
  open: boolean;
  onToggle: () => void;
  sent?: boolean;
  /** The card (and anything pinned to it). */
  stage: ReactNode;
  caption: ReactNode;
}

/** The live card column: on a phone, a strip that opens the card on tap. */
export function LiveAside({ label, stripAvatar, stripName, pct, open, onToggle, sent, stage, caption }: AsideProps) {
  return (
    <aside className={`hl-live hl-enter${open ? " is-open" : ""}${sent ? " is-sent" : ""}`} aria-label={label}>
      <button type="button" className="hl-glass hl-lstrip" aria-expanded={open} aria-controls="hl-stage" onClick={onToggle}>
        <span className="hl-lstrip__avatar">{stripAvatar}</span>
        <span className="hl-lstrip__text">
          <b>{stripName}</b>
          <span>Tap to see it</span>
        </span>
        <span className="hl-lstrip__pct">{pct}%</span>
      </button>
      <div className="hl-live__stage" id="hl-stage">
        {stage}
      </div>
      <div className="hl-live__caption">
        <div className="hl-meter">
          <div className="hl-bar" aria-hidden>
            <i style={{ width: `${pct}%` }} />
          </div>
          <b>{pct}%</b>
        </div>
        {caption}
      </div>
    </aside>
  );
}

/** A value on the live card: a grey bar until something is typed, a small pop when it changes. */
export function Bound({ value, ghost = "8em", as: Tag = "span", className }: { value: string; ghost?: string; as?: "span" | "b" | "p" | "div"; className?: string }) {
  const [shown, setShown] = useState(value);
  const [pop, setPop] = useState(0);
  if (value !== shown) {
    setShown(value);
    setPop((p) => p + 1);
  }
  return (
    <Tag key={pop} className={`${className ?? ""}${pop > 0 && value ? " hl-bind" : ""}`.trim() || undefined}>
      {value || <span className="hl-ghost" style={{ width: ghost }} />}
    </Tag>
  );
}

// ------------------------------------------------------------ notes and veil ---

export type NoteKind = "bad" | "warn" | "info" | "ok";
const NOTE_ICON: Record<NoteKind, Icon> = { bad: AlertIcon, warn: WarningIcon, info: InfoIcon, ok: CheckIcon };

/** What happened, why, and what to do next (Rule 9) — with the link that is the next step. */
export function AnswerNote({ kind = "bad", title, text, actions }: { kind?: NoteKind; title: ReactNode; text?: ReactNode; actions?: ReactNode }) {
  const Ico = NOTE_ICON[kind];
  return (
    <div className={`hl-note hl-note--${kind}`} role={kind === "bad" || kind === "warn" ? "alert" : "status"}>
      <Ico size={20} aria-hidden />
      <div className="hl-note__body">
        <div className="hl-note__title">{title}</div>
        {text ? <div className="hl-note__text">{text}</div> : null}
        {actions ? <div className="hl-note__actions">{actions}</div> : null}
      </div>
    </div>
  );
}

/** Named progress while a signup is sent (BUG-004). `at` = the step in progress; `failAt` marks one as failed. */
export function Veil({ title, sub, steps, at, failAt }: { title: string; sub: ReactNode; steps: string[]; at: number; failAt?: number | null }) {
  const done = failAt == null ? at : failAt;
  const pct = Math.round((Math.min(at, steps.length) / steps.length) * 100);
  return (
    <div className="hl-night-veil" role="status" aria-live="polite">
      <NightGlass className="hl-veil__card">
        <div>
          <div className="hl-veil__title">{title}</div>
          <div className="hl-veil__sub">{sub}</div>
        </div>
        <ol className="hl-steps">
          {steps.map((s, i) => (
            <li key={s} className={failAt === i ? "is-fail" : i < done ? "is-done" : i === done ? "is-now" : ""}>
              <span className="hl-sdot">{failAt === i ? <AlertIcon size={16} aria-hidden /> : <CheckIcon size={16} aria-hidden />}</span>
              <span>{s}</span>
            </li>
          ))}
        </ol>
        <div className="hl-bar" aria-hidden>
          <i style={{ width: `${pct}%` }} />
        </div>
      </NightGlass>
    </div>
  );
}
