/**
 * What every adapter does the same, whoever answers behind it (ADR-045, invariants 2 and 3;
 * ADR-057, decision 6). A task is told apart from its vendor only by this: whatever a route
 * names, the exact model is asked, its answer has the shape, its tokens come back, and it
 * fails in one of three ways.
 *
 * An adapter joins by saying, in its vendor's words, each thing a vendor can do. What only one
 * of them does is in its own file.
 */

import { afterAll, describe, expect, test } from 'bun:test'
import { z } from 'zod'

import type { LanguageModel, ModelRequest } from '../port.js'
import { createBedrockModel } from './bedrock.js'
import { createGatewayModel } from './gateway.js'
import { createMemoryModel } from './memory.js'
import { failureOf, outcome } from './testing.js'

const DISH = z.object({ dish: z.string() })
const SPENT = { inputTokens: 120, outputTokens: 30 }
const SAID = 'bandeja paisa'
const ASKED = '¿Qué plato es?'
const PHOTO = new Uint8Array([255, 216, 255, 224, 7, 7, 7, 7, 7, 7, 7, 7])

/** What a vendor can do: answer this value, answer text that is no answer, refuse, or be busy. */
type Behaviour =
  { readonly says: unknown } | { readonly garbles: string } | 'refuses' | 'is busy' | 'is silent'

interface Rig {
  readonly model: LanguageModel
  /** Everything that reached the vendor, one text a request. */
  readonly asked: () => readonly string[]
}

// One vendor a rig, so the tests run at the same time: a client waits seconds before it retries.
const servers: ReturnType<typeof Bun.serve>[] = []
afterAll(async () => {
  await Promise.all(servers.map((server) => server.stop(true)))
})

/** A vendor over HTTP that behaves so, in the words `speak` gives it. */
function vendor(speak: (behaviour: Exclude<Behaviour, 'is silent'>) => Response) {
  return (behaviour: Behaviour) => {
    const asked: string[] = []
    const server = Bun.serve({
      port: 0,
      async fetch(incoming) {
        const body = await incoming.text()
        const headers = JSON.stringify(Object.fromEntries(incoming.headers))
        asked.push([decodeURIComponent(incoming.url), headers, body].join(' '))
        if (behaviour !== 'is silent') return speak(behaviour)
        await Bun.sleep(1_500)
        return speak({ says: { dish: SAID } })
      },
    })
    servers.push(server)
    return { url: `http://127.0.0.1:${String(server.port)}`, asked: () => asked }
  }
}

const gatewayVendor = vendor((behaviour) => {
  if (behaviour === 'refuses' || behaviour === 'is busy') {
    const [status, type] =
      behaviour === 'refuses' ? [403, 'forbidden'] : [429, 'rate_limit_exceeded']
    return Response.json({ error: { message: 'no', type } }, { status: Number(status) })
  }
  const text = 'says' in behaviour ? JSON.stringify(behaviour.says) : behaviour.garbles
  return Response.json({
    content: [{ type: 'text', text }],
    finishReason: { unified: 'stop', raw: 'stop' },
    usage: {
      inputTokens: { total: SPENT.inputTokens },
      outputTokens: { total: SPENT.outputTokens },
    },
    warnings: [],
  })
})

const bedrockVendor = (shape: 'output' | 'tool') =>
  vendor((behaviour) => {
    if (behaviour === 'refuses' || behaviour === 'is busy') {
      const [status, type] =
        behaviour === 'refuses' ? [403, 'AccessDeniedException'] : [429, 'ThrottlingException']
      const headers = { 'x-amzn-errortype': String(type) }
      return Response.json({ message: 'no' }, { status: Number(status), headers })
    }
    const input = 'says' in behaviour ? behaviour.says : behaviour.garbles
    const text = 'says' in behaviour ? JSON.stringify(behaviour.says) : behaviour.garbles
    const block =
      shape === 'tool' ? { toolUse: { toolUseId: 'one', name: 'answer', input } } : { text }
    return Response.json({
      output: { message: { role: 'assistant', content: [block] } },
      stopReason: shape === 'tool' ? 'tool_use' : 'end_turn',
      usage: { ...SPENT, totalTokens: SPENT.inputTokens + SPENT.outputTokens },
    })
  })

function bedrock(shape: 'output' | 'tool') {
  return (behaviour: Behaviour): Rig => {
    const { url, asked } = bedrockVendor(shape)(behaviour)
    const credentials = { accessKeyId: 'AKIAEXAMPLE', secretAccessKey: 'secret' }
    return {
      model: createBedrockModel({ region: 'us-east-1', endpoint: url, credentials, shape }),
      asked,
    }
  }
}

const ADAPTERS: Record<string, (behaviour: Behaviour) => Rig> = {
  'Vercel AI Gateway': (behaviour) => {
    const { url, asked } = gatewayVendor(behaviour)
    return {
      model: createGatewayModel({ apiKey: 'k', providers: ['vertex'], baseURL: url }),
      asked,
    }
  },
  'Amazon Bedrock': bedrock('output'),
  'Amazon Bedrock, asked through a tool': bedrock('tool'),
  'the memory of the tests': (behaviour) => {
    const model = createMemoryModel()
    if (behaviour === 'refuses') model.failNext('rejected')
    else if (typeof behaviour === 'string') model.failNext('unavailable')
    else model.willAnswer('says' in behaviour ? behaviour.says : behaviour.garbles, SPENT)
    return { model, asked: () => model.seen.map((request) => JSON.stringify(request)) }
  },
}

const request = (timeoutMs = 5_000): ModelRequest<{ dish: string }> => ({
  model: 'vendor.exact-model-4-6',
  parts: [
    { kind: 'image', media: 'image/jpeg', bytes: PHOTO },
    { kind: 'text', text: ASKED },
  ],
  schema: DISH,
  timeoutMs,
})

for (const [name, behaving] of Object.entries(ADAPTERS)) {
  describe(`every adapter: ${name}`, () => {
    test.concurrent(
      'T-AIP-CONF-01 asks the exact model once, and gives back its answer and its tokens',
      async () => {
        const { model, asked } = behaving({ says: { dish: SAID } })
        expect(await model.answer(request())).toEqual({ value: { dish: SAID }, usage: SPENT })
        expect(asked()).toHaveLength(1)
        expect(asked()[0]).toContain('vendor.exact-model-4-6')
        expect(asked()[0]).toContain(ASKED)
      },
    )

    test.concurrent(
      'T-AIP-CONF-02 an answer that is not in the shape is not an answer, and says what it spent',
      async () => {
        for (const behaviour of [{ says: { plate: SAID } }, { garbles: SAID }]) {
          const { error, printed } = await failureOf(behaving(behaviour).model.answer(request()))
          expect(error.failure).toBe('invalid-answer')
          expect(error.usage).toEqual({ ...SPENT, cacheReadTokens: 0, cacheWriteTokens: 0 })
          expect(printed).not.toContain(SAID)
        }
      },
    )

    test.concurrent(
      'T-AIP-CONF-03 a refusal is told from a vendor that cannot now, and neither carries what was sent',
      async () => {
        for (const [behaviour, failure] of [
          ['refuses', 'rejected'],
          ['is busy', 'unavailable'],
        ] as const) {
          const { error, printed } = await failureOf(behaving(behaviour).model.answer(request()))
          expect(error.failure).toBe(failure)
          expect(error.usage).toBeNull()
          expect(error.cause).toBeUndefined()
          expect(printed).not.toContain(ASKED)
          expect(printed).not.toContain(Buffer.from(PHOTO).toString('base64'))
        }
      },
    )

    test.concurrent('T-AIP-CONF-04 the deadline ends a request nobody answers', async () => {
      const started = performance.now()
      expect(await outcome(behaving('is silent').model.answer(request(150)))).toBe('unavailable')
      expect(performance.now() - started).toBeLessThan(1_200)
    })
  })
}
