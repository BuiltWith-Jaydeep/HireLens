// Google Sheets, for one thing: adding a row to the contact form's sheet (Phase 9).
// A service account signs a short-lived token (RS256, node:crypto; no SDK), and the
// Sheets "append" call writes with valueInputOption RAW, so Google never turns a
// cell into a formula. Every cell is also neutralised here (a leading ' on anything
// that could start a formula) because someone may later export or paste the sheet.
import { createSign } from "node:crypto";
import { config } from "../config.js";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/spreadsheets";
/** The tab the rows go to, and the header row written once by the owner. */
export const SHEET_RANGE = "Messages!A:F";
export const SHEET_HEADER = ["Received (IST)", "Name", "Email", "Topic", "Message", "No."];

/** Text a spreadsheet could read as a formula or a command gets a leading ' (shown as plain text). */
export function neutralise(value: string): string {
  // eslint-disable-next-line no-control-regex
  const clean = value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").slice(0, 2000);
  return /^[\s]*[=+\-@|%]/.test(clean) || /^[\t\r]/.test(value) ? `'${clean}` : clean;
}

let cached: { token: string; until: number } | null = null;

const b64 = (input: string | Buffer) => Buffer.from(input).toString("base64url");

async function accessToken(post: typeof fetch): Promise<string> {
  const sheet = config.contactSheet;
  if (!sheet) throw new Error("The contact sheet is not configured.");
  if (cached && cached.until > Date.now() + 60_000) return cached.token;
  const now = Math.floor(Date.now() / 1000);
  const claim = b64(JSON.stringify({ iss: sheet.email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3000 }));
  const head = b64(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const signature = createSign("RSA-SHA256").update(`${head}.${claim}`).sign(sheet.key).toString("base64url");
  const res = await post(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${head}.${claim}.${signature}` }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Google sign-in refused (${res.status}).`);
  const body = (await res.json()) as { access_token?: unknown; expires_in?: unknown };
  if (typeof body.access_token !== "string") throw new Error("Google sign-in gave no token.");
  cached = { token: body.access_token, until: Date.now() + (Number(body.expires_in) || 3000) * 1000 };
  return body.access_token;
}

/** Tests install their own sender; `undefined` puts the real one back. */
let sender: ((row: string[]) => Promise<void>) | undefined;

export function sheetConfigured(): boolean {
  return sender !== undefined || config.contactSheet !== null;
}

export function setSheetSender(next: typeof sender): void {
  sender = next;
}

/** Add one row. Throws when Google refuses or can't be reached; the caller keeps the message. */
export async function appendRow(row: string[], post: typeof fetch = fetch): Promise<void> {
  const cells = row.map(neutralise);
  if (sender) return sender(cells);
  const sheet = config.contactSheet;
  if (!sheet) throw new Error("The contact sheet is not configured.");
  const token = await accessToken(post);
  const url =
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheet.id)}/values/${encodeURIComponent(SHEET_RANGE)}:append` +
    "?valueInputOption=RAW&insertDataOption=INSERT_ROWS";
  const res = await post(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ values: [cells] }),
    signal: AbortSignal.timeout(8000),
  });
  if (res.status === 401) cached = null;
  if (!res.ok) throw new Error(`Google Sheets refused the row (${res.status}).`);
  await numberRow(sheet.id, token, res, post);
}

/** BUG-009: the last column is a running number (row 2 is message 1), not a database id.
 *  It is written from the row Google says it used, so it follows the sheet itself. Cosmetic:
 *  a failure here never loses the message or makes it be sent twice. */
async function numberRow(sheetId: string, token: string, appended: Response, post: typeof fetch): Promise<void> {
  try {
    const body = (await appended.json()) as { updates?: { updatedRange?: unknown } };
    const range = typeof body.updates?.updatedRange === "string" ? body.updates.updatedRange : "";
    const row = Number(/!A(\d+):F\d+$/.exec(range)?.[1]);
    if (!Number.isInteger(row) || row < 2) return;
    const cell = encodeURIComponent(`Messages!F${row}`);
    await post(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}/values/${cell}?valueInputOption=RAW`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ values: [[row - 1]] }),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    // leave the cell empty
  }
}
