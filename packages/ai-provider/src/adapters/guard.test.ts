/** Bedrock's guardrail over what a model wrote (ADR-057, decision 9). */

import { afterEach, expect, test } from 'bun:test'

import { createBedrockGuard } from './bedrock.js'
import { failureOf } from './testing.js'

let server: ReturnType<typeof Bun.serve> | undefined
afterEach(async () => {
  await server?.stop(true)
  server = undefined
})

function guardrail(answer: () => Response) {
  const asked: { path: string; body: unknown }[] = []
  server = Bun.serve({
    port: 0,
    async fetch(incoming) {
      asked.push({ path: new URL(incoming.url).pathname, body: await incoming.json() })
      return answer()
    },
  })
  const guard = createBedrockGuard({
    region: 'us-east-1',
    endpoint: `http://127.0.0.1:${String(server.port)}`,
    credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
    guardrail: 'gr1',
    version: '2',
  })
  return { guard, asked }
}

test('T-AIP-GUARD-01 it reads every text as an output, with the version it was given', async () => {
  const { guard, asked } = guardrail(() =>
    Response.json({ action: 'NONE', outputs: [], assessments: [] }),
  )
  expect(await guard.review(['Bajamos la carga.', 'Descansa.'])).toBe('allowed')
  expect(asked).toEqual([
    {
      path: '/guardrail/gr1/version/2/apply',
      body: {
        source: 'OUTPUT',
        content: [{ text: { text: 'Bajamos la carga.' } }, { text: { text: 'Descansa.' } }],
      },
    },
  ])
})

test('T-AIP-GUARD-02 anything but «none» is blocked', async () => {
  const { guard } = guardrail(() =>
    Response.json({ action: 'GUARDRAIL_INTERVENED', outputs: [], assessments: [] }),
  )
  expect(await guard.review(['Es una tendinitis.'])).toBe('blocked')
})

test('T-AIP-GUARD-03 when it does not answer it fails closed, and says nothing of the text', async () => {
  const { guard } = guardrail(() =>
    Response.json(
      { message: 'no access' },
      { status: 403, headers: { 'x-amzn-errortype': 'AccessDeniedException' } },
    ),
  )
  const { error, printed } = await failureOf(guard.review(['Le duele el hombro.']))
  expect(error.failure).toBe('rejected')
  expect(printed).not.toContain('hombro')
})
