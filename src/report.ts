// Aggregates one run into results/<run-id>/report.md (and prints it).
//
//   node src/report.ts --run-id <id>

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { CHECK_DESCRIPTIONS, CHECK_NAMES, runChecks } from "./checks.ts";
import { loadStories } from "./schema.ts";
import type { ResultRow } from "./run.ts";
import { ZERO_USAGE, addUsage, costUsd, percentile, wilson } from "./stats.ts";

const { values: args } = parseArgs({ options: { "run-id": { type: "string" } } });
if (!args["run-id"]) throw new Error("--run-id is required");
const dir = `results/${args["run-id"]}`;
const config = JSON.parse(readFileSync(`${dir}/config.json`, "utf8"));
const rows: ResultRow[] = existsSync(`${dir}/results.jsonl`)
  ? readFileSync(`${dir}/results.jsonl`, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l))
  : [];
const errors: { stage: string; story_id: string; rep: number }[] = existsSync(`${dir}/errors.jsonl`)
  ? readFileSync(`${dir}/errors.jsonl`, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l))
  : [];

const pct = (x: number) => (Number.isNaN(x) ? "—" : `${(x * 100).toFixed(0)}%`);
const ci = (passes: number, n: number) => {
  const w = wilson(passes, n);
  return `${pct(w.rate)} (${passes}/${n}) · 95% CI ${pct(w.lo)}–${pct(w.hi)}`;
};

// Deterministic checks are re-run on the stored outputs with the current
// grader, so a grader fix applies to old runs without new API calls.
const storyById = new Map(loadStories().map((s) => [s.id, s]));
for (const r of rows) if (r.status === "ok" && r.output) r.checks = runChecks(storyById.get(r.story_id)!, r.output);

const expected = config.stories.length * config.reps;
const graded = rows.filter((r) => r.status === "ok" && r.checks);
const byStatus = (s: string) => rows.filter((r) => r.status === s).length;
// An error that a resumed run later recovered from is not counted.
const gradedPairs = new Set(rows.map((r) => `${r.story_id}|${r.rep}`));
const genErrors = new Set(
  errors.filter((e) => e.stage === "generate" && !gradedPairs.has(`${e.story_id}|${e.rep}`)).map((e) => `${e.story_id}|${e.rep}`),
).size;

const lines: string[] = [];
lines.push(`# Eval report — run ${config.run_id}`, "");
lines.push(
  `Generator \`${config.generator.model}\` (effort ${config.generator.effort}, prompt ${config.generator.prompt ?? "v1"} · ${config.generator.prompt_hash ?? config.generator.prompt_version}) · ` +
    (config.judge ? `judge \`${config.judge.model}\` x${config.judge.times}` : "judge off") +
    ` · ${config.stories.length} stories x ${config.reps} reps · git ${config.git_sha}`,
  "",
);

lines.push("## Outcomes", "");
lines.push("| Outcome | Count |", "|---|---|");
lines.push(`| Graded (valid output) | ${graded.length} |`);
lines.push(`| Truncated (hit max_tokens) | ${byStatus("truncated")} |`);
lines.push(`| Refusal | ${byStatus("refusal")} |`);
lines.push(`| Output did not match schema | ${byStatus("schema_failed")} |`);
lines.push(`| Infrastructure error (not graded) | ${genErrors} |`);
lines.push(`| Not run yet | ${Math.max(0, expected - rows.length - genErrors)} |`, "");

lines.push("## Deterministic checks", "", "Pass rate over graded outputs, with a 95% Wilson interval.", "");
lines.push("| Check | What it verifies | Pass rate |", "|---|---|---|");
for (const name of CHECK_NAMES) {
  const passes = graded.filter((r) => r.checks![name].pass).length;
  lines.push(`| \`${name}\` | ${CHECK_DESCRIPTIONS[name]} | ${ci(passes, graded.length)} |`);
}
const allPass = graded.filter((r) => CHECK_NAMES.every((n) => r.checks![n].pass)).length;
lines.push(`| **all checks** | Every check above passes for the same output | **${ci(allPass, graded.length)}** |`, "");

const judged = graded.filter((r) => r.judge?.status === "ok");
if (config.judge) {
  lines.push("## LLM judge: are the coverage claims real?", "");
  const judgeFails = graded.filter((r) => r.judge?.status === "error").length;
  let claims = 0;
  let supported = 0;
  for (const r of judged) {
    if (r.judge?.status !== "ok") continue;
    claims += r.judge.scores[0].claims;
    supported += r.judge.scores[0].supported;
  }
  const verified = judged.filter((r) => r.judge?.status === "ok" && r.judge.scores[0].verified_coverage).length;
  lines.push("| Metric | Value |", "|---|---|");
  lines.push(`| Claims the judge accepted ("case X covers ACy") | ${ci(supported, claims)} |`);
  lines.push(`| Outputs where every AC has at least one accepted claim | ${ci(verified, judged.length)} |`);
  lines.push(`| Judge errors (excluded) | ${judgeFails} |`);
  const agreements = judged.flatMap((r) => (r.judge?.status === "ok" && r.judge.agreement !== null ? [r.judge.agreement] : []));
  if (agreements.length) {
    const mean = agreements.reduce((a, b) => a + b, 0) / agreements.length;
    lines.push(`| Judge self-agreement (same output judged twice) | ${pct(mean)} over ${agreements.length} outputs |`);
  }
  lines.push("");
  const rejected = judged.flatMap((r) =>
    r.judge?.status === "ok" ? r.judge.scores[0].rejected.map((x) => ({ ...x, story: r.story_id, rep: r.rep })) : [],
  );
  if (rejected.length) {
    lines.push("<details><summary>Rejected claims</summary>", "");
    for (const x of rejected) lines.push(`- ${x.story} rep ${x.rep}: ${x.case_id} → ${x.ac_id}: ${x.reason}`);
    lines.push("", "</details>", "");
  }
}

lines.push("## Per story", "");
lines.push("| Story | Graded | All checks | Failed checks (count) | Cases per output (median) |", "|---|---|---|---|---|");
for (const id of config.stories as string[]) {
  const sr = graded.filter((r) => r.story_id === id);
  const fails = new Map<string, number>();
  for (const r of sr) for (const n of CHECK_NAMES) if (!r.checks![n].pass) fails.set(n, (fails.get(n) ?? 0) + 1);
  const failText = [...fails].map(([k, v]) => `${k} (${v})`).join(", ") || "—";
  const sizes = sr.map((r) => r.output!.test_cases.length);
  const allOk = sr.filter((r) => CHECK_NAMES.every((n) => r.checks![n].pass)).length;
  lines.push(`| ${id} | ${sr.length}/${config.reps} | ${allOk}/${sr.length} | ${failText} | ${sizes.length ? percentile(sizes, 50) : "—"} |`);
}
lines.push("");

const genUsage = rows.reduce((acc, r) => addUsage(acc, r.usage), ZERO_USAGE);
const judgeUsage = rows.reduce(
  (acc, r) => (r.judge ? r.judge.usage.reduce((a, u) => addUsage(a, u), acc) : acc),
  ZERO_USAGE,
);
const genCost = costUsd(config.generator.model, genUsage);
const judgeCost = config.judge ? costUsd(config.judge.model, judgeUsage) : 0;
const lat = rows.map((r) => r.latency_ms);
lines.push("## Cost and latency", "");
lines.push("| | Input tokens | Output tokens | Cost (USD) |", "|---|---|---|---|");
lines.push(`| Generator | ${genUsage.input_tokens} | ${genUsage.output_tokens} | $${genCost.toFixed(2)} |`);
if (config.judge) lines.push(`| Judge | ${judgeUsage.input_tokens} | ${judgeUsage.output_tokens} | $${judgeCost.toFixed(2)} |`);
lines.push(`| **Total** | | | **$${(genCost + judgeCost).toFixed(2)}** |`, "");
lines.push(
  `Generator latency (successful request only): p50 ${(percentile(lat, 50) / 1000).toFixed(1)} s · p90 ${(percentile(lat, 90) / 1000).toFixed(1)} s. ` +
    `Requests needing a retry: ${rows.filter((r) => r.attempts > 1).length}.`,
  "",
);

const md = lines.join("\n");
writeFileSync(`${dir}/report.md`, md);
console.log(md);
