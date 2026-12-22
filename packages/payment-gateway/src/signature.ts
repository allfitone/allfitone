/**
 * Mercado Pago signs each webhook with the application's secret (ADR-048, choice 7).
 *
 * Verified against the official Node SDK (`src/utils/webhook/index.ts`, December 2026):
 * `x-signature` is `ts=<seconds>,v1=<hex>`, and `v1` is HMAC-SHA256 over
 * `id:<data.id>;request-id:<x-request-id>;ts:<ts>;`, leaving out any part that did not
 * arrive. `data.id` is hashed as received, without changing its case.
 *
 * A valid signature only says Mercado Pago sent the hint. The worker still reads the
 * resource back with the gym's token before changing anything.
 */

import { createHmac, timingSafeEqual } from 'node:crypto'

export interface SignedNotice {
  readonly signature: string | undefined
  readonly requestId: string | undefined
  readonly dataId: string | undefined
}

const TOLERANCE_SECONDS = 300

function parse(header: string): { ts?: string; v1?: string } {
  const found: { ts?: string; v1?: string } = {}
  for (const part of header.split(',')) {
    const eq = part.indexOf('=')
    if (eq === -1) continue
    const key = part.slice(0, eq).trim().toLowerCase()
    const value = part.slice(eq + 1).trim()
    if (key === 'ts') found.ts = value
    if (key === 'v1') found.v1 = value
  }
  return found
}

export function verifyMercadoPagoSignature(
  notice: SignedNotice,
  secret: string,
  nowMs: number = Date.now(),
): boolean {
  const header = notice.signature?.trim()
  if (!secret || !header) return false
  const { ts, v1 } = parse(header)
  if (!ts || !/^\d+$/.test(ts) || !v1 || !/^[0-9a-f]{64}$/i.test(v1)) return false

  const parts: string[] = []
  const dataId = notice.dataId?.trim()
  const requestId = notice.requestId?.trim()
  if (dataId) parts.push(`id:${dataId}`)
  if (requestId) parts.push(`request-id:${requestId}`)
  parts.push(`ts:${ts}`)
  const expected = createHmac('sha256', secret)
    .update(parts.join(';') + ';')
    .digest('hex')

  if (!timingSafeEqual(Buffer.from(expected), Buffer.from(v1.toLowerCase()))) return false
  // Seconds, per the SDK; a hint replayed after five minutes is refused.
  return Math.abs(nowMs - Number(ts) * 1000) <= TOLERANCE_SECONDS * 1000
}
