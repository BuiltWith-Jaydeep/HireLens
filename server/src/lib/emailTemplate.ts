// The HTML of every HireLens email (B7): one layout, one look per EmailKind.
//
// Safe by construction:
//   • every value a person typed (names, company names, reasons) is escaped;
//   • no scripts, no remote images or fonts, no tracking pixel — the lens is drawn in CSS;
//   • links go only to this site, and never carry a code or a token.
//
// Motion is an extra: Apple Mail and iOS Mail play the animations; Gmail and
// Outlook ignore @keyframes and show the same email as a still. Nothing depends on it.
import type { EmailKind } from "@shared/types/index.js";
import { config } from "../config.js";

export interface EmailContent {
  kind: EmailKind;
  subject: string;
  /** Plain words, paragraphs separated by a blank line. Also sent as the text part. */
  text: string;
  /** A 6-digit code, shown as large boxes. */
  code?: string;
  /** Something a person wrote that the reader must see as written (a rejection reason). */
  quote?: string;
  /** A button to a page of the app, e.g. { label: "Open requests", path: "/super/requests" }. */
  cta?: { label: string; path: string };
}

interface Look {
  /** Small label above the headline. */
  eyebrow: string;
  headline: string;
  accent: string;
  /** Drawn inside the lens. */
  glyph: string;
}

const LOOKS: Record<EmailKind, Look> = {
  "verification-code": { eyebrow: "Verify your email", headline: "Your verification code", accent: "#22d3ee", glyph: "&#10003;" },
  "account-setup-code": { eyebrow: "Finish setting up", headline: "Your setup code", accent: "#a78bfa", glyph: "&#9733;" },
  "request-received": { eyebrow: "Request received", headline: "We've got it", accent: "#38bdf8", glyph: "&#10003;" },
  "request-approved": { eyebrow: "Approved", headline: "You're in", accent: "#34d399", glyph: "&#10003;" },
  "request-rejected": { eyebrow: "Decision", headline: "Your request wasn't approved", accent: "#fb7185", glyph: "&#33;" },
  "request-expired": { eyebrow: "Expired", headline: "Your request has expired", accent: "#fbbf24", glyph: "&#8987;" },
  "access-requested": { eyebrow: "Needs your review", headline: "Someone is waiting for you", accent: "#fbbf24", glyph: "&#9679;" },
  "recruiter-invited": { eyebrow: "You're invited", headline: "Your account is ready", accent: "#a78bfa", glyph: "&#9733;" },
  "account-disabled": { eyebrow: "Account notice", headline: "Your account was disabled", accent: "#fb7185", glyph: "&#33;" },
  "password-reset": { eyebrow: "Password reset", headline: "Your password was reset", accent: "#a78bfa", glyph: "&#9733;" },
  "company-disabled": { eyebrow: "Account notice", headline: "A change to your company's account", accent: "#fb7185", glyph: "&#33;" },
  "company-change-decided": { eyebrow: "Company details", headline: "Your change request was decided", accent: "#38bdf8", glyph: "&#10003;" },
};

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

/** A link into the app (hash router). Only paths — never an outside address. */
export function appLink(path: string): string {
  const safe = path.startsWith("/") && !path.startsWith("//") ? path : "/";
  return `${config.clientUrl.replace(/\/+$/, "")}/#${safe}`;
}

const paragraphs = (text: string) =>
  text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map(
      (p) =>
        `<p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#334155;">${escapeHtml(p).replace(/\n/g, "<br>")}</p>`
    )
    .join("");

function codeBoxes(code: string, accent: string): string {
  const cells = [...code]
    .map(
      (digit, i) =>
        `<td class="hl-digit hl-d${i}" style="width:44px;height:56px;border-radius:12px;background:#0f172a;border:1px solid ${accent};color:#ffffff;font:700 26px/56px 'Courier New',Courier,monospace;text-align:center;">${escapeHtml(digit)}</td><td style="width:8px;font-size:0;">&nbsp;</td>`
    )
    .join("");
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:8px auto 24px;"><tr>${cells}</tr></table>`;
}

/** The whole HTML document of one email. */
export function renderEmailHtml(mail: EmailContent): string {
  const look = LOOKS[mail.kind];
  const digitDelays = [0, 1, 2, 3, 4, 5].map((i) => `.hl-d${i}{animation-delay:${(0.15 + i * 0.09).toFixed(2)}s}`).join("");
  const quote = mail.quote
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 20px;"><tr><td style="border-left:3px solid ${look.accent};background:#f8fafc;border-radius:0 10px 10px 0;padding:12px 16px;font-size:14px;line-height:1.6;color:#0f172a;">${escapeHtml(mail.quote).replace(/\n/g, "<br>")}</td></tr></table>`
    : "";
  const cta = mail.cta
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px;"><tr><td class="hl-cta" style="border-radius:12px;background:#0f172a;"><a href="${escapeHtml(appLink(mail.cta.path))}" style="display:inline-block;padding:13px 26px;font:700 13px/1 Arial,Helvetica,sans-serif;letter-spacing:1.5px;text-transform:uppercase;color:#ffffff;text-decoration:none;border-radius:12px;border:1px solid ${look.accent};">${escapeHtml(mail.cta.label)} &rarr;</a></td></tr></table>`
    : "";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${escapeHtml(oneLine(mail.subject))}</title>
<style>
@keyframes hl-pulse{0%{transform:scale(.9);opacity:.55}50%{transform:scale(1.12);opacity:0}100%{transform:scale(.9);opacity:0}}
@keyframes hl-rise{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:translateY(0)}}
@keyframes hl-sweep{0%{background-position:0% 50%}100%{background-position:200% 50%}}
@keyframes hl-glow{0%,100%{box-shadow:0 0 0 0 rgba(34,211,238,0)}50%{box-shadow:0 0 22px 2px rgba(34,211,238,.35)}}
.hl-head{background-size:200% 200%;animation:hl-sweep 9s linear infinite}
.hl-ring{animation:hl-pulse 2.6s ease-out infinite}
.hl-card{animation:hl-rise .6s ease-out both}
.hl-digit{animation:hl-rise .5s ease-out both}
${digitDelays}
.hl-cta{animation:hl-glow 3s ease-in-out infinite}
@media (prefers-reduced-motion:reduce){.hl-head,.hl-ring,.hl-card,.hl-digit,.hl-cta{animation:none!important}}
@media (max-width:520px){.hl-pad{padding:24px 20px!important}.hl-digit{width:36px!important;height:48px!important;line-height:48px!important;font-size:22px!important}}
</style>
</head>
<body style="margin:0;padding:0;background:#e2e8f0;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#e2e8f0;">
<tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="hl-card" style="max-width:560px;border-radius:20px;overflow:hidden;background:#ffffff;box-shadow:0 18px 50px rgba(15,23,42,.18);">
<tr><td class="hl-head" align="center" style="padding:34px 24px 30px;background-color:#0b1329;background-image:linear-gradient(120deg,#022c22,#0b1329,#1e1b4b,#0b1329,#022c22);">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" style="position:relative;width:64px;height:64px;">
<div class="hl-ring" style="position:absolute;top:0;left:0;width:60px;height:60px;border-radius:50%;border:2px solid ${look.accent};"></div>
<div style="width:60px;height:60px;border-radius:50%;border:2px solid ${look.accent};background:rgba(255,255,255,.06);font:700 26px/60px Arial,Helvetica,sans-serif;color:${look.accent};text-align:center;">${look.glyph}</div>
</td></tr></table>
<div style="margin-top:16px;font:800 13px/1 Arial,Helvetica,sans-serif;letter-spacing:6px;color:#ffffff;">HIRELENS</div>
</td></tr>
<tr><td class="hl-pad" style="padding:34px 40px 12px;font-family:Arial,Helvetica,sans-serif;">
<div style="font:700 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2.5px;text-transform:uppercase;color:${look.accent};margin-bottom:10px;">${escapeHtml(look.eyebrow)}</div>
<h1 style="margin:0 0 20px;font:800 24px/1.25 Arial,Helvetica,sans-serif;color:#0f172a;">${escapeHtml(look.headline)}</h1>
${mail.code ? codeBoxes(mail.code, look.accent) : ""}
${paragraphs(mail.text)}
${quote}
${cta}
</td></tr>
<tr><td class="hl-pad" style="padding:18px 40px 30px;border-top:1px solid #e2e8f0;font:400 12px/1.6 Arial,Helvetica,sans-serif;color:#64748b;">
HireLens will never ask for your password or this code by email, phone or chat. If you didn't expect this message, you can ignore it — nothing happens without you.
</td></tr>
</table>
<div style="max-width:560px;padding:16px 8px 0;font:400 11px/1.5 Arial,Helvetica,sans-serif;color:#94a3b8;text-align:center;">Sent by HireLens &middot; This is an automatic message, please don't reply.</div>
</td></tr>
</table>
</body>
</html>`;
}
