// `bun scripts/emailSendSamples.ts a@x.com b@y.com` — sends one made-up example
// of every email to the given inboxes, to look at them in real mail apps.
// Goes through the main Gmail account, one after another; nothing is stored.
import path from "node:path";
import nodemailer from "nodemailer";
import { config } from "../src/config.js";
import { heroFileOf, picturesAreHosted, renderEmailHtml, renderEmailText } from "../src/lib/email/layout.js";
import { SAMPLES } from "./emailSamples.js";

// `--only=19` sends just that sample.
const only = Number(process.argv.find((a) => a.startsWith("--only="))?.slice(7)) || 0;
const to = process.argv.slice(2).filter((a) => !a.startsWith("--"));
if (to.length === 0) throw new Error("Give at least one address.");

const assets = path.join(import.meta.dir, "..", "src", "lib", "email", "heroes");
const smtp = nodemailer.createTransport({
  service: "gmail",
  pool: true,
  maxConnections: 1,
  auth: { user: config.email.smtpUser, pass: config.email.smtpPass },
});

let failed = 0;
for (const [i, { mail }] of SAMPLES.entries()) {
  if (only && only !== i + 1) continue;
  for (const address of to) {
    try {
      await smtp.sendMail({
        from: config.email.from,
        to: address,
        subject: `[Sample ${i + 1}/${SAMPLES.length}] ${mail.subject}`,
        text: renderEmailText(mail),
        html: renderEmailHtml(mail),
        attachments: picturesAreHosted() ? [] : [
          { filename: "owl.png", path: path.join(assets, "owl.png"), cid: "hl-owl", contentDisposition: "inline" },
          { filename: "wordmark.png", path: path.join(assets, "wordmark.png"), cid: "hl-wordmark", contentDisposition: "inline" },
          { filename: "hero.gif", path: path.join(assets, heroFileOf(mail)), cid: "hl-hero", contentDisposition: "inline" },
        ],
      });
      console.log(`sent ${i + 1} ${mail.kind} -> ${address}`);
    } catch (err) {
      failed += 1;
      console.error(`FAILED ${i + 1} ${mail.kind} -> ${address}: ${err instanceof Error ? err.message : err}`);
    }
  }
}
smtp.close();
console.log(`\n${SAMPLES.length * to.length - failed} sent, ${failed} failed`);
