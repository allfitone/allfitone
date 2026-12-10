import { expect, test } from 'bun:test'
import { createHmac } from 'node:crypto'

import { verifyMercadoPagoSignature } from './signature.js'

const SECRET = 'webhook-secret'
const REQUEST_ID = '2066ca19-c6f1-498a-be75-1923005edd06'
const DATA_ID = 'preapproval123'
const TS = '1742505638'
const NOW = Number(TS) * 1000

function sign(parts: string, secret = SECRET) {
  return createHmac('sha256', secret).update(parts).digest('hex')
}

const valid = `ts=${TS},v1=${sign(`id:${DATA_ID};request-id:${REQUEST_ID};ts:${TS};`)}`

test('T-PAY-GW-UNIT-01 a notification signed with the secret verifies', () => {
  expect(
    verifyMercadoPagoSignature(
      { signature: valid, requestId: REQUEST_ID, dataId: DATA_ID },
      SECRET,
      NOW,
    ),
  ).toBe(true)
})

test('T-PAY-GW-UNIT-02 another secret, another resource or no header does not', () => {
  const notice = { signature: valid, requestId: REQUEST_ID, dataId: DATA_ID }
  expect(verifyMercadoPagoSignature(notice, 'other-secret', NOW)).toBe(false)
  expect(verifyMercadoPagoSignature({ ...notice, dataId: 'preapproval999' }, SECRET, NOW)).toBe(
    false,
  )
  expect(verifyMercadoPagoSignature({ ...notice, signature: undefined }, SECRET, NOW)).toBe(false)
  expect(verifyMercadoPagoSignature({ ...notice, signature: 'garbage' }, SECRET, NOW)).toBe(false)
  expect(verifyMercadoPagoSignature(notice, '', NOW)).toBe(false)
})

test('T-PAY-GW-UNIT-03 a missing part is left out of the manifest, as Mercado Pago does', () => {
  const signature = `ts=${TS},v1=${sign(`id:${DATA_ID};ts:${TS};`)}`
  expect(
    verifyMercadoPagoSignature({ signature, requestId: undefined, dataId: DATA_ID }, SECRET, NOW),
  ).toBe(true)
})

test('T-PAY-GW-UNIT-04 a signature older than five minutes is a replay', () => {
  const notice = { signature: valid, requestId: REQUEST_ID, dataId: DATA_ID }
  expect(verifyMercadoPagoSignature(notice, SECRET, NOW + 301_000)).toBe(false)
  expect(verifyMercadoPagoSignature(notice, SECRET, NOW + 299_000)).toBe(true)
})
