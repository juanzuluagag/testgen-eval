import { readFileSync } from "node:fs";
import { z } from "zod";

// ---------- Input: user stories (the eval cases) ----------

export const AcceptanceCriterion = z.object({
  id: z.string().regex(/^AC\d+$/),
  text: z.string().min(1),
  // Human label: the criterion defines a limit (a number, a time window, a size),
  // so a good test suite must include at least one boundary-value case for it.
  boundary: z.boolean(),
});

export const Story = z.object({
  id: z.string().regex(/^S\d+$/),
  title: z.string().min(1),
  story: z.string().min(1),
  acceptance_criteria: z.array(AcceptanceCriterion).min(1),
});

export type Story = z.infer<typeof Story>;

export function loadStories(path = "data/stories.json"): Story[] {
  const stories = z.array(Story).parse(JSON.parse(readFileSync(path, "utf8")));
  const ids = new Set(stories.map((s) => s.id));
  if (ids.size !== stories.length) throw new Error("Duplicate story ids in " + path);
  return stories;
}

// ---------- Output: what the generator must return ----------
// Kept to plain types on purpose: this schema is sent to the API as the
// structured-output format. Stricter rules (non-empty text, at least one step,
// valid AC ids...) are checked by the grader, so a violation is measured
// instead of being hidden by the schema.

export const TestStep = z.object({
  action: z.string(),
  expected: z.string(),
});

export const TestCase = z.object({
  id: z.string(),
  title: z.string(),
  type: z.enum(["positive", "negative", "boundary"]),
  covers: z.array(z.string()),
  preconditions: z.array(z.string()),
  steps: z.array(TestStep),
});

export const TestSuite = z.object({
  test_cases: z.array(TestCase),
});

export type TestCase = z.infer<typeof TestCase>;
export type TestSuite = z.infer<typeof TestSuite>;
