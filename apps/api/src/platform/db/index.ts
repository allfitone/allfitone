/**
 * PostgreSQL connection boundary.
 *
 * Prepared statements are disabled and every authorization setting is transaction-local,
 * so a pooler in transaction mode can sit in front without changing the code. Production
 * connects to RDS directly; a pooler placed there must pass `statement_timeout` through.
 *
 * Two clients, not one (TECH-394). Business reads share a small pool, and when Hoy fills
 * it the health probe used to queue behind them: a busy API reported its database
 * unreachable, and the load balancer could restart the only copy for it. The probe has a
 * connection of its own, so it answers whether PostgreSQL does, not whether the pool is
 * free.
 */

import postgres from 'postgres'

type Client = ReturnType<typeof postgres>

const BUSINESS_CONNECTIONS = 5
const PROBE_CONNECTIONS = 1
/**
 * Above Space's 15 s, so a statement outlives its caller by a few seconds at most instead
 * of holding a connection until it finishes for nobody.
 */
const STATEMENT_TIMEOUT_MS = 20_000

let cached: Client | undefined
let probing: Client | undefined

function connect(max: number): Client {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) throw new Error('DATABASE_URL is not set')

  return postgres(connectionString, {
    prepare: false,
    max,
    idle_timeout: 20,
    connect_timeout: 10,
    connection: { statement_timeout: STATEMENT_TIMEOUT_MS },
  })
}

export function database(): Client {
  cached ??= connect(BUSINESS_CONNECTIONS)
  return cached
}

function probeDatabase(): Client {
  probing ??= connect(PROBE_CONNECTIONS)
  return probing
}

/**
 * Test seam. Undefined restores environment-backed construction. The probe uses the same
 * client unless a test gives it its own.
 */
export async function setDatabase(client: Client | undefined, probe = client): Promise<void> {
  const replaced = new Set(
    [cached, probing].filter((old): old is Client => !!old && old !== client && old !== probe),
  )
  await Promise.all([...replaced].map((old) => old.end({ timeout: 1 })))
  cached = client
  probing = probe
}

/**
 * Whether PostgreSQL answers right now.
 *
 * The API cannot serve a single route without it, so a health endpoint that skips this
 * reports the process, not the service. The timeout is the point: a database that hangs
 * is unreachable for the caller deciding whether to send traffic here, and waiting on the
 * connection timeout would turn the probe itself into the outage.
 */
export async function databaseReachable(timeoutMs = 2000): Promise<boolean> {
  let expire: ReturnType<typeof setTimeout> | undefined
  try {
    const answered = probeDatabase()`select 1 as reachable`
    const expired = new Promise<'expired'>((resolve) => {
      expire = setTimeout(() => resolve('expired'), timeoutMs)
    })
    return (await Promise.race([answered.then(() => 'answered' as const), expired])) === 'answered'
  } catch {
    // Unreachable covers every reason equally: no URL configured, refused, or broken.
    return false
  } finally {
    if (expire) clearTimeout(expire)
  }
}
