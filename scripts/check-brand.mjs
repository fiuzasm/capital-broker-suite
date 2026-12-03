import { execFileSync } from "node:child_process";

const [base, head = "HEAD"] = process.argv.slice(2);
if (!base) throw new Error("Informe o commit-base.");
const diff = execFileSync(
  "git",
  [
    "diff",
    "--no-ext-diff",
    "--unified=0",
    base,
    head,
    "--",
    "src",
    "public",
    "supabase/functions",
    "supabase/migrations",
  ],
  { encoding: "utf8" },
);
let file = "";
let line = 0;

for (const entry of diff.split("\n")) {
  if (entry.startsWith("+++ b/")) {
    file = entry.slice(6);
    continue;
  }
  const hunk = /^@@ .* \+(\d+)(?:,\d+)? @@/.exec(entry);
  if (hunk) {
    line = Number(hunk[1]);
    continue;
  }
  if (!entry.startsWith("+") || !line) continue;
  // The legacy contract sequence is an issued identifier.
  const text = entry.slice(1).replace(/\b(?:FCC Imob|FCC-CTR)\b/g, "");
  if (
    /\b(?:FCC|FC)\b|\bF\.\s*C\.(?:\s*C\.)?/.test(text) &&
    !/^\s*(?:\/\/|\*|import\b|export\s+type\b)/.test(text)
  ) {
    console.error(
      `${file}:${line}: use o nome completo Ferreira Costa Capital em conteúdo de interface.`,
    );
    process.exitCode = 1;
  }
  line++;
}
