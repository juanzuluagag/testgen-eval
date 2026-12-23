// Deterministic grader. Each check is atomic and independent, so a failure
// says exactly what is wrong. No LLM is involved: same input, same verdict.

import type { Story, TestSuite } from "./schema.ts";

export type CheckResult = { pass: boolean; detail: string };

export const CHECK_NAMES = [
  "well_formed",
  "ac_coverage",
  "no_unknown_ac",
  "steps_have_expected",
  "no_duplicates",
  "has_negative",
  "boundary_coverage",
] as const;

export type CheckName = (typeof CHECK_NAMES)[number];

export const CHECK_DESCRIPTIONS: Record<CheckName, string> = {
  well_formed: "At least one case; every case has an id, a title, a step and a covered AC; ids are unique",
  ac_coverage: "Every acceptance criterion is claimed by at least one case",
  no_unknown_ac: "No case claims an AC id that does not exist in the story (invented traceability)",
  steps_have_expected: "Every step has a real expected result (not empty, a placeholder or a copy of the action)",
  no_duplicates: "No two cases share a title, or the same preconditions and steps",
  has_negative: "At least one negative case",
  boundary_coverage: "Every AC labeled as a limit has at least one boundary case that covers it",
};

const PLACEHOLDERS = new Set(["", "n/a", "na", "tbd", "todo", "-", "none", "...", "same as above", "as expected"]);

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function runChecks(story: Story, suite: TestSuite): Record<CheckName, CheckResult> {
  const cases = suite.test_cases;
  const acIds = new Set(story.acceptance_criteria.map((ac) => ac.id));
  const ok = (detail = "ok"): CheckResult => ({ pass: true, detail });
  const fail = (detail: string): CheckResult => ({ pass: false, detail });

  // well_formed
  const malformed: string[] = [];
  const seenIds = new Set<string>();
  for (const [i, tc] of cases.entries()) {
    const label = tc.id.trim() || `#${i + 1}`;
    if (!tc.id.trim()) malformed.push(`${label}: no id`);
    else if (seenIds.has(tc.id.trim())) malformed.push(`${label}: duplicate id`);
    seenIds.add(tc.id.trim());
    if (!tc.title.trim()) malformed.push(`${label}: no title`);
    if (tc.steps.length === 0) malformed.push(`${label}: no steps`);
    if (tc.covers.length === 0) malformed.push(`${label}: covers no AC`);
  }
  const well_formed =
    cases.length === 0 ? fail("no test cases") : malformed.length ? fail(malformed.join("; ")) : ok(`${cases.length} cases`);

  // ac_coverage
  const claimed = new Set(cases.flatMap((tc) => tc.covers.map((c) => c.trim())));
  const uncovered = [...acIds].filter((id) => !claimed.has(id));
  const ac_coverage = uncovered.length ? fail(`not covered: ${uncovered.join(", ")}`) : ok();

  // no_unknown_ac
  const unknown = cases.flatMap((tc) =>
    tc.covers.map((c) => c.trim()).filter((c) => !acIds.has(c)).map((c) => `${tc.id} claims ${c || "(empty)"}`),
  );
  const no_unknown_ac = unknown.length ? fail(unknown.join("; ")) : ok();

  // steps_have_expected
  const weakSteps = cases.flatMap((tc) =>
    tc.steps
      .map((st, i) => ({ st, i }))
      .filter(({ st }) => PLACEHOLDERS.has(norm(st.expected)) || norm(st.expected) === norm(st.action))
      .map(({ i }) => `${tc.id} step ${i + 1}`),
  );
  const steps_have_expected = weakSteps.length ? fail(`weak expected result: ${weakSteps.join(", ")}`) : ok();

  // no_duplicates
  const dups: string[] = [];
  const byTitle = new Map<string, string>();
  // Same steps with different preconditions are different tests (for example,
  // the same action at 24h and at 23h59m), so preconditions are part of the key.
  const bySteps = new Map<string, string>();
  for (const tc of cases) {
    const t = norm(tc.title);
    const s = JSON.stringify([tc.preconditions.map(norm), tc.steps.map((st) => [norm(st.action), norm(st.expected)])]);
    if (t && byTitle.has(t)) dups.push(`${tc.id} repeats the title of ${byTitle.get(t)}`);
    if (tc.steps.length && bySteps.has(s)) dups.push(`${tc.id} repeats the preconditions and steps of ${bySteps.get(s)}`);
    byTitle.set(t, tc.id);
    bySteps.set(s, tc.id);
  }
  const no_duplicates = dups.length ? fail(dups.join("; ")) : ok();

  // has_negative
  const negatives = cases.filter((tc) => tc.type === "negative").length;
  const has_negative = negatives ? ok(`${negatives} negative`) : fail("no negative case");

  // boundary_coverage (ground truth: the human "boundary" label, never shown to the model)
  const limitAcs = story.acceptance_criteria.filter((ac) => ac.boundary).map((ac) => ac.id);
  const boundaryClaims = new Set(cases.filter((tc) => tc.type === "boundary").flatMap((tc) => tc.covers.map((c) => c.trim())));
  const missingBoundary = limitAcs.filter((id) => !boundaryClaims.has(id));
  const boundary_coverage =
    limitAcs.length === 0
      ? ok("no limit ACs in this story")
      : missingBoundary.length
        ? fail(`no boundary case for: ${missingBoundary.join(", ")}`)
        : ok();

  return { well_formed, ac_coverage, no_unknown_ac, steps_have_expected, no_duplicates, has_negative, boundary_coverage };
}
