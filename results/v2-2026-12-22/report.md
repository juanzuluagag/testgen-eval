# Eval report — run v2-2026-12-22

Generator `claude-opus-5-6` (effort medium, prompt v2 · c319d18bc584) · judge `claude-opus-5-6` x2 · 8 stories x 3 reps · git uncommitted

## Outcomes

| Outcome | Count |
|---|---|
| Graded (valid output) | 24 |
| Truncated (hit max_tokens) | 0 |
| Refusal | 0 |
| Output did not match schema | 0 |
| Infrastructure error (not graded) | 0 |
| Not run yet | 0 |

## Deterministic checks

Pass rate over graded outputs, with a 95% Wilson interval.

| Check | What it verifies | Pass rate |
|---|---|---|
| `well_formed` | At least one case; every case has an id, a title, a step and a covered AC; ids are unique | 100% (24/24) · 95% CI 86%–100% |
| `ac_coverage` | Every acceptance criterion is claimed by at least one case | 100% (24/24) · 95% CI 86%–100% |
| `no_unknown_ac` | No case claims an AC id that does not exist in the story (invented traceability) | 100% (24/24) · 95% CI 86%–100% |
| `steps_have_expected` | Every step has a real expected result (not empty, a placeholder or a copy of the action) | 100% (24/24) · 95% CI 86%–100% |
| `no_duplicates` | No two cases share a title, or the same preconditions and steps | 100% (24/24) · 95% CI 86%–100% |
| `has_negative` | At least one negative case | 100% (24/24) · 95% CI 86%–100% |
| `boundary_coverage` | Every AC labeled as a limit has at least one boundary case that covers it | 100% (24/24) · 95% CI 86%–100% |
| **all checks** | Every check above passes for the same output | **100% (24/24) · 95% CI 86%–100%** |

## LLM judge: are the coverage claims real?

| Metric | Value |
|---|---|
| Claims the judge accepted ("case X covers ACy") | 97% (266/274) · 95% CI 94%–99% |
| Outputs where every AC has at least one accepted claim | 100% (24/24) · 95% CI 86%–100% |
| Judge errors (excluded) | 0 |
| Judge self-agreement (same output judged twice) | 99% over 24 outputs |

<details><summary>Rejected claims</summary>

- S1 rep 2: TC8 → AC4: It never confirms the booking, so its expected results would still pass if the product showed no confirmation screen or sent no email after confirming.
- S1 rep 3: TC8 → AC4: The case never confirms a booking, so its expected results would still pass if the product showed no confirmation screen or sent no email after confirmation.
- S1 rep 1: TC7 → AC4: The case never confirms a booking, so it does not exercise the post-confirmation behavior in AC4 and would still pass if the confirmation screen, booking number or email were missing after confirming.
- S4 rep 1: TC1 → AC3: All jobs are already completed as a precondition and no uncompleted job is tried, so the case would still pass if the product allowed rating before completion.
- S7 rep 2: TC9 → AC2: The jobs only touch and never overlap, so every expected result would still pass if the product allowed overlapping acceptances; it detects only over-blocking.
- S7 rep 2: TC10 → AC2: Provider A has no accepted job when accepting J2 and never tries to accept an overlapping second job, so a product that allowed overlaps would still pass.
- S7 rep 3: TC8 → AC2: The case only accepts adjacent, non-overlapping jobs and expects success, so it would still pass if the product let providers accept overlapping jobs; it detects over-blocking, not a violation of AC2.
- S7 rep 3: TC11 → AC2: The provider has no accepted job and the only expected result is a successful acceptance, so the case would still pass if the product had no overlap check at all.

</details>

## Per story

| Story | Graded | All checks | Failed checks (count) | Cases per output (median) |
|---|---|---|---|---|
| S1 | 3/3 | 3/3 | — | 8 |
| S2 | 3/3 | 3/3 | — | 9 |
| S3 | 3/3 | 3/3 | — | 9 |
| S4 | 3/3 | 3/3 | — | 14 |
| S5 | 3/3 | 3/3 | — | 12 |
| S6 | 3/3 | 3/3 | — | 7 |
| S7 | 3/3 | 3/3 | — | 13 |
| S8 | 3/3 | 3/3 | — | 12 |

## Cost and latency

| | Input tokens | Output tokens | Cost (USD) |
|---|---|---|---|
| Generator | 25995 | 72488 | $1.55 |
| Judge | 188992 | 47692 | $1.71 |
| **Total** | | | **$3.26** |

Generator latency (successful request only): p50 22.3 s · p90 28.0 s. Requests needing a retry: 0.
