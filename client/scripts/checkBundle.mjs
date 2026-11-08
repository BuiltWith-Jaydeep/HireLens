// Runs at the end of `bun run build` (phases.md B16): the build fails if the
// app bundle holds anything of the tests' fake server or the demo seed data.
// Those live in src/test/ and shared/demo/ — app code must never import them.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// One string per thing that must stay out: a demo company, a demo user's id
// and email, and the old console switch of the in-app mock.
const FORBIDDEN = ["Threadline Apparel", "u-rec-1", "amit@hirelens.com", "__hirelensFailureRate"];

const dist = fileURLToPath(new URL("../dist", import.meta.url));

function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(dir, entry.name)) : /\.(js|css|html)$/.test(entry.name) ? [join(dir, entry.name)] : []
  );
}

const found = [];
for (const file of files(dist)) {
  const text = readFileSync(file, "utf8");
  for (const word of FORBIDDEN) if (text.includes(word)) found.push(`  "${word}" in ${file}`);
}

// Chrome ignores -webkit-backdrop-filter. The CSS minifier drops the unprefixed line when it comes
// BEFORE the prefixed one, which silently removed every frosted-glass blur from the production build
// (found in UI polish Phase 1). Write the prefixed line first; this check fails if a rule has only the prefixed one.
for (const file of files(dist).filter((f) => f.endsWith(".css"))) {
  for (const rule of readFileSync(file, "utf8").split("}")) {
    if (rule.includes("-webkit-backdrop-filter:") && !/(^|[^-])backdrop-filter:/.test(rule)) {
      found.push(`  a rule with -webkit-backdrop-filter but no backdrop-filter in ${file}: ${rule.slice(-100).trim()}`);
    }
  }
}

if (found.length) {
  console.error(
    `\nBundle check failed:\n${found.join("\n")}\n\n` +
      "Some app file imports from shared/demo/ or src/test/. Find it with:\n" +
      '  grep -rnE "shared/demo|/test/" src --include=*.ts --include=*.tsx | grep -v -E "\\.test\\.|src/test/"\n'
  );
  process.exit(1);
}
console.log("Bundle check passed: no demo or test code in dist/.");
