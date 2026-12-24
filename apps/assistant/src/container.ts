/**
 * Container entry point: `node dist/container.js`. Kept apart from `service.ts` so that
 * importing the service in a test opens no port and starts no clock.
 */

import { createBedrockGuard, createBedrockModel } from '@allfitone/ai-provider/bedrock'

import { connect, createInbox } from './inbox.js'
import { createRuns } from './runs.js'
import { startService } from './service.js'
import { createWriter, type Vendor } from './writer.js'

/** The consent names Anthropic in the United States: the region is not a setting. */
const REGION = 'us-east-1'

/** Without its guardrail no model is asked, and a rule writes. */
function vendorFrom(env: NodeJS.ProcessEnv): Vendor | null {
  const guardrail = env.ASSISTANT_GUARDRAIL_ID?.trim()
  const version = env.ASSISTANT_GUARDRAIL_VERSION?.trim()
  if (!guardrail || !version) return null
  // The draft changes under whoever uses it: what was tried is a version.
  if (!/^[1-9][0-9]*$/.test(version)) {
    throw new Error('ASSISTANT_GUARDRAIL_VERSION must be a published version, such as 1')
  }
  return {
    model: createBedrockModel({ region: REGION }),
    guard: createBedrockGuard({ region: REGION, guardrail, version }),
  }
}

const databaseUrl = process.env.ASSISTANT_DATABASE_URL
if (!databaseUrl) throw new Error('ASSISTANT_DATABASE_URL is required')

const sql = connect(databaseUrl)
const runs = createRuns(sql)
const vendor = vendorFrom(process.env)

const service = startService({
  inbox: createInbox(sql),
  writer: (stopping) => createWriter(runs, vendor, stopping),
  port: Number(process.env.ASSISTANT_PORT ?? 8091),
  log: (entry) => console.info(JSON.stringify({ service: 'assistant', ...entry })),
})

process.once('SIGTERM', () => {
  void service.stop()
})
