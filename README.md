# testgen-eval

A small, complete eval for an LLM feature: **Claude writes manual test cases from a user story**. The eval measures whether those test cases are actually good, and whether a prompt change made them better.

It combines two kinds of grading:

- **Deterministic checks** for everything a rule can verify: structure, traceability, negative and boundary cases, duplicates.
- **An LLM judge** for the one thing a rule can't verify: does a test case that *claims* to cover an acceptance criterion really test it?

## Results

8 user stories × 3 reps per prompt version. Generator and judge: `claude-opus-5-6`, effort `medium`. The judge ran twice on every output.

| | Prompt v1 | Prompt v2 |
|---|---|---|
| All deterministic checks pass | 100% (24/24) | 100% (24/24) |
| **Coverage claims the judge accepted** | **93%** (306/330) · 95% CI 89–95% | **97%** (266/274) · 95% CI 94–99% |
| Every acceptance criterion has at least one accepted claim | 100% (24/24) | 100% (24/24) |
| Judge self-agreement (same output judged twice) | 98% | 99% |
| Cost of the run (generator + judge) | $3.55 | $3.26 |

Full reports: [`results/v1-2026-12-22/report.md`](results/v1-2026-12-22/report.md) · [`results/v2-2026-12-22/report.md`](results/v2-2026-12-22/report.md).

**What the eval found.** With v1, every output passed every rule, yet about 1 in 14 coverage claims was not real. The judge's reasons show two patterns:
- A happy-path case with a value far from a limit, claiming to test the limit (for example, a date 7 days ahead "covers" the 24-hour minimum).
- An error-path case claiming to test what happens on success (for example, a rejected action "covers" the notification sent after a successful one).

**What changed.** v2 adds one rule to the prompt that targets exactly those patterns ([`src/generator.ts`](src/generator.ts)). Rejected claims dropped from 24 to 8, while every criterion stayed covered and every rule still passed. So the gain did not come from dropping coverage. Of the 8 left, 3 are the old error-path pattern (story S1). 4 are a pattern v2 didn't target, which grew from 1 to 4: a test of non-overlapping jobs claiming to test the overlap rule (story S7). That points to the next prompt change.

How far to trust this comparison is covered in [Limitations](#limitations).

## How it works

```mermaid
flowchart LR
  S[data/stories.json<br/>8 user stories] --> G[Generator<br/>Claude, structured output]
  G --> D[Deterministic checks<br/>7 rules]
  G --> J[LLM judge<br/>one verdict per claim, x2]
  D --> R[results.jsonl]
  J --> R
  R --> M[report.md<br/>pass rates + 95% CI, cost, latency]
```

| Check | What it verifies |
|---|---|
| `well_formed` | At least one case; every case has an id, a title, a step and a covered criterion; ids are unique |
| `ac_coverage` | Every acceptance criterion is claimed by at least one case |
| `no_unknown_ac` | No case claims a criterion id that doesn't exist (invented traceability) |
| `steps_have_expected` | Every step has a real expected result: not empty, not a placeholder, not a copy of the action |
| `no_duplicates` | No two cases share a title, or the same preconditions and steps |
| `has_negative` | At least one negative case |
| `boundary_coverage` | Every criterion that defines a limit has a boundary case. The limit label is human ground truth and is never shown to the model |

**The judge** gets the story, the cases and the list of claims ("TC3 covers AC2"). It returns one verdict per claim. A claim is supported only if some expected result would fail when the product breaks that criterion. If the judge skips a claim or invents one, the judgment counts as an error, never as a pass.

## Why the scores can be trusted

An eval is only as good as its grader, so the grader is tested before any score is used.

- **Grader tests, offline (`pnpm test`, 18 tests).**
  - A hand-written reference suite must pass every check.
  - An empty suite must fail.
  - Each "wrong but plausible" variant must fail *exactly* the check it targets: a placeholder expected result, a relabeled negative case, an invented criterion id, and so on.
- **Judge calibration (`pnpm calibrate-judge`).** The reference suite gets two claims planted to be false. The judge got every verdict right in 3 out of 3 runs.
- **Failures were spot-checked, and the grader was fixed.** The first run failed `no_duplicates` on one story every time. Reading the outputs showed the grader was wrong, not the model: cases with the same steps but different preconditions (cancel at 24h vs. at 23h59m) are different tests. The fix and a regression test are in the code. Deterministic checks re-run on stored outputs, so the fix applied to old runs without new API calls.
- **Infrastructure noise is kept out of the scores.**
  - Truncation, refusals and schema failures are counted as their own outcomes.
  - API errors go to `errors.jsonl` and are never graded.
  - Transient errors are retried with jittered backoff, and every attempt is counted.
  - Each call asserts that the model that answered is the model requested.
  - Cost comes from the API's token counts, not estimates.

## Run it

```bash
pnpm install
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart

pnpm test                                    # grader tests, no API calls
pnpm calibrate-judge                         # ~$0.07
pnpm eval --prompt v1 --run-id my-run        # 8 stories x 3 reps, judge x2: ~$3.50
pnpm report --run-id my-run                  # writes results/my-run/report.md
```

Other runner options: `--stories S1,S3`, `--reps N`, `--judge` (judge once), `--concurrency N`. Re-running with the same `--run-id` resumes where it stopped.

Requires Node 23.6 or later: TypeScript runs directly, with no build step.

## Limitations

- **Small and synthetic.** 8 stories, written for this eval in a generic home-services booking domain. Each pass rate carries a confidence interval for this reason.
- **No held-out set.** v2 was written after reading v1's failures on the same 8 stories. The intervals barely overlap (89–95% vs. 94–99%), so the gain is likely real but not proven. A fair confirmation needs new stories that v2 never saw.
- **The deterministic checks are saturated.** Both prompts score 100%, so they act as a floor (they catch regressions) and no longer separate good from better. The judge is the metric that discriminates.
- **The model judges itself.** The generator and the judge are the same model, which can favor its own style. Calibration on planted errors and a judge self-agreement of 98–99% limit this risk, but a different judge model, or a human sample, would be a stronger check.

## Layout

```
data/stories.json                 the eval cases (with the human "boundary" labels)
data/fixtures/s3-reference.json   hand-written reference suite (oracle)
src/generator.ts                  the system under test, prompts v1 and v2
src/checks.ts                     deterministic grader
src/judge.ts                      LLM judge and its scoring
src/llm.ts                        structured-output call: retries, timeouts, outcome classes
src/run.ts                        runner (reps, concurrency, resume)
src/report.ts                     report with Wilson 95% intervals, cost and latency
src/calibrate-judge.ts            judge calibration on known answers
test/checks.test.ts               grader tests
results/                          committed runs (config, raw outputs, report)
```
