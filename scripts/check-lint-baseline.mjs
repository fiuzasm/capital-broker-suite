import { readFileSync } from "node:fs";

function countByRule(file) {
  const results = JSON.parse(readFileSync(file, "utf8"));
  const counts = new Map();
  for (const result of results) {
    if (result.fatalErrorCount) throw new Error(`ESLint could not parse ${result.filePath}`);
    for (const message of result.messages) {
      if (message.severity !== 2) continue;
      const rule = message.ruleId ?? "unknown";
      counts.set(rule, (counts.get(rule) ?? 0) + 1);
    }
  }
  return counts;
}

const [baseFile, candidateFile] = process.argv.slice(2);
const baseline = countByRule(baseFile);
const candidate = countByRule(candidateFile);
for (const [rule, count] of candidate) {
  const previous = baseline.get(rule) ?? 0;
  if (count > previous) {
    console.error(`${rule}: ${previous} -> ${count} errors`);
    process.exitCode = 1;
  }
}
if (!process.exitCode) {
  const total = (counts) => [...counts.values()].reduce((sum, count) => sum + count, 0);
  console.log(`ESLint: no increase by rule (${total(baseline)} -> ${total(candidate)} errors)`);
}
