// One structured-output call with the bookkeeping an eval needs:
// - retries only transient errors, with jittered backoff, and counts attempts;
// - a hard wall-clock ceiling per attempt;
// - asserts the model that served the request is the model requested;
// - separates model outcomes (ok, truncated, refusal, schema_failed) from
//   infrastructure failures, which are thrown as InfraError and never graded.

import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { MessageCreateParamsNonStreaming } from "@anthropic-ai/sdk/resources/messages";
import type { z } from "zod";

export type Status = "ok" | "truncated" | "refusal" | "schema_failed";

export type Usage = {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens: number;
  cache_creation_input_tokens: number;
};

export type CallResult<T> = {
  status: Status;
  stop_reason: string | null;
  parsed: T | null;
  raw_text: string;
  model_served: string;
  usage: Usage;
  attempts: number;
  latency_ms: number; // final successful request only
  schema_error?: string;
};

export class InfraError extends Error {
  readonly errorClass: string;
  readonly attempts: number;
  constructor(errorClass: string, message: string, attempts: number) {
    super(message);
    this.errorClass = errorClass;
    this.attempts = attempts;
  }
}

// The SDK's own retries are turned off so the harness can count attempts.
export function makeClient(): Anthropic {
  return new Anthropic({ maxRetries: 0 });
}

const MAX_ATTEMPTS = 4;
const ATTEMPT_TIMEOUT_MS = 5 * 60_000;

function isTransient(err: unknown): boolean {
  return (
    err instanceof Anthropic.RateLimitError ||
    err instanceof Anthropic.InternalServerError ||
    err instanceof Anthropic.APIConnectionError || // includes timeouts
    (err instanceof Anthropic.APIError && (err.status === 529 || err.status === 408))
  );
}

function classify(err: unknown): string {
  if (err instanceof Anthropic.APIConnectionTimeoutError) return "timeout";
  if (err instanceof Anthropic.RateLimitError) return "rate_limit";
  if (err instanceof Anthropic.AuthenticationError) return "auth";
  if (err instanceof Anthropic.BadRequestError) return "bad_request";
  if (err instanceof Anthropic.APIConnectionError) return "connection";
  if (err instanceof Anthropic.APIError) return `api_${err.status ?? "unknown"}`;
  return "harness";
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function callStructured<S extends z.ZodType>(
  client: Anthropic,
  params: Omit<MessageCreateParamsNonStreaming, "output_config"> & { output_config: { effort: "low" | "medium" | "high" | "xhigh" | "max" } },
  schema: S,
): Promise<CallResult<z.infer<S>>> {
  const fmt = zodOutputFormat(schema);
  const body: MessageCreateParamsNonStreaming = {
    ...params,
    output_config: { ...params.output_config, format: { type: fmt.type, schema: fmt.schema } },
  };

  for (let attempt = 1; ; attempt++) {
    const started = performance.now();
    try {
      const res = await client.messages.create(body, { timeout: ATTEMPT_TIMEOUT_MS });
      const latency_ms = Math.round(performance.now() - started);

      if (res.model !== params.model) {
        throw new InfraError("model_mismatch", `requested ${params.model}, served ${res.model}`, attempt);
      }
      const raw_text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
      const usage: Usage = {
        input_tokens: res.usage.input_tokens,
        output_tokens: res.usage.output_tokens,
        cache_read_input_tokens: res.usage.cache_read_input_tokens ?? 0,
        cache_creation_input_tokens: res.usage.cache_creation_input_tokens ?? 0,
      };
      const base = { stop_reason: res.stop_reason, raw_text, model_served: res.model, usage, attempts: attempt, latency_ms };

      if (res.stop_reason === "refusal") return { ...base, status: "refusal", parsed: null };
      if (res.stop_reason === "max_tokens") return { ...base, status: "truncated", parsed: null };
      if (res.stop_reason === "schema_enforcement_failed") {
        // Partial output is never graded.
        return { ...base, status: "schema_failed", parsed: null, schema_error: "schema_enforcement_failed" };
      }

      let json: unknown;
      try {
        json = JSON.parse(raw_text);
      } catch (e) {
        return { ...base, status: "schema_failed", parsed: null, schema_error: `invalid JSON: ${(e as Error).message}` };
      }
      const check = schema.safeParse(json);
      if (!check.success) {
        return { ...base, status: "schema_failed", parsed: null, schema_error: check.error.message.slice(0, 500) };
      }
      return { ...base, status: "ok", parsed: check.data };
    } catch (err) {
      if (err instanceof InfraError) throw err;
      if (attempt < MAX_ATTEMPTS && isTransient(err)) {
        const backoff = Math.min(30_000, 2 ** attempt * 1000) * (0.5 + Math.random());
        await sleep(backoff);
        continue;
      }
      throw new InfraError(classify(err), err instanceof Error ? err.message : String(err), attempt);
    }
  }
}
