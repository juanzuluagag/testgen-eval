// The system under test: an LLM step that turns a user story into test cases.
// The eval calls this exact function, so what is measured is what would ship.

import { createHash } from "node:crypto";
import type Anthropic from "@anthropic-ai/sdk";
import { callStructured } from "./llm.ts";
import { TestSuite } from "./schema.ts";
import type { Story } from "./schema.ts";

export const GENERATOR_MODEL = "claude-opus-5-6";
export const GENERATOR_EFFORT = "medium";

const V1 = `You are a senior QA engineer. Write manual test cases for the user story you receive.

Requirements:
- Cover every acceptance criterion. In "covers", list the ids of the criteria (for example "AC2") that the case actually tests. Use only ids that exist in the story.
- Include negative cases (invalid input, forbidden actions, error messages).
- When a criterion defines a limit (a number, a time window, a size), include boundary-value cases at and just past the limit, with type "boundary".
- Every step has a concrete action and an observable expected result.
- Do not write two cases that test the same thing.
- Write only what the story states. Do not invent features, screens or rules.`;

// v2 adds one rule, aimed at the failure the baseline judge found: cases
// claiming criteria they don't really test (a happy path claiming a limit,
// an error path claiming the success behavior).
const V2 = `${V1}
- Only list a criterion in "covers" if at least one expected result in that case would fail when the product breaks that criterion. A value far from a limit does not test the limit, and a case where the action fails does not test what happens when it succeeds.`;

export const PROMPTS = { v1: V1, v2: V2 } as const;
export type PromptId = keyof typeof PROMPTS;

export const promptHash = (id: PromptId) => createHash("sha256").update(PROMPTS[id]).digest("hex").slice(0, 12);

export function renderStory(story: Story): string {
  const criteria = story.acceptance_criteria.map((ac) => `${ac.id}: ${ac.text}`).join("\n");
  // The boundary label is ground truth for the grader. It is never shown to the model.
  return `User story: ${story.title}\n${story.story}\n\nAcceptance criteria:\n${criteria}`;
}

export function generateSuite(client: Anthropic, story: Story, prompt: PromptId = "v1") {
  return callStructured(
    client,
    {
      model: GENERATOR_MODEL,
      max_tokens: 16000,
      system: PROMPTS[prompt],
      output_config: { effort: GENERATOR_EFFORT },
      messages: [{ role: "user", content: renderStory(story) }],
    },
    TestSuite,
  );
}
