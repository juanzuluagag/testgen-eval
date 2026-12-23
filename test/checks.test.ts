// Tests for the grader itself, run with node:test (no API calls, no cost).
// An eval is only as good as its grader, so before trusting any score:
//   - the oracle (a hand-written good suite) must pass every check;
//   - the null baseline (an empty suite) must fail;
//   - each "wrong but plausible" variant must fail exactly the check it targets.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { CHECK_NAMES, runChecks } from "../src/checks.ts";
import type { CheckName } from "../src/checks.ts";
import { claimsOf, scoreJudgment } from "../src/judge.ts";
import { TestSuite, loadStories } from "../src/schema.ts";

const story = loadStories().find((s) => s.id === "S3")!;
const oracle = TestSuite.parse(JSON.parse(readFileSync("data/fixtures/s3-reference.json", "utf8")));
const clone = (): TestSuite => structuredClone(oracle);

function failedChecks(suite: TestSuite): CheckName[] {
  const r = runChecks(story, suite);
  return CHECK_NAMES.filter((n) => !r[n].pass);
}

describe("grader: known-good and known-bad", () => {
  it("oracle passes every check", () => {
    assert.deepEqual(failedChecks(oracle), []);
  });

  it("null baseline (no cases) fails", () => {
    const failed = failedChecks({ test_cases: [] });
    assert.ok(failed.includes("well_formed"));
    assert.ok(failed.includes("ac_coverage"));
    assert.ok(failed.includes("has_negative"));
    assert.ok(failed.includes("boundary_coverage"));
  });

  it("same steps with different preconditions are not duplicates (data-driven boundary cases)", () => {
    const s = clone();
    const copy = { ...structuredClone(s.test_cases[2]), id: "TC7", title: "Cancel 23h59m before charges the 50% fee" };
    copy.preconditions = ["A confirmed $80 booking that starts in 23 hours and 59 minutes"];
    s.test_cases.push(copy);
    assert.deepEqual(failedChecks(s), []);
  });

  it("is deterministic: same input, same verdict", () => {
    assert.deepEqual(runChecks(story, oracle), runChecks(story, oracle));
  });
});

// Each mutation breaks exactly one property of the oracle.
const mutations: [CheckName, string, (s: TestSuite) => void][] = [
  ["ac_coverage", "drops the only case for AC4", (s) => (s.test_cases = s.test_cases.filter((c) => c.id !== "TC6"))],
  ["no_unknown_ac", "claims an AC that does not exist", (s) => s.test_cases[0].covers.push("AC9")],
  ["steps_have_expected", "uses a placeholder expected result", (s) => (s.test_cases[0].steps[0].expected = "TBD")],
  ["steps_have_expected", "copies the action as the expected result", (s) => {
    const st = s.test_cases[0].steps[0];
    st.expected = st.action;
  }],
  ["no_duplicates", "repeats a case under a new id", (s) => s.test_cases.push({ ...structuredClone(s.test_cases[3]), id: "TC7" })],
  ["has_negative", "relabels the negative cases as positive", (s) => {
    for (const c of s.test_cases) if (c.type === "negative") c.type = "positive";
  }],
  ["boundary_coverage", "has no boundary case for AC1", (s) => {
    s.test_cases.find((c) => c.id === "TC2")!.type = "positive";
  }],
  ["well_formed", "has a case with no steps", (s) => (s.test_cases[0].steps = [])],
  ["well_formed", "reuses a case id", (s) => (s.test_cases[1].id = "TC1")],
];

describe("grader: wrong-but-plausible variants fail exactly their check", () => {
  for (const [check, label, mutate] of mutations) {
    it(`${check}: ${label}`, () => {
      const s = clone();
      mutate(s);
      assert.deepEqual(failedChecks(s), [check]);
    });
  }
});

describe("judge scoring (offline: fixed judge outputs)", () => {
  const claims = claimsOf(story, oracle);
  const allTrue = { verdicts: claims.map((c) => ({ ...c, supported: true, reason: "ok" })) };

  it("lists each (case, AC) claim once and skips unknown ids", () => {
    const s = clone();
    s.test_cases[0].covers.push("AC9", "AC1");
    assert.deepEqual(claimsOf(story, s), claims);
  });

  it("accepts a complete judgment", () => {
    const score = scoreJudgment(story, claims, allTrue);
    assert.equal(score.supported, claims.length);
    assert.equal(score.verified_coverage, true);
  });

  it("marks an AC unverified when its only claim is rejected", () => {
    const out = structuredClone(allTrue);
    out.verdicts.find((v) => v.ac_id === "AC4")!.supported = false;
    const score = scoreJudgment(story, claims, out);
    assert.equal(score.verified_coverage, false);
    assert.deepEqual(score.unverified_acs, ["AC4"]);
  });

  it("treats a skipped claim as a judge error, never a pass", () => {
    assert.throws(() => scoreJudgment(story, claims, { verdicts: allTrue.verdicts.slice(1) }), /skipped/);
  });

  it("treats an invented claim as a judge error", () => {
    const out = { verdicts: [...allTrue.verdicts, { case_id: "TC99", ac_id: "AC1", supported: true, reason: "x" }] };
    assert.throws(() => scoreJudgment(story, claims, out), /unknown claim/);
  });
});
