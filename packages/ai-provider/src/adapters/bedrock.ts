/**
 * Models on Amazon Bedrock, through the Converse API of the AWS SDK (ADR-045).
 *
 * - **Credentials are the SDK's default chain** unless given: in ECS that is the task
 *   role, so no key lives in a secret. The model id is the exact one Bedrock lists; a
 *   `us.` inference profile keeps the request inside one country (ADR-042).
 * - **The schema goes to Bedrock's structured output** as JSON Schema, and the answer is
 *   held to it again here: an answer that stopped for any reason but the end of its turn
 *   (cut at the token limit, filtered) is not an answer, whatever it parses to.
 * - **Bedrock takes fewer schemas than zod writes** (user guide, «Structured output»):
 *   no numeric or string bounds, at most 16 properties that may be null or one of several
 *   types, and at most 12 optional properties, nested objects included. One optional
 *   property too many is answered only after up to 90 seconds, so that one is counted
 *   here and `rejected` before anything is sent, as is a schema JSON Schema cannot say.
 * - **A schema Bedrock has not seen is compiled first**, which can take 90 seconds, and
 *   then kept for 24 hours. A task's deadline has to allow for that first request.
 * - **Not every model has structured output.** Amazon Nova refuses it, so `shape: 'tool'`
 *   asks for the same schema as the input of one tool the model must call. Nothing holds
 *   the model to it there but the check made here, and the limits above do not apply.
 * - **A model that reasons before it answers spends the output ceiling on that.** Kimi K3
 *   reasons unless told otherwise; `modelFields` carries a model's own request fields,
 *   such as `reasoning_effort`, which Converse passes on without checking them.
 * - **A turn offers its tools and one more, `answer`**, and the model must call one, so
 *   the final answer arrives as a call and never as loose text. What it writes beside its
 *   calls is dropped. Cache points go after the prompt and after the last turn; a model
 *   whose minimum is not reached caches nothing and says so in its usage.
 * - **Errors** are sorted by what Bedrock says: no access, an invalid request or no such
 *   model is `rejected`; throttling, a busy or failing model and a deadline are
 *   `unavailable`.
 * - **HTTP/1.1, not the client's default HTTP/2.** HTTP/2 serves Bedrock's bidirectional
 *   streams, which nothing here uses, and Bun's `node:http2` fails on the SDK's handler;
 *   tests and the eval run under Bun.
 * - **The deadline is an abort signal per request**, retries included, because the
 *   handler's own timeouts do not fire under Bun (see the object store's S3 adapter).
 *
 * Bedrock keeps no prompt or answer unless model invocation logging is switched on for
 * the account; it stays off (ADR-045).
 *
 * It has its own entry, `@allfitone/ai-provider/bedrock`: a deployable that does not ask
 * Bedrock does not load its client.
 */

import {
  AccessDeniedException,
  ApplyGuardrailCommand,
  BedrockRuntimeClient,
  BedrockRuntimeServiceException,
  ConverseCommand,
  ResourceNotFoundException,
  ValidationException,
  type ContentBlock,
  type ConverseCommandInput,
  type ConverseCommandOutput,
  type Message,
  type SystemContentBlock,
  type Tool as BedrockTool,
  type ToolInputSchema,
} from '@aws-sdk/client-bedrock-runtime'
import { NodeHttpHandler } from '@smithy/node-http-handler'
import { z } from 'zod'

import {
  ModelError,
  type ConversingModel,
  type LanguageModel,
  type Part,
  type TextGuard,
  type Turn,
  type TurnRequest,
  type TurnUsage,
} from '../port.js'
import { shapeReason, vendorReason } from '../reason.js'
import { ANSWER, checkTools, readCalls } from '../turn.js'

export interface BedrockSettings {
  readonly region: string
  /** Set only to point a test at a fake Bedrock. */
  readonly endpoint?: string | undefined
  /** Set only for a test; absent, the default chain applies (the task role in ECS). */
  readonly credentials?:
    { readonly accessKeyId: string; readonly secretAccessKey: string } | undefined
  /** Converse needs a ceiling; an answer that reaches it is cut, and so not an answer. */
  readonly maxOutputTokens?: number | undefined
  /** How the schema is asked: Bedrock's structured output (the default), or one tool. */
  readonly shape?: 'output' | 'tool' | undefined
  /** A model's own request fields, such as `reasoning_effort`; Converse passes them on. */
  readonly modelFields?: Readonly<Record<string, string>> | undefined
}

/**
 * The inference profile of a routed model, or null when Bedrock in the United States is not
 * where it answers. A route names a model with its way in, `bedrock/us.<vendor>.<model>`: such a
 * profile keeps a request inside the country (ADR-042), and no other is asked.
 */
export function bedrockProfile(routed: string): string | null {
  return /^bedrock\/us\.[a-z0-9-]+\.[a-z0-9.-]+$/.test(routed)
    ? routed.slice('bedrock/'.length)
    : null
}

/** The region a task asks from: the one its setting names, inside the United States. */
export function bedrockRegion(env: Record<string, string | undefined>, setting: string): string {
  const region = env[setting]?.trim() || 'us-east-1'
  if (!/^us-[a-z]+-[0-9]$/.test(region)) {
    throw new Error(`${setting} must be a us- region: models are asked in the United States`)
  }
  return region
}

const CONNECT_TIMEOUT_MS = 3_000
const ATTEMPTS = 2
const MAX_OUTPUT_TOKENS = 8_192
const MAX_OPTIONAL = 12

type Connection = Pick<BedrockSettings, 'region' | 'endpoint' | 'credentials'>

const clientFor = ({ region, endpoint, credentials }: Connection): BedrockRuntimeClient =>
  new BedrockRuntimeClient({
    region,
    ...(endpoint ? { endpoint } : {}),
    ...(credentials ? { credentials } : {}),
    maxAttempts: ATTEMPTS,
    requestHandler: new NodeHttpHandler({ connectionTimeout: CONNECT_TIMEOUT_MS }),
  })

const GUARD_TIMEOUT_MS = 5_000

/** A Bedrock guardrail over what a model wrote. `version` is a number, never the draft. */
export function createBedrockGuard(
  settings: Connection & { readonly guardrail: string; readonly version: string },
): TextGuard {
  const client = clientFor(settings)
  return {
    async review(texts, options) {
      const deadline = AbortSignal.timeout(GUARD_TIMEOUT_MS)
      try {
        const { action } = await client.send(
          new ApplyGuardrailCommand({
            guardrailIdentifier: settings.guardrail,
            guardrailVersion: settings.version,
            source: 'OUTPUT',
            content: texts.map((text) => ({ text: { text } })),
          }),
          { abortSignal: options?.signal ? AbortSignal.any([options.signal, deadline]) : deadline },
        )
        return action === 'NONE' ? 'allowed' : 'blocked'
      } catch (cause) {
        throw failed(cause)
      }
    },
  }
}

export function createBedrockModel(settings: BedrockSettings): LanguageModel & ConversingModel {
  const client = clientFor(settings)
  const asTool = settings.shape === 'tool'
  return {
    async answer(request) {
      const schema = jsonSchema(request.schema, !asTool)
      const deadline = AbortSignal.timeout(request.timeoutMs)
      let response: ConverseCommandOutput
      try {
        response = await client.send(
          new ConverseCommand({
            modelId: request.model,
            messages: [{ role: 'user', content: request.parts.map(content) }],
            inferenceConfig: { maxTokens: settings.maxOutputTokens ?? MAX_OUTPUT_TOKENS },
            ...(asTool ? throughTool(schema) : throughOutput(schema)),
            ...(settings.modelFields ? { additionalModelRequestFields: settings.modelFields } : {}),
          }),
          { abortSignal: request.signal ? AbortSignal.any([request.signal, deadline]) : deadline },
        )
      } catch (cause) {
        throw failed(cause)
      }
      // From here on it was paid for: whatever is wrong with the answer says what it spent.
      const spent = turnUsage(response)
      const invalid = (reason: string) => new ModelError('invalid-answer', reason, spent)
      if (response.stopReason !== (asTool ? 'tool_use' : 'end_turn')) {
        throw invalid(`stopped: ${String(response.stopReason)}`)
      }
      const blocks = response.output?.message?.content ?? []
      const raw = asTool
        ? blocks.find((block) => block.toolUse)?.toolUse?.input
        : parsed(blocks.map((block) => block.text ?? '').join(''))
      if (raw === NOT_JSON) throw invalid('the answer was not JSON')
      const checked = request.schema.safeParse(raw)
      if (!checked.success) throw invalid(shapeReason(checked.error))
      return {
        value: checked.data,
        usage: spent && { inputTokens: spent.inputTokens, outputTokens: spent.outputTokens },
      }
    },
    async turn(request) {
      checkTools(request)
      const input = turnInput(request, settings.modelFields)
      const deadline = AbortSignal.timeout(request.timeoutMs)
      let response: ConverseCommandOutput
      try {
        response = await client.send(new ConverseCommand(input), {
          abortSignal: request.signal ? AbortSignal.any([request.signal, deadline]) : deadline,
        })
      } catch (cause) {
        throw failed(cause)
      }
      const usage = turnUsage(response)
      if (response.stopReason !== 'tool_use') {
        throw new ModelError('invalid-answer', `stopped: ${String(response.stopReason)}`, usage)
      }
      const calls = (response.output?.message?.content ?? []).flatMap(({ toolUse }) =>
        toolUse?.toolUseId && toolUse.name
          ? [{ id: toolUse.toolUseId, name: toolUse.name, input: toolUse.input as unknown }]
          : [],
      )
      return readCalls(request, calls, usage)
    },
  }
}

const CACHE_POINT = { cachePoint: { type: 'default' } } as const

function turnInput(
  request: TurnRequest<unknown>,
  modelFields: BedrockSettings['modelFields'],
): ConverseCommandInput {
  const system: SystemContentBlock[] = request.system.map((text) => ({ text }))
  if (request.cache !== 'off') system.push(CACHE_POINT)
  const messages = request.turns.map(message)
  if (request.cache === 'prefix+turns') messages.at(-1)?.content?.push(CACHE_POINT)
  return {
    modelId: request.model,
    system,
    messages,
    inferenceConfig: { maxTokens: request.maxOutputTokens },
    toolConfig: {
      tools: [
        ...request.tools.map((one) => tool(one.name, one.description, one.input)),
        tool(ANSWER, 'Gives the final answer and ends the conversation.', request.schema),
      ],
      toolChoice: request.mustAnswer ? { tool: { name: ANSWER } } : { any: {} },
    },
    ...(modelFields ? { additionalModelRequestFields: modelFields } : {}),
  }
}

function tool(name: string, description: string, input: z.ZodType): BedrockTool {
  const json = JSON.parse(jsonSchema(input, false)) as ToolInputSchema.JsonMember['json']
  return { toolSpec: { name, description, inputSchema: { json } } }
}

type Input = ContentBlock.ToolUseMember['toolUse']['input']

function message(turn: Turn): Message {
  if (turn.role === 'user') return { role: 'user', content: turn.parts.map(content) }
  if (turn.role === 'model') {
    return {
      role: 'assistant',
      content: turn.calls.map((call) => ({
        toolUse: { toolUseId: call.id, name: call.name, input: call.input as Input },
      })),
    }
  }
  return {
    role: 'user',
    content: turn.results.map((result) => ({
      toolResult: {
        toolUseId: result.id,
        content: [{ text: JSON.stringify(result.value) }],
        status: result.failed ? 'error' : 'success',
      },
    })),
  }
}

function turnUsage({ usage }: ConverseCommandOutput): TurnUsage | null {
  if (usage?.inputTokens === undefined || usage.outputTokens === undefined) return null
  return {
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    cacheReadTokens: usage.cacheReadInputTokens ?? 0,
    cacheWriteTokens: usage.cacheWriteInputTokens ?? 0,
  }
}

function throughOutput(schema: string): Pick<ConverseCommandInput, 'outputConfig'> {
  return {
    outputConfig: {
      textFormat: { type: 'json_schema', structure: { jsonSchema: { name: ANSWER, schema } } },
    },
  }
}

function throughTool(schema: string): Pick<ConverseCommandInput, 'toolConfig'> {
  return {
    toolConfig: {
      tools: [
        {
          toolSpec: {
            name: ANSWER,
            description: 'Gives the answer in the shape asked for.',
            inputSchema: { json: JSON.parse(schema) as ToolInputSchema.JsonMember['json'] },
          },
        },
      ],
      toolChoice: { tool: { name: ANSWER } },
    },
  }
}

const NOT_JSON = Symbol('not JSON')

function parsed(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return NOT_JSON
  }
}

function content(part: Part): ContentBlock {
  return part.kind === 'text'
    ? { text: part.text }
    : { image: { format: 'jpeg', source: { bytes: part.bytes } } }
}

/** The schema as Bedrock reads it: JSON Schema 2020-12, without the `$schema` marker. */
function jsonSchema(schema: z.ZodType, structuredOutput: boolean): string {
  let written: Record<string, unknown>
  try {
    written = z.toJSONSchema(schema)
  } catch (cause) {
    throw new ModelError(
      'rejected',
      `the schema cannot be written as JSON Schema: ${vendorReason(cause)}`,
    )
  }
  const { $schema: _marker, ...rest } = written
  const optional = structuredOutput ? optionalIn(rest) : 0
  if (optional > MAX_OPTIONAL) {
    throw new ModelError(
      'rejected',
      `Bedrock takes at most ${String(MAX_OPTIONAL)} optional properties in a schema, and this one has ${String(optional)}`,
    )
  }
  return JSON.stringify(rest)
}

const SCHEMA_MAPS = ['properties', '$defs', 'definitions']
const SCHEMA_LISTS = ['anyOf', 'allOf', 'oneOf', 'prefixItems']
const SCHEMAS = ['items', 'additionalProperties']

/** Every property not listed in its object's `required`, through the whole schema. */
function optionalIn(node: unknown): number {
  if (typeof node !== 'object' || node === null) return 0
  const schema = node as Record<string, unknown>
  const inside: unknown[] = SCHEMAS.map((key) => schema[key])
  for (const key of SCHEMA_LISTS) {
    if (Array.isArray(schema[key])) inside.push(...(schema[key] as unknown[]))
  }
  let optional = 0
  for (const key of SCHEMA_MAPS) {
    const map = schema[key]
    if (typeof map !== 'object' || map === null) continue
    inside.push(...Object.values(map))
    if (key !== 'properties') continue
    const required = Array.isArray(schema.required) ? (schema.required as unknown[]) : []
    optional += Object.keys(map).filter((name) => !required.includes(name)).length
  }
  return inside.reduce<number>((sum, one) => sum + optionalIn(one), optional)
}

function failed(cause: unknown): ModelError {
  const refused =
    cause instanceof AccessDeniedException ||
    cause instanceof ValidationException ||
    cause instanceof ResourceNotFoundException
  const status =
    cause instanceof BedrockRuntimeServiceException ? cause.$metadata.httpStatusCode : undefined
  return new ModelError(refused ? 'rejected' : 'unavailable', vendorReason(cause, status))
}
