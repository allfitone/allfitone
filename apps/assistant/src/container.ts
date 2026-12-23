/**
 * Container entry point: `node dist/container.js`. Kept apart from `service.ts` so that
 * importing the service in a test opens no port and starts no clock.
 */

import { createInbox } from './inbox.js'
import { startService } from './service.js'

const databaseUrl = process.env.ASSISTANT_DATABASE_URL
if (!databaseUrl) throw new Error('ASSISTANT_DATABASE_URL is required')

const service = startService({
  inbox: createInbox(databaseUrl),
  port: Number(process.env.ASSISTANT_PORT ?? 8091),
  log: (entry) => console.info(JSON.stringify({ service: 'assistant', ...entry })),
})

process.once('SIGTERM', () => {
  void service.stop()
})
