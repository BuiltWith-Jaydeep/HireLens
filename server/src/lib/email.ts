// Outgoing email. B5 only RECORDS each email in EmailLog (status "logged") —
// real sending (Gmail SMTP, EMAIL_MODE, after-commit delivery) arrives in B7,
// behind this same function.
import type { EmailKind } from "@shared/types/index.js";
import type { Db } from "./accounts.js";
import { newId } from "./ids.js";

export interface OutgoingEmail {
  to: string;
  kind: EmailKind;
  subject: string;
  text: string;
}

export async function sendEmail(db: Db, mail: OutgoingEmail): Promise<void> {
  await db.emailLog.create({
    data: { id: newId("emailLog"), to: mail.to, kind: mail.kind, subject: mail.subject, text: mail.text, status: "logged" },
  });
}
