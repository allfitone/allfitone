/**
 * Application assembly. Starts nothing.
 *
 * Startup lives in `server.ts`. Keeping it out of here is what makes changing
 * host a matter of one file and the pipeline rather than the code.
 */

import { Hono } from 'hono'
import { mountSurfaces } from './surfaces.js'
import { workosWebhookRoutes } from './domains/identity/index.js'
import { mercadoPagoWebhookRoutes, storeWebhookRoutes } from './domains/payments/index.js'
import { databaseReachable } from './platform/db/index.js'
import { requestSizeLimit } from './platform/http/body-limit.js'
import { spaceWriteLimit } from './platform/http/write-limit.js'
import { requestTiming } from './platform/observability/index.js'

export function createApp(app: Hono = new Hono()): Hono {
  // First, so no route reads a body larger than it should (TECH-404).
  app.use('*', requestSizeLimit())

  // Readiness, not a greeting: the API cannot answer a single route without PostgreSQL,
  // so a probe that only proves the process is running sends traffic into an outage.
  app.get('/health', async (c) => {
    const reachable = await databaseReachable()
    c.header('Cache-Control', 'no-store')
    return c.json(
      reachable
        ? { status: 'ok', checks: { database: 'ok' } }
        : { status: 'degraded', checks: { database: 'unreachable' } },
      reachable ? 200 : 503,
    )
  })
  app.route('/webhooks', workosWebhookRoutes())
  app.route('/webhooks', storeWebhookRoutes())
  app.route('/webhooks', mercadoPagoWebhookRoutes())
  app.use('/studio/v1/*', requestTiming('studio'))
  app.use('/space/v1/*', requestTiming('space'))
  // Per account, before any Space route writes (TECH-405).
  app.use('/space/v1/*', spaceWriteLimit())
  app.use('/backoffice/v1/*', requestTiming('backoffice'))

  mountSurfaces(app)

  return app
}
