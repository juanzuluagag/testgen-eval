// Eval runner: each story x N reps -> generate -> deterministic checks -> optional judge.
//
//   node src/run.ts [--prompt v1] [--reps 3] [--stories S1,S2] [--judge] [--judge-twice]
//                   [--concurrency 4] [--run-id <id>]
//
// Writes results/<run-id>/{config.json, results.jsonl, errors.jsonl}.
// Re-running with the same --run-id resumes: finished (story, rep) pairs are skipped.

import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { parseArgs } from "node:util";
import { runChecks } from "./checks.ts";
import type { CheckName, CheckResult } from "./checks.ts";
import { GENERATOR_EFFORT, GENERATOR_MODEL, PROMPTS, generateSuite, promptHash } from "./generator.ts";
import type { PromptId } from "./generator.ts";
import { JUDGE_EFFORT, JUDGE_MODEL, claimsOf, judgeSuite, scoreJudgment } from "./judge.ts";
import type { JudgeScore } from "./judge.ts";
import { InfraError, makeClient } from "./llm.ts";
import type { CallResult, Status, Usage } from "./llm.ts";
import { loadStories } from "./schema.ts";
import type { Story, TestSuite } from "./schema.ts";

export type JudgeRecord =
  | { status: "ok"; scores: JudgeScore[]; agreement: number | null; usage: Usage[]; latency_ms: number[] }
  | { status: "error"; error: string; usage: Usage[] };

export type ResultRow = {
  story_id: string;
  rep: number;
  status: Status;
  stop_reason: string | null;
  model_served: string;
  attempts: number;
  latency_ms: number;
  usage: Usage;
  output: TestSuite | null;
  raw_text?: string;
  schema_error?: string;
  checks: Record<CheckName, CheckResult> | null;
  judge: JudgeRecord | null;
};

const { values: args } = parseArgs({
  options: {
    prompt: { type: "string", default: "v1" },
    reps: { type: "string", default: "3" },
    stories: { type: "string" },
    judge: { type: "boolean", default: false },
    "judge-twice": { type: "boolean", default: false },
    concurrency: { type: "string", default: "4" },
    "run-id": { type: "string" },
  },
});

if (!(args.prompt! in PROMPTS)) throw new Error(`--prompt must be one of: ${Object.keys(PROMPTS).join(", ")}`);
const promptId = args.prompt as PromptId;
const reps = Number(args.reps);
const concurrency = Number(args.concurrency);
if (!Number.isInteger(reps) || reps < 1) throw new Error("--reps must be a positive integer");
if (!Number.isInteger(concurrency) || concurrency < 1) throw new Error("--concurrency must be a positive integer");
const useJudge = args.judge || args["judge-twice"];
const judgeTimes = args["judge-twice"] ? 2 : 1;

let stories = loadStories();
if (args.stories) {
  const wanted = new Set(args.stories.split(",").map((s) => s.trim()));
  stories = stories.filter((s) => wanted.has(s.id));
  const unknown = [...wanted].filter((id) => !stories.some((s) => s.id === id));
  if (unknown.length) throw new Error(`unknown story id(s): ${unknown.join(", ")}`);
}

const runId = args["run-id"] ?? new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const dir = `results/${runId}`;
mkdirSync(dir, { recursive: true });
const resultsPath = `${dir}/results.jsonl`;
const errorsPath = `${dir}/errors.jsonl`;

const gitSha = (() => {
  try {
    return execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return "uncommitted";
  }
})();

const config = {
  run_id: runId,
  generator: { model: GENERATOR_MODEL, effort: GENERATOR_EFFORT, prompt: promptId, prompt_hash: promptHash(promptId) },
  judge: useJudge ? { model: JUDGE_MODEL, effort: JUDGE_EFFORT, times: judgeTimes } : null,
  reps,
  stories: stories.map((s) => s.id),
  git_sha: gitSha,
  sdk_version: JSON.parse(readFileSync("node_modules/@anthropic-ai/sdk/package.json", "utf8")).version,
};
const configPath = `${dir}/config.json`;
if (existsSync(configPath)) {
  // Resuming must not mix two different setups in one run.
  const prev = JSON.parse(readFileSync(configPath, "utf8"));
  for (const key of ["generator", "judge"] as const) {
    if (JSON.stringify(prev[key]) !== JSON.stringify(config[key])) {
      throw new Error(`run ${runId} was started with a different ${key} config; use a new --run-id`);
    }
  }
}
writeFileSync(configPath, JSON.stringify({ ...config, started_at: new Date().toISOString() }, null, 2));

const done = new Set<string>();
if (existsSync(resultsPath)) {
  for (const line of readFileSync(resultsPath, "utf8").split("\n").filter(Boolean)) {
    const row = JSON.parse(line) as ResultRow;
    done.add(`${row.story_id}|${row.rep}`);
  }
}

const client = makeClient();

async function runJudge(story: Story, suite: TestSuite): Promise<JudgeRecord> {
  const claims = claimsOf(story, suite);
  const usage: Usage[] = [];
  const scores: JudgeScore[] = [];
  const latency: number[] = [];
  const verdictSets: Map<string, boolean>[] = [];
  try {
    for (let i = 0; i < judgeTimes; i++) {
      const res: CallResult<{ verdicts: { case_id: string; ac_id: string; supported: boolean; reason: string }[] }> =
        await judgeSuite(client, story, suite, claims);
      usage.push(res.usage);
      latency.push(res.latency_ms);
      if (res.status !== "ok" || !res.parsed) throw new Error(`judge output not usable: ${res.status} ${res.schema_error ?? ""}`);
      scores.push(scoreJudgment(story, claims, res.parsed));
      verdictSets.push(new Map(res.parsed.verdicts.map((v) => [`${v.case_id.trim()}|${v.ac_id.trim()}`, v.supported])));
    }
  } catch (err) {
    const error = err instanceof InfraError ? `${err.errorClass}: ${err.message}` : (err as Error).message;
    return { status: "error", error, usage };
  }
  let agreement: number | null = null;
  if (verdictSets.length === 2 && claims.length) {
    const [a, b] = verdictSets;
    agreement = claims.filter((c) => a.get(`${c.case_id}|${c.ac_id}`) === b.get(`${c.case_id}|${c.ac_id}`)).length / claims.length;
  }
  return { status: "ok", scores, agreement, usage, latency_ms: latency };
}

async function runOne(story: Story, rep: number): Promise<void> {
  try {
    const gen = await generateSuite(client, story, promptId);
    const checks = gen.status === "ok" && gen.parsed ? runChecks(story, gen.parsed) : null;
    const judge = useJudge && gen.status === "ok" && gen.parsed ? await runJudge(story, gen.parsed) : null;
    if (judge?.status === "error") {
      appendFileSync(errorsPath, JSON.stringify({ story_id: story.id, rep, stage: "judge", error: judge.error }) + "\n");
    }
    const row: ResultRow = {
      story_id: story.id,
      rep,
      status: gen.status,
      stop_reason: gen.stop_reason,
      model_served: gen.model_served,
      attempts: gen.attempts,
      latency_ms: gen.latency_ms,
      usage: gen.usage,
      output: gen.parsed,
      ...(gen.status === "ok" ? {} : { raw_text: gen.raw_text, schema_error: gen.schema_error }),
      checks,
      judge,
    };
    appendFileSync(resultsPath, JSON.stringify(row) + "\n");
    const failed = checks ? Object.entries(checks).filter(([, r]) => !r.pass).map(([k]) => k) : [];
    const judgeNote =
      judge?.status === "ok" ? ` judge ${judge.scores[0].supported}/${judge.scores[0].claims}` : judge ? " judge ERROR" : "";
    console.log(
      `${story.id} rep ${rep}: ${gen.status}${checks ? (failed.length ? ` FAIL ${failed.join(",")}` : " all checks pass") : ""}${judgeNote}`,
    );
  } catch (err) {
    // Infrastructure failure: no scorable output, so it is logged apart and never graded.
    const e = err instanceof InfraError ? err : new InfraError("harness", (err as Error).message, 1);
    appendFileSync(
      errorsPath,
      JSON.stringify({ story_id: story.id, rep, stage: "generate", error_class: e.errorClass, message: e.message, attempts: e.attempts }) + "\n",
    );
    console.log(`${story.id} rep ${rep}: ERROR ${e.errorClass} (${e.message})`);
  }
}

const queue = stories.flatMap((s) => Array.from({ length: reps }, (_, i) => ({ story: s, rep: i + 1 }))).filter(
  (t) => !done.has(`${t.story.id}|${t.rep}`),
);
console.log(`run ${runId}: ${queue.length} to do (${done.size} already done), judge ${useJudge ? `x${judgeTimes}` : "off"}`);

let next = 0;
await Promise.all(
  Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
    while (next < queue.length) {
      const task = queue[next++];
      await runOne(task.story, task.rep);
    }
  }),
);
console.log(`done. Report: node src/report.ts --run-id ${runId}`);
