/** `turn` on Bedrock and in memory (ADR-057, decision 6). */

import { afterEach, describe, expect, test } from 'bun:test'
import { z } from 'zod'

import type { TurnRequest } from '../port.js'
import { createBedrockModel } from './bedrock.js'
import { createMemoryModel } from './memory.js'
import { failureOf, outcome } from './testing.js'

const DRAFT = z.object({ sets: z.number().int() })
const HISTORY = {
  name: 'read_exercise_history',
  description: 'Sessions of one movement.',
  input: z.object({ movement: z.string() }),
}

const request = (
  changes: Partial<TurnRequest<{ sets: number }>> = {},
): TurnRequest<{ sets: number }> => ({
  model: 'us.anthropic.claude-sonnet-4-6',
  system: ['Escribes propuestas.', 'La guía.'],
  tools: [HISTORY],
  turns: [{ role: 'user', parts: [{ kind: 'text', text: 'm1 se estancó' }] }],
  schema: DRAFT,
  cache: 'prefix',
  maxOutputTokens: 1_500,
  timeoutMs: 5_000,
  ...changes,
})

let server: ReturnType<typeof Bun.serve> | undefined
afterEach(async () => {
  await server?.stop(true)
  server = undefined
})

const USAGE = {
  inputTokens: 40,
  outputTokens: 9,
  totalTokens: 3_049,
  cacheReadInputTokens: 3_000,
  cacheWriteInputTokens: 0,
}
const SPENT = { inputTokens: 40, outputTokens: 9, cacheReadTokens: 3_000, cacheWriteTokens: 0 }

/** A Bedrock whose model makes these calls, and the bodies it received. */
function bedrock(calls: readonly [string, unknown][], stopReason = 'tool_use') {
  const bodies: Record<string, unknown>[] = []
  server = Bun.serve({
    port: 0,
    async fetch(incoming) {
      bodies.push((await incoming.json()) as Record<string, unknown>)
      const content = calls.map(([name, input], at) => ({
        toolUse: { toolUseId: `t${String(at)}`, name, input },
      }))
      return Response.json({
        output: { message: { role: 'assistant', content: [{ text: 'Miro.' }, ...content] } },
        stopReason,
        usage: USAGE,
      })
    },
  })
  const model = createBedrockModel({
    region: 'us-east-1',
    endpoint: `http://127.0.0.1:${String(server.port)}`,
    credentials: { accessKeyId: 'AKIAEXAMPLE', secretAccessKey: 'secret' },
  })
  return { model, bodies }
}

describe('a turn of a conversation (ADR-057)', () => {
  test('T-AIP-UNIT-14 offers the tools and the answer, and returns what the model wants to read', async () => {
    const { model, bodies } = bedrock([['read_exercise_history', { movement: 'm1' }]])
    expect(await model.turn(request())).toEqual({
      kind: 'calls',
      calls: [{ id: 't0', name: 'read_exercise_history', input: { movement: 'm1' } }],
      usage: SPENT,
    })
    expect(bodies[0]?.system).toEqual([
      { text: 'Escribes propuestas.' },
      { text: 'La guía.' },
      { cachePoint: { type: 'default' } },
    ])
    expect(bodies[0]?.inferenceConfig).toEqual({ maxTokens: 1_500 })
    expect(bodies[0]?.toolConfig).toMatchObject({
      tools: [{ toolSpec: { name: 'read_exercise_history' } }, { toolSpec: { name: 'answer' } }],
      toolChoice: { any: {} },
    })
  })

  test('T-AIP-UNIT-15 sends the conversation back, and reads the final answer', async () => {
    const { model, bodies } = bedrock([['answer', { sets: 3 }]])
    const turns = [
      ...request().turns,
      { role: 'model', calls: [{ id: 't0', name: HISTORY.name, input: { movement: 'm1' } }] },
      { role: 'tools', results: [{ id: 't0', value: 'not available', failed: true }] },
    ] as const
    const answer = await model.turn(request({ turns, cache: 'prefix+turns', mustAnswer: true }))
    expect(answer).toMatchObject({ kind: 'final', value: { sets: 3 }, usage: SPENT })
    expect(bodies[0]?.messages).toEqual([
      { role: 'user', content: [{ text: 'm1 se estancó' }] },
      {
        role: 'assistant',
        content: [{ toolUse: { toolUseId: 't0', name: HISTORY.name, input: { movement: 'm1' } } }],
      },
      {
        role: 'user',
        content: [
          {
            toolResult: {
              toolUseId: 't0',
              content: [{ text: '"not available"' }],
              status: 'error',
            },
          },
          { cachePoint: { type: 'default' } },
        ],
      },
    ])
    expect(bodies[0]?.toolConfig).toMatchObject({ toolChoice: { tool: { name: 'answer' } } })
  })

  test('T-AIP-UNIT-16 a call out of shape comes back to be corrected, without its values', async () => {
    const cases = [
      [
        [['answer', { sets: 'muchas' }]],
        {},
        'the answer did not match the schema (sets invalid_type)',
      ],
      [
        [[HISTORY.name, {}]],
        {},
        'read_exercise_history: the answer did not match the schema (movement invalid_type)',
      ],
      [[['delete_plan', {}]], {}, 'the model called a tool it was not offered'],
      [
        [[HISTORY.name, { movement: 'm1' }]],
        { mustAnswer: true },
        'the model had to answer and did not',
      ],
    ] as const
    for (const [calls, changes, reason] of cases) {
      const { model } = bedrock(calls.map(([name, input]) => [name, input]))
      expect(await model.turn(request(changes))).toMatchObject({
        kind: 'malformed',
        reason,
        calls: [{ id: 't0' }],
        usage: SPENT,
      })
      await server?.stop(true)
    }
  })

  test('T-AIP-UNIT-17 a turn cut short or without a call fails, and says what it spent', async () => {
    for (const [calls, stop] of [
      [[['answer', { sets: 3 }]], 'max_tokens'],
      [[], 'end_turn'],
      [[], 'tool_use'],
    ] as const) {
      const { model } = bedrock(
        calls.map(([name, input]) => [name, input]),
        stop,
      )
      const { error, printed } = await failureOf(model.turn(request()))
      expect(error.failure).toBe('invalid-answer')
      expect(error.usage).toEqual(SPENT)
      expect(printed).not.toContain('Miro.')
      await server?.stop(true)
    }
  })

  test('T-AIP-UNIT-18 a tool that takes the name of the answer is refused before anything is sent', async () => {
    const { model, bodies } = bedrock([])
    const tools = [{ ...HISTORY, name: 'answer' }]
    expect(await outcome(model.turn(request({ tools })))).toBe('rejected')
    expect(bodies).toHaveLength(0)
  })

  test('T-AIP-UNIT-19 without cache nothing is marked to be kept', async () => {
    const { model, bodies } = bedrock([['answer', { sets: 3 }]])
    await model.turn(request({ cache: 'off' }))
    expect(JSON.stringify(bodies[0])).not.toContain('cachePoint')
  })

  test('T-AIP-UNIT-20 the memory model serves its turns in order, read the same way', async () => {
    const model = createMemoryModel()
    model.willCall({ name: HISTORY.name, input: { movement: 'm1' } })
    model.willCall({ name: 'answer', input: { sets: 3 } })
    expect(await model.turn(request())).toMatchObject({ kind: 'calls', calls: [{ id: 'call_1' }] })
    expect(await model.turn(request())).toMatchObject({ kind: 'final', value: { sets: 3 } })
    expect(await outcome(model.turn(request()))).toBe('invalid-answer')
    model.failNext('unavailable')
    expect(await outcome(model.turn(request()))).toBe('unavailable')
    expect(model.turnsSeen).toHaveLength(4)
  })
})
