// The contact form (Phase 9): name, email, topic, message. Same rules as every form
// (rules.md Rule 7): errors on leaving a field or on send, fixed fields turn green,
// send is never disabled, and a send with gaps takes you to the first one.
// The server checks everything again; this only saves a round trip.

import { zodResolver } from "@hookform/resolvers/zod";
import { useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import {
  CONTACT_MESSAGE_MAX,
  CONTACT_TOPICS,
  CONTACT_TOPIC_LABELS,
  contactSchema,
  type ContactBody,
} from "@shared/validation/contact.js";
import { humanCheckMessage, useTurnstile } from "../../features/auth/Turnstile";
import { FormUx } from "../../components/ui/FormUx";
import { CheckIcon, SendIcon } from "../../components/ui/icons";
import { FORM_MODE, errorNames, useFieldFixed } from "../../lib/formUx";
import { ApiError, sendContactMessage } from "../../lib/api";
import { SiteLink } from "../../components/site/SiteLink";

type Values = Pick<ContactBody, "name" | "email" | "topic" | "message">;

// The browser checks these four; the honeypot and the robot token are not the visitor's.
const formSchema = contactSchema.pick({ name: true, email: true, topic: true, message: true });

function Field({
  name,
  label,
  error,
  children,
  hint,
}: {
  name: keyof Values;
  label: string;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  const fixed = useFieldFixed(name);
  const state = error ? "error" : fixed ? "fixed" : "idle";
  return (
    <div className="ct-field" data-state={state}>
      <label htmlFor={`ct-${name}`} className="ct-label">
        {label}
      </label>
      {children}
      <div className="ct-under">
        <p id={`ct-${name}-msg`} className="ct-msg" role={error ? "alert" : undefined}>
          {error ?? (fixed ? "That looks right." : "")}
        </p>
        {hint && <span className="ct-hint">{hint}</span>}
      </div>
    </div>
  );
}

export default function ContactForm() {
  const human = useTurnstile();
  const sending = useRef(false);
  const [sent, setSent] = useState(false);
  const [problem, setProblem] = useState<{ title: string; text: string } | null>(null);
  const [gaps, setGaps] = useState<string | null>(null);

  const form = useForm<Values>({
    resolver: zodResolver(formSchema),
    defaultValues: { name: "", email: "", topic: undefined, message: "" },
    ...FORM_MODE,
  });
  const { register, handleSubmit, formState, control, reset } = form;
  const { errors } = formState;
  const length = (useWatch({ control, name: "message" }) ?? "").length;

  const onInvalid = (bad: typeof errors) => {
    const names = errorNames(bad as never);
    setGaps(names.length === 1 ? "1 field needs attention." : `${names.length} fields need attention.`);
    window.setTimeout(() => {
      const target = document.querySelector<HTMLElement>(".ct-form [aria-invalid='true']");
      target?.scrollIntoView({ block: "center" });
      target?.focus({ preventScroll: true });
    }, 0);
  };

  const onValid = async (values: Values) => {
    setGaps(null);
    if (sending.current) return;
    if (!human.ready) {
      setProblem({ title: "One moment", text: humanCheckMessage(human.status) });
      return;
    }
    sending.current = true;
    setProblem(null);
    try {
      const trap = document.querySelector<HTMLInputElement>(".ct-trap input")?.value ?? "";
      await sendContactMessage({ ...values, website: trap, turnstileToken: human.token });
      setSent(true);
      reset();
    } catch (err) {
      const e = err instanceof ApiError ? err : null;
      setProblem({
        title: e?.message ?? "We couldn't send that.",
        text: e?.action ?? "Check your connection and try again.",
      });
    } finally {
      sending.current = false;
      human.reset();
    }
  };

  if (sent) {
    return (
      <div className="ct-sent" role="status">
        <span className="ct-sent-mark" aria-hidden>
          <CheckIcon size={24} />
        </span>
        <h2>Message sent.</h2>
        <p>Thank you. We read every message and reply to the email you gave.</p>
        <div className="ct-sent-actions">
          <button type="button" className="lp-btn" onClick={() => setSent(false)}>
            Send another
          </button>
          <SiteLink to="/help" className="lp-btn lp-btn--ghost">
            Read the help page
          </SiteLink>
        </div>
      </div>
    );
  }

  return (
    <FormUx errors={errors}>
      <form className="ct-form" noValidate onSubmit={(e) => handleSubmit(onValid, onInvalid)(e)} aria-label="Contact form">
        {/* The honeypot: nobody sees it, so only a bot fills it. */}
        <div className="ct-trap" aria-hidden>
          <label>
            Website
            <input type="text" name="website" tabIndex={-1} autoComplete="off" />
          </label>
        </div>

        <div className="ct-two">
          <Field name="name" label="Your name" error={errors.name?.message}>
            <input
              id="ct-name"
              className="ct-input"
              autoComplete="name"
              maxLength={80}
              aria-invalid={errors.name ? true : undefined}
              aria-describedby="ct-name-msg"
              {...register("name")}
            />
          </Field>
          <Field name="email" label="Email" error={errors.email?.message}>
            <input
              id="ct-email"
              type="email"
              className="ct-input"
              autoComplete="email"
              maxLength={254}
              aria-invalid={errors.email ? true : undefined}
              aria-describedby="ct-email-msg"
              {...register("email")}
            />
          </Field>
        </div>

        <fieldset className="ct-topics">
          <legend className="ct-label">What is it about?</legend>
          <div className="ct-chips" role="radiogroup" aria-describedby="ct-topic-msg">
            {CONTACT_TOPICS.map((t, i) => (
              <label key={t} className="ct-chip">
                <input type="radio" value={t} aria-invalid={errors.topic ? true : undefined} {...register("topic")} id={i === 0 ? "ct-topic" : undefined} />
                <span>{CONTACT_TOPIC_LABELS[t]}</span>
              </label>
            ))}
          </div>
          <p id="ct-topic-msg" className="ct-msg" role={errors.topic ? "alert" : undefined}>
            {errors.topic?.message ?? ""}
          </p>
        </fieldset>

        <Field name="message" label="Message" error={errors.message?.message} hint={`${length} / ${CONTACT_MESSAGE_MAX}`}>
          <textarea
            id="ct-message"
            className="ct-input ct-area"
            rows={5}
            maxLength={CONTACT_MESSAGE_MAX}
            aria-invalid={errors.message ? true : undefined}
            aria-describedby="ct-message-msg"
            {...register("message")}
          />
        </Field>

        <div className="ct-human">{human.widget}</div>

        {gaps && (
          <p className="ct-gaps" role="alert">
            {gaps}
          </p>
        )}
        {problem && (
          <div className="ct-problem" role="alert">
            <b>{problem.title}</b>
            <span>{problem.text}</span>
          </div>
        )}

        <button type="submit" className="lp-btn lp-btn--go ct-send">
          {formState.isSubmitting ? <span className="ct-spin" aria-hidden /> : <SendIcon size={16} />}
          {formState.isSubmitting ? "Sending" : "Send message"}
        </button>
        {human.note}
      </form>
    </FormUx>
  );
}
