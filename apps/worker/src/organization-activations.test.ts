import { describe, expect, test } from 'bun:test'
import type postgres from 'postgres'

import { NotificationDeliveryError } from '@allfitone/notifications'
import type { Queue, QueueMessage } from '@allfitone/queue'

import {
  createActivationBatchProcessor,
  createActivationNoticeLookup,
  type ActivationNotice,
} from './organization-activations.js'

const ORGANIZATION = '01b50000-0000-7000-8000-000000000201'
const BASE = 'https://studio.example.test'
const EVENT: QueueMessage = {
  id: '01b50000-0000-7000-8000-0000000000e1',
  topic: 'organization.activated.v1',
  payload: { organization_id: ORGANIZATION, client_invited: true },
  attempt: 1,
}
const NOTICE: ActivationNotice = {
  contact: 'olivia@example.test',
  locale: 'es',
  organizationId: ORGANIZATION,
  organizationName: 'Olivia Entrena',
  clientInvited: true,
}

function deliver(
  overrides: Partial<Parameters<typeof createActivationBatchProcessor>[0]> = {},
  notice: ActivationNotice | null = NOTICE,
) {
  const claimed: string[] = []
  const acked: string[] = []
  const nacked: unknown[] = []
  const sent: Array<Record<string, unknown>> = []
  const queue = {
    claim: async (topic: string) => {
      claimed.push(topic)
      return [EVENT]
    },
    ack: async (id: string) => void acked.push(id),
    nack: async (...call: unknown[]) => void nacked.push(call),
  } as unknown as Queue
  const run = createActivationBatchProcessor({
    queue,
    email: { send: async (email: Record<string, unknown>) => void sent.push(email) } as never,
    notice: async () => notice,
    publicBaseUrl: BASE,
    brandAssetUrl: `${BASE}/email/lockup.png`,
    ...overrides,
  })
  return { run, claimed, acked, nacked, sent }
}

describe('telling the owner their organization is active (OP-ORG-026)', () => {
  test('T-WRK-ACTIVATED-01 writes to the address the database gives and leads to its home', async () => {
    const { run, claimed, acked, sent } = deliver()

    expect(await run()).toEqual({ claimed: 1, delivered: 1, deadOrDelayed: 0, skipped: 0 })
    expect(claimed).toEqual(['organization.activated.v1'])
    expect(sent[0]?.to).toBe('olivia@example.test')
    expect(sent[0]?.subject).toBe('Olivia Entrena ya puede recibir clientes')
    expect(String(sent[0]?.html)).toContain(`href="${BASE}/organizations/${ORGANIZATION}"`)
    expect(sent[0]?.idempotencyKey).toBe(`organization-activated/${EVENT.id}`)
    expect(acked).toEqual([EVENT.id])
  })

  test('T-WRK-ACTIVATED-02 answered nothing, there is nothing to send or to retry', async () => {
    const { run, acked, nacked, sent } = deliver({}, null)

    expect(await run()).toEqual({ claimed: 1, delivered: 0, deadOrDelayed: 0, skipped: 1 })
    expect([sent, nacked]).toEqual([[], []])
    expect(acked).toEqual([EVENT.id])
  })

  test('T-WRK-ACTIVATED-03 a refusal keeps its reason, and switched off it claims nothing', async () => {
    const refused = deliver({
      email: {
        send: async () => {
          throw new NotificationDeliveryError('provider_unavailable', true)
        },
      } as never,
    })
    expect(await refused.run()).toEqual({ claimed: 1, delivered: 0, deadOrDelayed: 1, skipped: 0 })
    expect(refused.nacked).toEqual([[EVENT.id, 'provider_unavailable', true]])
    expect(refused.acked).toEqual([])

    const off = deliver({ deliveryEnabled: false })
    expect(await off.run()).toEqual({ claimed: 0, delivered: 0, deadOrDelayed: 0, skipped: 0 })
    expect(off.claimed).toEqual([])
  })

  test('T-WRK-ACTIVATED-04 reads the answer field by field and refuses a shape it does not know', async () => {
    const answering = (notice: unknown) => {
      const client = Object.assign(async () => [{ notice }], {
        begin: (operation: (transaction: unknown) => Promise<unknown>) => operation(client),
      })
      return createActivationNoticeLookup(client as unknown as postgres.Sql)(EVENT.id)
    }
    const answer = {
      contact: 'olivia@example.test',
      locale: 'es',
      organization_id: ORGANIZATION,
      organization_name: 'Olivia Entrena',
      client_invited: true,
    }

    expect(await answering(answer)).toEqual(NOTICE)
    expect(await answering(null)).toBeNull()
    expect(answering({ ...answer, contact: '' })).rejects.toThrow('cannot read')
    expect(answering({ ...answer, organization_id: '../evil' })).rejects.toThrow('cannot read')
  })
})
