/**
 * Model port: asking a model for an answer of a known shape (ADR-045).
 *
 * It speaks our language, not a vendor's. A task says what it sends — text and images,
 * in order — which model answers, the shape the answer must have and how long it may
 * take; it gets back an answer that already has that shape, and what the request
 * consumed. Any vendor that answers in a JSON schema fits behind it: Vercel AI Gateway
 * and Amazon Bedrock today, another tomorrow. That is the test AGENTS.md sets for a port.
 *
 * **Two operations.** `answer` is one question and one answer. `turn` is one step of a
 * conversation with tools (ADR-057, decision 6): the model asks to read something or gives
 * its final answer. The loop is the caller's, which runs the tools, keeps each step and
 * stops at its budget. They are two interfaces, so an adapter nobody converses through
 * does not pretend to.
 *
 * **What is missing is missing on purpose.** Streaming has no caller yet; it joins this
 * port with the first task that needs it (ADR-021).
 *
 * **One model per request, and no fallback.** A model that has not passed the task's
 * eval never answers in its place: when the model fails, the request fails (ADR-041).
 * So the model that answered is the model the task asked for, and that is the id the
 * task records (ADR-018); an answer does not repeat it.
 */

import type { ZodType } from 'zod'

/** What the person sends: text, and photos as JPEG bytes already stripped of metadata. */
export type Part =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'image'; readonly media: 'image/jpeg'; readonly bytes: Uint8Array }

export interface ModelRequest<T> {
  /** The exact model, as the adapter's vendor names it; never an alias the vendor moves. */
  readonly model: string
  readonly parts: readonly Part[]
  /** The shape the answer must have; an answer without it is not an answer. */
  readonly schema: ZodType<T>
  /** The whole request, retries included, ends by then. */
  readonly timeoutMs: number
  readonly signal?: AbortSignal | undefined
}

/** Tokens as the vendor counted them: what a task's eval compares between models. */
export interface Usage {
  readonly inputTokens: number
  readonly outputTokens: number
}

export interface ModelAnswer<T> {
  readonly value: T
  /** Null when the vendor did not say. */
  readonly usage: Usage | null
}

export interface LanguageModel {
  /** Fails closed with `ModelError`; the vendor's own errors never cross this line. */
  answer<T>(request: ModelRequest<T>): Promise<ModelAnswer<T>>
}

/** Something the model may ask to read; the caller runs it and sends back what it gave. */
export interface Tool {
  readonly name: string
  readonly description: string
  readonly input: ZodType
}

export interface ToolCall {
  readonly id: string
  readonly name: string
  readonly input: unknown
}

export interface ToolResult {
  /** The id of the call it answers. Every call of a turn needs its result. */
  readonly id: string
  /** Any JSON value. */
  readonly value: unknown
  /** The call could not be served, or an answer did not pass: the model may correct it. */
  readonly failed?: boolean | undefined
}

export type Turn =
  | { readonly role: 'user'; readonly parts: readonly Part[] }
  | { readonly role: 'model'; readonly calls: readonly ToolCall[] }
  | { readonly role: 'tools'; readonly results: readonly ToolResult[] }

export interface TurnRequest<T> {
  /** The exact model, as in `ModelRequest`. */
  readonly model: string
  /** The blocks of the prompt that are the same for everybody, in order. */
  readonly system: readonly string[]
  /** None may be called `answer`: that is how the model gives its final answer. */
  readonly tools: readonly Tool[]
  readonly turns: readonly Turn[]
  /** The shape of the final answer. */
  readonly schema: ZodType<T>
  /** The last turn the budget allows: the model may only answer. */
  readonly mustAnswer?: boolean | undefined
  /** What is worth keeping for the next request: nothing, the prompt, or the turns too. */
  readonly cache: 'off' | 'prefix' | 'prefix+turns'
  readonly maxOutputTokens: number
  readonly timeoutMs: number
  readonly signal?: AbortSignal | undefined
}

/** `inputTokens` leaves out what was read from the cache or written to it. */
export interface TurnUsage extends Usage {
  readonly cacheReadTokens: number
  readonly cacheWriteTokens: number
}

/**
 * Each kind carries the calls as the model made them, so the caller can add them to the
 * conversation and reply. `malformed` is a call out of shape, which one more turn may fix.
 */
export type TurnAnswer<T> = {
  readonly calls: readonly ToolCall[]
  readonly usage: TurnUsage | null
} & (
  | { readonly kind: 'calls' }
  | { readonly kind: 'final'; readonly value: T }
  | { readonly kind: 'malformed'; readonly reason: string }
)

export interface ConversingModel {
  /** One request. Fails closed with `ModelError`, as `answer` does. */
  turn<T>(request: TurnRequest<T>): Promise<TurnAnswer<T>>
}

export type GuardVerdict = 'allowed' | 'blocked'

/** A last reading of what a model wrote, by something that did not write it. */
export interface TextGuard {
  /** Fails closed with `ModelError`: a text nobody read is not an allowed one. */
  review(
    texts: readonly string[],
    options?: { readonly signal?: AbortSignal },
  ): Promise<GuardVerdict>
}

/**
 * - `unavailable`: the vendor did not answer in time, or could not now; later may work.
 * - `invalid-answer`: it answered, but not in the shape asked for.
 * - `rejected`: it refused the request as sent: no access, no such model, or a schema it
 *   does not take. Sending the same again will fail the same way.
 */
export type ModelFailure = 'unavailable' | 'invalid-answer' | 'rejected'

/**
 * It carries no cause: a vendor's error holds the request it failed, and that must not
 * reach a log. `reason` is what an adapter may say instead (see `reason.ts`).
 */
export class ModelError extends Error {
  readonly failure: ModelFailure
  /** What a request that failed had already spent, when the vendor said. */
  readonly usage: TurnUsage | null

  constructor(failure: ModelFailure, reason?: string, usage: TurnUsage | null = null) {
    super(reason ? `model failed: ${failure}: ${reason}` : `model failed: ${failure}`)
    this.name = 'ModelError'
    this.failure = failure
    this.usage = usage
  }
}
