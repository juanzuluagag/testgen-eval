# Eval report — run v1-2026-12-22

Generator `claude-opus-5-6` (effort medium, prompt v1 · 4f7c4dd4ea6a) · judge `claude-opus-5-6` x2 · 8 stories x 3 reps · git uncommitted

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
| Claims the judge accepted ("case X covers ACy") | 93% (306/330) · 95% CI 89%–95% |
| Outputs where every AC has at least one accepted claim | 100% (24/24) · 95% CI 86%–100% |
| Judge errors (excluded) | 0 |
| Judge self-agreement (same output judged twice) | 98% over 24 outputs |

<details><summary>Rejected claims</summary>

- S1 rep 2: TC9 → AC4: The case never confirms the booking, so its expected results would still pass if the product failed to show the confirmation screen or send the email after confirming.
- S1 rep 3: TC9 → AC4: The case never confirms a booking, so its expected results would still pass if the confirmation screen, booking number or email were missing after confirming.
- S1 rep 1: TC-01 → AC2: A date 7 days ahead is far from the 24-hour limit, so every expected result would still pass if the product did not enforce the minimum notice at all.
- S1 rep 1: TC-09 → AC4: The customer never confirms the booking, so the case does not exercise the post-confirmation behavior and would still pass if the confirmation screen, booking number or email never worked.
- S2 rep 1: TC1 → AC3: The new date is 5 days away, far from the 24-hour limit, so every expected result would still pass if the minimum notice were not enforced.
- S2 rep 1: TC2 → AC3: The new date is 48 hours away and is simply accepted, so the case would still pass if the product did not enforce the 24-hour minimum on new dates.
- S2 rep 1: TC10 → AC3: It tests only past-date rejection, a nearby validation that would still pass if the product blocked past dates but allowed new dates with less than 24 hours' notice.
- S2 rep 1: TC12 → AC4: It only checks that no notification is sent after a rejected reschedule, so it would still pass if the product never notified providers of new dates.
- S2 rep 2: TC01 → AC3: Choosing a date 5 days away is far beyond the 24-hour minimum, so every expected result would still pass if the notice rule were missing.
- S2 rep 2: TC11 → AC3: Rejecting yesterday's date tests generic past-date validation, so the case would still pass if the product blocked past dates but ignored the 24-hour minimum notice.
- S2 rep 2: TC12 → AC4: The case only checks that no notification is sent after a rejected reschedule, so it would still pass if the provider were never notified of actual new dates.
- S2 rep 3: TC1 → AC3: A new date 7 days away is far beyond the 24-hour minimum, so every expected result would still pass if the notice rule were missing or not enforced.
- S2 rep 3: TC11 → AC4: The case only checks that no notification is sent after a rejected reschedule, so it would still pass if the provider were never notified of successful reschedules.
- S3 rep 1: TC7 → AC4: It only cancels before the service has started and expects success, so it would still pass if the product allowed cancellation after the start.
- S3 rep 2: TC6 → AC4: The case only cancels before the service has started, so it would still pass if the product wrongly allowed cancellation after the start.
- S3 rep 3: TC7 → AC4: It only cancels before the service starts and never attempts cancellation afterwards, so it would still pass if started services could be cancelled.
- S4 rep 3: TC01 → AC2: The case only enters a short comment, so it would still pass if the comment were mandatory or had no 500-character limit.
- S4 rep 3: TC01 → AC3: The case only rates an already completed job, so it would still pass if the product also allowed rating jobs that are not completed.
- S4 rep 3: TC14 → AC4: The case rates two different jobs once each and never tries to re-rate or edit either one, so it would still pass if a job could be rated repeatedly or its rating edited.
- S7 rep 1: TC11 → AC3: No acceptance succeeds and only the absence of a notification is checked, so the case would still pass if customers were never notified of acceptances.
- S7 rep 1: TC15 → AC4: The case only checks that the offer stays open after a rejected attempt and never checks that it is withdrawn from Provider A after B accepts, so it would pass even if withdrawal never happened.
- S7 rep 2: TC-07 → AC2: It only accepts a back-to-back, non-overlapping job and expects success, so it would still pass if the product allowed overlapping jobs; it detects over-blocking, not a violation of AC2.
- S7 rep 2: TC-11 → AC3: No acceptance succeeds and it only checks that no notification is sent, so it would still pass if the product never notified customers after an acceptance.
- S7 rep 3: TC11 → AC3: No acceptance succeeds and the case only expects no notification, so it would still pass if customers were never notified or the provider's name were missing.

</details>

## Per story

| Story | Graded | All checks | Failed checks (count) | Cases per output (median) |
|---|---|---|---|---|
| S1 | 3/3 | 3/3 | — | 9 |
| S2 | 3/3 | 3/3 | — | 12 |
| S3 | 3/3 | 3/3 | — | 10 |
| S4 | 3/3 | 3/3 | — | 14 |
| S5 | 3/3 | 3/3 | — | 15 |
| S6 | 3/3 | 3/3 | — | 6 |
| S7 | 3/3 | 3/3 | — | 14 |
| S8 | 3/3 | 3/3 | — | 13 |

## Cost and latency

| | Input tokens | Output tokens | Cost (USD) |
|---|---|---|---|
| Generator | 24243 | 69493 | $1.49 |
| Judge | 205662 | 62246 | $2.07 |
| **Total** | | | **$3.55** |

Generator latency (successful request only): p50 19.8 s · p90 26.4 s. Requests needing a retry: 0.
