// `bun run gate:hash` — turns the hidden super-admin gate's passphrase into the
// value for SUPERADMIN_PASSPHRASE_HASH (docs/env-setup.md §7).
//
// The passphrase is typed here and never written anywhere: only its bcrypt
// hash is printed, base64-encoded because a bcrypt hash is full of `$`, which
// .env loaders would expand as variables.
import bcrypt from "bcryptjs";
import { BCRYPT_COST } from "../src/lib/password.js";

const passphrase = prompt("Passphrase (it is not saved anywhere):")?.trim() ?? "";
if (passphrase.length < 12) {
  console.error("Use at least 12 characters — this passphrase is the only lock on the super-admin panel.");
  process.exit(1);
}
const hash = await bcrypt.hash(passphrase, BCRYPT_COST);
console.log("\nAdd this line to server/.env (and to Vercel), then restart the server:\n");
console.log(`SUPERADMIN_PASSPHRASE_HASH=${Buffer.from(hash, "utf8").toString("base64")}`);
