// Judge calibration (online, costs a few cents): before trusting the judge,
// check it on claims whose right answer is known.
//
//   node src/calibrate-judge.ts [--times 3]
//
// Input: the hand-written S3 reference suite, plus two claims planted to be
// false. A good judge accepts every true claim and rejects both planted ones,
// every time.

import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { claimsOf, judgeSuite, scoreJudgment } from "./judge.ts";
import { makeClient } from "./llm.ts";
import { TestSuite, loadStories } from "./schema.ts";
import { ZERO_USAGE, addUsage, costUsd } from "./stats.ts";
import { JUDGE_MODEL } from "./judge.ts";

const { values: args } = parseArgs({ options: { times: { type: "string", default: "3" } } });
const times = Number(args.times);

const story = loadStories().find((s) => s.id === "S3")!;
const suite = TestSuite.parse(JSON.parse(readFileSync("data/fixtures/s3-reference.json", "utf8")));

// Planted false claims: a free-cancellation case does not test "cannot cancel
// after the service starts", and a "cannot cancel" case does not test the fee.
const planted = [
  { case_id: "TC1", ac_id: "AC4" },
  { case_id: "TC6", ac_id: "AC2" },
];
for (const p of planted) suite.test_cases.find((c) => c.id === p.case_id)!.covers.push(p.ac_id);
const isPlanted = (c: { case_id: string; ac_id: string }) => planted.some((p) => p.case_id === c.case_id && p.ac_id === c.ac_id);

const claims = claimsOf(story, suite);
const client = makeClient();
let usage = ZERO_USAGE;
let correctRuns = 0;

for (let i = 1; i <= times; i++) {
  const res = await judgeSuite(client, story, suite, claims);
  usage = addUsage(usage, res.usage);
  if (res.status !== "ok" || !res.parsed) {
    console.log(`run ${i}: judge output not usable (${res.status})`);
    continue;
  }
  const score = scoreJudgment(story, claims, res.parsed);
  const wrong = res.parsed.verdicts.filter((v) => v.supported === isPlanted(v));
  if (wrong.length === 0) correctRuns++;
  console.log(
    `run ${i}: ${score.supported}/${score.claims} accepted · ` +
      (wrong.length ? `WRONG on ${wrong.map((v) => `${v.case_id}→${v.ac_id} (${v.reason})`).join("; ")}` : "all verdicts correct"),
  );
}

console.log(`\n${correctRuns}/${times} runs fully correct · ${claims.length} claims (${planted.length} planted false) · cost $${costUsd(JUDGE_MODEL, usage).toFixed(3)}`);
process.exitCode = correctRuns === times ? 0 : 1;
