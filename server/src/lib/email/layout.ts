// The look of every HireLens email (B15): "light glass", one layout, one look per kind.
//
// Email reality, kept here on purpose:
//   • tables and inline styles only — no flexbox, grid, scripts or backdrop-filter;
//   • Outlook on Windows gets a fixed 600 px table and a VML button;
//   • every picture has alt text and a background colour behind it; a code, a
//     link, a name or a number is always real text, never part of a picture;
//   • the animation is an extra: the hero GIF plays twice and rests, Apple Mail
//     adds a little CSS motion, and with neither the email is still complete;
//   • every value a person typed (names, job titles, reasons) is escaped;
//   • links go only to this site and never carry a code or a token.
import type { EmailKind } from "@shared/types/index.js";
import { config } from "../../config.js";

export type Audience = "candidate" | "recruiter" | "admin" | "superadmin";
export type HeroFamily = "verify" | "approved" | "stage-start" | "celebrate" | "closed" | "alert";


export interface EmailContent {
  kind: EmailKind;
  /** Who reads it — picks the accent colour. */
  audience: Audience;
  subject: string;
  /** Plain words, paragraphs separated by a blank line. Also the text part. */
  text: string;
  /** First name for the greeting. */
  name?: string;
  /** A 6-digit code, shown as large boxes. */
  code?: string;
  /** Something a person wrote that the reader must see as written (a reason). */
  quote?: string;
  /** Label / value lines in a panel (job, company, date). */
  facts?: { label: string; value: string }[];
  /** Big-number tiles, two in a row. */
  stats?: { label: string; value: string; hint?: string }[];
  /** A filled bar: `value` of `of`. */
  meter?: { label: string; value: number; of: number };
  /** One bar cut into parts, with a legend. */
  split?: { title: string; parts: { label: string; value: number }[] };
  /** A small table of counts under a title. */
  table?: { title: string; rows: { label: string; value: string }[] };
  /** A job's stages in order; `current` is lit. */
  steps?: { names: string[]; current: number };
  /** The one button, to a page of the app. */
  cta?: { label: string; path: string };
  /** One quieter text link. */
  link?: { label: string; path: string };
  /** The animated web copy — only for an email with no code and no personal data. */
  webViewUrl?: string;
}

interface Look {
  /** The small badge above the headline. */
  eyebrow: string;
  headline: string;
  hero: HeroFamily;
  /** What the hero shows, for a reader who can't see it. */
  heroAlt: string;
  /** The footer's "why you got this" line. */
  why: string;
}

const SIGNUP_WHY = "You got this because this address was used to sign up for HireLens.";
const TEAM_WHY = "You got this because your company's admin manages your HireLens account.";

export const LOOKS: Record<EmailKind, Look> = {
  "verification-code": { eyebrow: "Verify your email", headline: "Your verification code", hero: "verify", heroAlt: "A shield with a tick", why: SIGNUP_WHY },
  "account-setup-code": { eyebrow: "Finish setting up", headline: "Your setup code", hero: "verify", heroAlt: "A shield with a tick", why: TEAM_WHY },
  "password-reset-code": { eyebrow: "Account security", headline: "Your password reset code", hero: "verify", heroAlt: "A shield with a tick", why: "You got this because someone asked to reset the password of this HireLens account." },
  welcome: { eyebrow: "Welcome", headline: "Your account is ready", hero: "approved", heroAlt: "A tick in a circle", why: "You got this because you just created a HireLens account." },
  "request-received": { eyebrow: "Company review", headline: "We've got your request", hero: "verify", heroAlt: "A shield with a tick", why: SIGNUP_WHY },
  "request-approved": { eyebrow: "Approved", headline: "You're in", hero: "approved", heroAlt: "A tick in a circle", why: SIGNUP_WHY },
  "request-rejected": { eyebrow: "Decision", headline: "Your request wasn't approved", hero: "alert", heroAlt: "A bell", why: SIGNUP_WHY },
  "request-expired": { eyebrow: "Join request", headline: "Your request has expired", hero: "alert", heroAlt: "A bell", why: SIGNUP_WHY },
  "access-requested": { eyebrow: "Access request", headline: "A request needs your review", hero: "alert", heroAlt: "A bell", why: "You got this because you approve new requests on HireLens." },
  "recruiter-invited": { eyebrow: "You're invited", headline: "Your account is ready", hero: "approved", heroAlt: "A tick in a circle", why: TEAM_WHY },
  "account-disabled": { eyebrow: "Account notice", headline: "Your account was disabled", hero: "alert", heroAlt: "A bell", why: TEAM_WHY },
  "password-reset": { eyebrow: "Password reset", headline: "Your password was reset", hero: "verify", heroAlt: "A shield with a tick", why: TEAM_WHY },
  "company-disabled": { eyebrow: "Account notice", headline: "A change to your company's account", hero: "alert", heroAlt: "A bell", why: "You got this because you are your company's admin on HireLens." },
  "company-enabled": { eyebrow: "Account notice", headline: "Your company is active again", hero: "approved", heroAlt: "A tick in a circle", why: "You got this because you are your company's admin on HireLens." },
  "company-change-decided": { eyebrow: "Company details", headline: "Your change request was decided", hero: "alert", heroAlt: "A bell", why: "You got this because you asked to change your company's details." },
  "application-received": { eyebrow: "Job application", headline: "Your application is in", hero: "stage-start", heroAlt: "A hiring pipeline with its first step lit", why: "You got this because you applied to a job on HireLens." },
  "application-selected": { eyebrow: "Good news", headline: "You've been selected", hero: "celebrate", heroAlt: "A star with confetti", why: "You got this because you applied to a job on HireLens." },
  "close-requested": { eyebrow: "Needs your review", headline: "A recruiter asked to close a job", hero: "alert", heroAlt: "A bell", why: "You got this because you are your company's admin on HireLens." },
  "capacity-reached": { eyebrow: "Capacity reached", headline: "Every seat has a candidate", hero: "alert", heroAlt: "A bell", why: "You got this because you are your company's admin on HireLens." },
  "job-closed": { eyebrow: "Job closed", headline: "The closing report", hero: "closed", heroAlt: "A bar chart with a tick", why: "You got this because this job belongs to you or to your company." },
  "health-report": { eyebrow: "Weekly check", headline: "Too few keys or accounts are working", hero: "alert", heroAlt: "A bell", why: "You got this because you run HireLens and the weekly check found a shortage." },
};

const ACCENTS: Record<Audience, string> = {
  candidate: "#f97362",
  recruiter: "#8b5cf6",
  admin: "#2da8b8",
  superadmin: "#d97706",
};
const AUDIENCE_LABEL: Record<Audience, string> = {
  candidate: "Candidate",
  recruiter: "Recruiter",
  admin: "Company admin",
  superadmin: "Platform",
};

/** The heroes that exist (scripts/emailHeroes.ts). Anything else falls back to the admin one. */
const RENDERED = new Set([
  "verify-candidate", "verify-recruiter", "verify-admin",
  "approved-candidate", "approved-recruiter", "approved-admin",
  "stage-start-candidate", "celebrate-candidate",
  "closed-admin", "closed-recruiter",
  "alert-recruiter", "alert-admin", "alert-superadmin",
]);
export function heroFileOf(mail: Pick<EmailContent, "kind" | "audience">): string {
  const family = LOOKS[mail.kind].hero;
  const own = `${family}-${mail.audience}`;
  return `${RENDERED.has(own) ? own : `${family}-admin`}.gif`;
}

// ---------------------------------------------------------------- helpers ---

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** A header value can't hold a line break (no injected headers). */
export function oneLine(value: string): string {
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
}

/** A link into the app. Only paths — never an outside address. */
export function appLink(path: string): string {
  const safe = path.startsWith("/") && !path.startsWith("//") ? path : "/";
  return `${config.email.linkBase}${safe}`;
}

function mix(hex: string, withHex: string, amount: number): string {
  const a = parseInt(hex.slice(1), 16);
  const b = parseInt(withHex.slice(1), 16);
  const ch = (shift: number) => Math.round(((a >> shift) & 255) * (1 - amount) + ((b >> shift) & 255) * amount);
  return `#${[16, 8, 0].map((s) => ch(s).toString(16).padStart(2, "0")).join("")}`;
}

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const INK = "#0f172a";
const BODY = "#334155";
const MUTED = "#556274";
const PANEL = "#f5f8fc";
const EDGE = "#e3e9f2";

const e = escapeHtml;
const table = (attrs = "") => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" ${attrs}>`;

const paragraphs = (text: string) =>
  text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p class="hl-p" style="margin:0 0 16px;font:400 16px/1.65 ${FONT};color:${BODY};">${e(p).replace(/\n/g, "<br>")}</p>`)
    .join("");

/** Where a picture is loaded from: the public folder when one is set
 *  (EMAIL_ASSETS_URL), else inside the email (`cid:`); a file in the preview. */
export type ImageSource = (name: "owl" | "wordmark" | "hero") => string;
export const picturesAreHosted = () => config.email.assetsUrl !== null;
const sourceFor = (mail: Pick<EmailContent, "kind" | "audience">): ImageSource =>
  config.email.assetsUrl
    ? (name) => `${config.email.assetsUrl}/${name === "hero" ? heroFileOf(mail) : `${name}.png`}`
    : (name) => `cid:hl-${name}`;

// ----------------------------------------------------------------- blocks ---

function codeBoxes(code: string, accent: string, deep: string): string {
  const cells = [...code]
    .map(
      (digit, i) =>
        `<td class="hl-digit hl-rise" style="width:46px;height:60px;border-radius:14px;background:#ffffff;border:2px solid ${accent};color:${deep};font:700 28px/60px 'SFMono-Regular',Consolas,'Courier New',monospace;text-align:center;animation-delay:${(0.1 + i * 0.07).toFixed(2)}s;">${e(digit)}</td>${i < code.length - 1 ? '<td style="width:8px;font-size:0;line-height:0;">&nbsp;</td>' : ""}`
    )
    .join("");
  return `${table('align="center" style="margin:6px auto 22px;"')}<tr>${cells}</tr></table>`;
}

function stepChips(steps: NonNullable<EmailContent["steps"]>, accent: string, deep: string): string {
  const chips = steps.names
    .map((name, i) => {
      const on = i === steps.current;
      const done = i < steps.current;
      const style = on
        ? `background:${deep};color:#ffffff;border:1px solid ${deep};`
        : done
          ? `background:${mix(accent, "#ffffff", 0.82)};color:${deep};border:1px solid ${mix(accent, "#ffffff", 0.55)};`
          : `background:#ffffff;color:${MUTED};border:1px solid ${EDGE};`;
      return `<span class="${on || done ? "" : "hl-chip"}" style="display:inline-block;margin:0 6px 8px 0;padding:7px 13px;border-radius:999px;font:600 13px/1.2 ${FONT};${style}">${i + 1}. ${e(name)}</span>`;
    })
    .join("");
  return `<div style="margin:2px 0 14px;">${chips}</div>`;
}

function factPanel(facts: NonNullable<EmailContent["facts"]>): string {
  const rows = facts
    .map(
      (f, i) =>
        `<tr><td class="hl-muted" style="padding:10px 0;${i ? `border-top:1px solid ${EDGE};` : ""}font:500 13px/1.4 ${FONT};color:${MUTED};width:38%;vertical-align:top;">${e(f.label)}</td><td class="hl-h" style="padding:10px 0;${i ? `border-top:1px solid ${EDGE};` : ""}font:600 15px/1.4 ${FONT};color:${INK};text-align:right;">${e(f.value)}</td></tr>`
    )
    .join("");
  return `${table(`width="100%" class="hl-panel hl-rise" style="margin:4px 0 20px;background:${PANEL};border:1px solid ${EDGE};border-radius:18px;"`)}<tr><td style="padding:6px 18px;">${table('width="100%"')}${rows}</table></td></tr></table>`;
}

function statTiles(stats: NonNullable<EmailContent["stats"]>, deep: string): string {
  const tile = (s: (typeof stats)[number] | undefined) =>
    s
      ? `<td class="hl-panel" width="49%" style="width:49%;background:${PANEL};border:1px solid ${EDGE};border-radius:18px;padding:16px 16px 14px;vertical-align:top;"><div class="hl-accent" style="font:800 30px/1 ${FONT};color:${deep};">${e(s.value)}</div><div class="hl-h" style="margin-top:8px;font:600 13px/1.3 ${FONT};color:${INK};">${e(s.label)}</div>${s.hint ? `<div class="hl-muted" style="margin-top:3px;font:400 12px/1.4 ${FONT};color:${MUTED};">${e(s.hint)}</div>` : ""}</td>`
      : `<td width="49%" style="width:49%;">&nbsp;</td>`;
  const rows: string[] = [];
  for (let i = 0; i < stats.length; i += 2) {
    rows.push(`<tr>${tile(stats[i])}<td width="2%" style="width:2%;font-size:0;line-height:0;">&nbsp;</td>${tile(stats[i + 1])}</tr><tr><td colspan="3" style="height:10px;font-size:0;line-height:0;">&nbsp;</td></tr>`);
  }
  return `${table('width="100%" class="hl-rise" style="margin:4px 0 10px;"')}${rows.join("")}</table>`;
}

function meterBar(meter: NonNullable<EmailContent["meter"]>, accent: string, deep: string): string {
  const pct = meter.of > 0 ? Math.max(0, Math.min(100, Math.round((meter.value / meter.of) * 100))) : 0;
  const filled = pct > 0 ? `<td width="${pct}%" bgcolor="${accent}" style="width:${pct}%;height:12px;background:${accent};background-image:linear-gradient(90deg,${accent},${deep});font-size:0;line-height:0;border-radius:999px;">&nbsp;</td>` : "";
  const rest = pct < 100 ? `<td style="height:12px;font-size:0;line-height:0;">&nbsp;</td>` : "";
  return `${table(`width="100%" class="hl-panel hl-rise" style="margin:0 0 20px;background:${PANEL};border:1px solid ${EDGE};border-radius:18px;"`)}<tr><td style="padding:16px 18px;">
${table('width="100%"')}<tr><td class="hl-h" style="font:600 14px/1.3 ${FONT};color:${INK};">${e(meter.label)}</td><td class="hl-accent" style="font:800 14px/1.3 ${FONT};color:${deep};text-align:right;">${meter.value} of ${meter.of}</td></tr></table>
${table(`width="100%" class="hl-track" bgcolor="#e2e8f0" style="margin-top:10px;background:#e2e8f0;border-radius:999px;"`)}<tr>${filled}${rest}</tr></table>
</td></tr></table>`;
}

/** One bar cut into parts (how a job's applications ended), with a legend of real numbers. */
function splitBar(split: NonNullable<EmailContent["split"]>, accent: string, deep: string): string {
  const total = split.parts.reduce((sum, p) => sum + p.value, 0);
  const shades = [deep, accent, mix(accent, "#ffffff", 0.45), mix(accent, "#ffffff", 0.7), "#cbd5e1"];
  const parts = split.parts.filter((p) => p.value > 0);
  const bar = parts
    .map((p, i) => {
      const pct = Math.max(2, Math.round((p.value / total) * 100));
      return `<td width="${pct}%" bgcolor="${shades[i % shades.length]}" style="width:${pct}%;height:14px;background:${shades[i % shades.length]};font-size:0;line-height:0;">&nbsp;</td>`;
    })
    .join("");
  const legend = parts
    .map(
      (p, i) =>
        `<span style="display:inline-block;margin:0 14px 6px 0;font:500 13px/1.4 ${FONT};color:${BODY};" class="hl-p"><span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${shades[i % shades.length]};">&nbsp;</span>&nbsp; ${e(p.label)} <b class="hl-accent" style="color:${deep};">${p.value}</b></span>`
    )
    .join("");
  if (total === 0) return "";
  return `${table(`width="100%" class="hl-panel hl-rise" style="margin:0 0 20px;background:${PANEL};border:1px solid ${EDGE};border-radius:18px;"`)}<tr><td style="padding:14px 18px 10px;"><div class="hl-muted" style="padding-bottom:12px;font:700 11px/1 ${FONT};letter-spacing:1.6px;text-transform:uppercase;color:${MUTED};">${e(split.title)}</div>${table('width="100%" style="border-radius:999px;overflow:hidden;"')}<tr>${bar}</tr></table><div style="padding-top:12px;">${legend}</div></td></tr></table>`;
}

function countTable(t: NonNullable<EmailContent["table"]>, deep: string): string {
  const rows = t.rows
    .map(
      (r) =>
        `<tr><td class="hl-p" style="padding:10px 0;border-top:1px solid ${EDGE};font:400 14px/1.4 ${FONT};color:${BODY};">${e(r.label)}</td><td class="hl-accent" style="padding:10px 0;border-top:1px solid ${EDGE};font:700 14px/1.4 ${FONT};color:${deep};text-align:right;">${e(r.value)}</td></tr>`
    )
    .join("");
  return `${table(`width="100%" class="hl-panel hl-rise" style="margin:0 0 20px;background:${PANEL};border:1px solid ${EDGE};border-radius:18px;"`)}<tr><td style="padding:14px 18px 6px;"><div class="hl-muted" style="padding-bottom:10px;font:700 11px/1 ${FONT};letter-spacing:1.6px;text-transform:uppercase;color:${MUTED};">${e(t.title)}</div>${table('width="100%"')}${rows}</table></td></tr></table>`;
}

/** A button every client draws: VML for Outlook on Windows, a padded link elsewhere. */
function button(label: string, href: string, accent: string, deep: string): string {
  const width = Math.max(180, 64 + label.length * 9);
  return `<div style="margin:6px 0 18px;"><!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${e(href)}" style="height:50px;v-text-anchor:middle;width:${width}px;" arcsize="50%" stroke="f" fillcolor="${deep}"><w:anchorlock/><center style="color:#ffffff;font-family:Arial,sans-serif;font-size:15px;font-weight:bold;">${e(label)}</center></v:roundrect><![endif]--><!--[if !mso]><!--><a class="hl-cta" href="${e(href)}" style="display:inline-block;padding:16px 30px;border-radius:999px;background:${deep};background-image:linear-gradient(135deg,${accent},${deep});font:700 15px/1 ${FONT};color:#ffffff;text-decoration:none;">${e(label)} &rarr;</a><!--<![endif]--></div>`;
}

// ------------------------------------------------------------------- page ---

/** The whole HTML document of one email. */
export function renderEmailHtml(mail: EmailContent, src: ImageSource = sourceFor(mail)): string {
  const look = LOOKS[mail.kind];
  const accent = ACCENTS[mail.audience];
  const deep = mix(accent, INK, 0.42);
  const tint = mix(accent, "#ffffff", 0.86);
  const support = config.email.support;
  const preheader = mail.text.split(/\n/)[0]!.slice(0, 120);

  const body = [
    mail.name ? `<p class="hl-h" style="margin:0 0 12px;font:600 16px/1.5 ${FONT};color:${INK};">Hi ${e(mail.name)},</p>` : "",
    mail.code ? codeBoxes(mail.code, accent, deep) : "",
    paragraphs(mail.text),
    mail.steps ? stepChips(mail.steps, accent, deep) : "",
    mail.facts?.length ? factPanel(mail.facts) : "",
    mail.stats?.length ? statTiles(mail.stats, deep) : "",
    mail.meter ? meterBar(mail.meter, accent, deep) : "",
    mail.split ? splitBar(mail.split, accent, deep) : "",
    mail.table?.rows.length ? countTable(mail.table, deep) : "",
    mail.quote
      ? `${table('width="100%" style="margin:0 0 20px;"')}<tr><td class="hl-panel hl-h" style="border-left:4px solid ${accent};background:${PANEL};border-radius:4px 16px 16px 4px;padding:14px 18px;font:400 15px/1.6 ${FONT};color:${INK};">${e(mail.quote).replace(/\n/g, "<br>")}</td></tr></table>`
      : "",
    mail.cta ? button(mail.cta.label, appLink(mail.cta.path), accent, deep) : "",
    mail.link
      ? `<p style="margin:0 0 8px;font:600 14px/1.5 ${FONT};"><a href="${e(appLink(mail.link.path))}" class="hl-accent" style="color:${deep};text-decoration:underline;">${e(mail.link.label)}</a></p>`
      : "",
  ].join("\n");

  return `<!doctype html>
<html lang="en" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${e(oneLine(mail.subject))}</title>
<!--[if mso]><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml><style>table,td,div,p,a,h1{font-family:Arial,sans-serif!important}</style><![endif]-->
<style>
:root{color-scheme:light dark;supported-color-schemes:light dark}
body{margin:0;padding:0;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}
table{border-collapse:separate;mso-table-lspace:0;mso-table-rspace:0}
img{border:0;outline:none;text-decoration:none;-ms-interpolation-mode:bicubic}
@keyframes hl-rise{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:translateY(0)}}
@keyframes hl-shimmer{0%{background-position:0% 50%}100%{background-position:200% 50%}}
@keyframes hl-pulse{0%,100%{box-shadow:0 6px 18px ${accent}40}50%{box-shadow:0 6px 30px ${accent}99}}
.hl-line{background-size:200% 100%;animation:hl-shimmer 5s linear infinite}
.hl-rise{animation:hl-rise .6s ease-out both}
.hl-cta{animation:hl-pulse 2.8s ease-in-out infinite}
@media (prefers-reduced-motion:reduce){.hl-line,.hl-rise,.hl-cta{animation:none!important}}
@media (max-width:620px){.hl-pad{padding-left:20px!important;padding-right:20px!important}.hl-h1{font-size:25px!important}.hl-digit{width:38px!important;height:52px!important;line-height:52px!important;font-size:23px!important}.hl-role{display:none!important}}
@media (prefers-color-scheme:dark){
.hl-page{background:#0b1220!important;background-image:none!important}
.hl-card{background:#111a2e!important;border-color:#22304d!important}
.hl-panel{background:#17223a!important;border-color:#26365a!important}
.hl-h,.hl-h1{color:#f8fafc!important}.hl-p{color:#cbd5e1!important}.hl-muted{color:#94a3b8!important}
.hl-digit{background:#0b1220!important;color:#ffffff!important}
.hl-accent{color:${mix(accent, "#ffffff", 0.3)}!important}
.hl-chip{background:#17223a!important;border-color:#33456b!important;color:#cbd5e1!important}
.hl-track{background:#33456b!important}
.hl-panel td{border-color:#26365a!important}
.hl-foot{border-color:#26365a!important}
}
</style>
</head>
<body class="hl-page" bgcolor="#eaf1f8" style="margin:0;padding:0;background:#eaf1f8;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#eaf1f8;">${e(preheader)}</div>
${table('width="100%" class="hl-page" bgcolor="#eaf1f8" style="background:#eaf1f8;background-image:linear-gradient(155deg,#e6f7f0 0%,#e8f1fb 48%,#f1ecfb 100%);"')}
<tr><td align="center" style="padding:28px 12px 36px;">
<!--[if mso]><table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
${table('width="100%" style="max-width:600px;margin:0 auto;"')}
<tr><td bgcolor="#0b1329" style="border-radius:28px 28px 0 0;background:#0b1329;background-image:linear-gradient(120deg,#063b33 0%,#0b1329 52%,#172554 100%);padding:20px 26px;">
${table('width="100%"')}<tr>
<td style="vertical-align:middle;"><img src="${src("owl")}" width="62" height="20" alt="" style="display:inline-block;vertical-align:middle;width:62px;height:auto;"><img src="${src("wordmark")}" width="124" height="21" alt="HireLens" style="display:inline-block;vertical-align:middle;margin-left:10px;width:124px;height:auto;font:800 16px/21px ${FONT};letter-spacing:3px;color:#ffffff;"></td>
<td class="hl-role" align="right" style="vertical-align:middle;"><span style="display:inline-block;padding:7px 13px;border-radius:999px;border:1px solid ${mix(accent, "#ffffff", 0.2)};font:700 11px/1 ${FONT};letter-spacing:1.4px;text-transform:uppercase;color:${mix(accent, "#ffffff", 0.45)};">${AUDIENCE_LABEL[mail.audience]}</span></td>
</tr></table>
</td></tr>
<tr><td class="hl-line" bgcolor="#22d3ee" style="height:4px;font-size:0;line-height:0;background:#22d3ee;background-image:linear-gradient(90deg,#34d399,#22d3ee,#3b82f6,#22d3ee,#34d399);">&nbsp;</td></tr>
<tr><td class="hl-card hl-pad" bgcolor="#ffffff" style="background:#ffffff;background:rgba(255,255,255,.88);border:1px solid #ffffff;border-top:0;border-radius:0 0 28px 28px;box-shadow:0 24px 60px rgba(15,23,42,.12);padding:26px 28px 8px;">
${table('width="100%"')}<tr><td bgcolor="${tint}" style="background:${tint};border-radius:22px;font-size:0;line-height:0;"><img src="${src("hero")}" width="544" alt="${e(look.heroAlt)}" style="display:block;width:100%;max-width:544px;height:auto;border-radius:22px;font:400 13px/60px ${FONT};color:${deep};text-align:center;"></td></tr></table>
<div style="padding:24px 4px 4px;">
<span style="display:inline-block;padding:7px 13px;border-radius:999px;background:${tint};font:700 11px/1 ${FONT};letter-spacing:1.6px;text-transform:uppercase;color:${deep};">${e(look.eyebrow)}</span>
<h1 class="hl-h1 hl-h" style="margin:14px 0 18px;font:800 29px/1.2 ${FONT};letter-spacing:-.3px;color:${INK};">${e(look.headline)}</h1>
${body}
</div>
${table('width="100%" style="margin-top:14px;"')}<tr><td class="hl-muted hl-foot" style="border-top:1px solid ${EDGE};padding:18px 4px 20px;font:400 12px/1.65 ${FONT};color:${MUTED};">
${e(look.why)}<br>
HireLens will never ask for your password or a code by email, phone or chat.<br>
Need help? Write to <a href="mailto:${e(support)}" class="hl-accent" style="color:${deep};text-decoration:underline;">${e(support)}</a>.${mail.webViewUrl ? ` &middot; <a href="${e(mail.webViewUrl)}" class="hl-accent" style="color:${deep};text-decoration:underline;">View in browser</a>` : ""}
</td></tr></table>
</td></tr>
<tr><td align="center" class="hl-muted" style="padding:18px 12px 0;font:400 11px/1.6 ${FONT};color:#55647a;">Sent by HireLens &middot; an automatic message, so replies to it aren't read.</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
</body>
</html>`;
}

/** The plain-text part: everything the HTML says, as words. */
export function renderEmailText(mail: EmailContent): string {
  const look = LOOKS[mail.kind];
  const lines: string[] = [look.headline.toUpperCase(), ""];
  if (mail.name) lines.push(`Hi ${mail.name},`, "");
  if (mail.code) lines.push(`Your code: ${mail.code}`, "");
  lines.push(mail.text.trim(), "");
  if (mail.steps) lines.push(mail.steps.names.map((s, i) => `${i === mail.steps!.current ? ">" : " "} ${i + 1}. ${s}`).join("\n"), "");
  for (const f of mail.facts ?? []) lines.push(`${f.label}: ${f.value}`);
  if (mail.facts?.length) lines.push("");
  for (const s of mail.stats ?? []) lines.push(`${s.label}: ${s.value}${s.hint ? ` (${s.hint})` : ""}`);
  if (mail.stats?.length) lines.push("");
  if (mail.meter) lines.push(`${mail.meter.label}: ${mail.meter.value} of ${mail.meter.of}`, "");
  if (mail.split) lines.push(mail.split.title, ...mail.split.parts.map((p) => `  ${p.label}: ${p.value}`), "");
  if (mail.table?.rows.length) lines.push(mail.table.title, ...mail.table.rows.map((r) => `  ${r.label}: ${r.value}`), "");
  if (mail.quote) lines.push(`"${mail.quote}"`, "");
  if (mail.cta) lines.push(`${mail.cta.label}: ${appLink(mail.cta.path)}`);
  if (mail.link) lines.push(`${mail.link.label}: ${appLink(mail.link.path)}`);
  lines.push("", "--", look.why, `Need help? ${config.email.support}`, "Sent by HireLens. This is an automatic message.");
  return lines.join("\n").replace(/\n{3,}/g, "\n\n");
}
