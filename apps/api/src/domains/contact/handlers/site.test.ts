/**
 * `T-CT-API-01` — the contact form against the contract (`OP-CT-001`).
 *
 * The assertions that carry weight: nothing is stored without the authorization, the limit
 * counts the address the load balancer saw and never one the caller wrote, and a browser
 * may post only from the site that carries the form.
 */

import { describe, expect, test } from 'bun:test'

import { createApp } from '../../../application.js'
import {
  createContactService,
  type ContactMessage,
  type ContactOutcome,
} from '../application/index.js'
import { siteContactRoutes, siteWebOrigin } from './site.js'

const ENVIRONMENT = { WAITLIST_FINGERPRINT_KEY: Buffer.alloc(32, 9).toString('base64') }
const MESSAGE = {
  name: ' Ana Ruiz ',
  email: 'ana.ruiz+gym@gmail.com',
  message: 'Hola:\r\nTengo un gimnasio en Barranquilla. ',
  language: 'es',
  consent: true,
}

function setup(outcome: ContactOutcome = 'accepted') {
  const stored: ContactMessage[] = []
  const connections: string[] = []
  const service = createContactService(
    {
      submit: async (message, connection) => {
        stored.push(message)
        connections.push(Buffer.from(connection).toString('hex'))
        return outcome
      },
    },
    ENVIRONMENT,
  )
  const routes = siteContactRoutes(service)
  const post = (body: unknown, forwardedFor?: string) =>
    routes.request('/contact-messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(forwardedFor ? { 'x-forwarded-for': forwardedFor } : {}),
      },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    })
  return { stored, connections, post }
}

describe('POST /site/v1/contact-messages', () => {
  test('accepts a message and keeps it as it was written', async () => {
    const { stored, post } = setup()
    const response = await post(MESSAGE)

    expect(response.status).toBe(202)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.text()).toBe('')
    expect(stored).toEqual([
      {
        name: 'Ana Ruiz',
        email: 'ana.ruiz+gym@gmail.com',
        body: 'Hola:\nTengo un gimnasio en Barranquilla.',
        language: 'es',
      },
    ])
  })

  test.each([
    ['no authorization', { ...MESSAGE, consent: undefined }],
    ['an authorization that is not `true`', { ...MESSAGE, consent: 'yes' }],
    ['no name', { ...MESSAGE, name: '  ' }],
    ['a name with a line break', { ...MESSAGE, name: 'Ana\nBcc: otra@example.com' }],
    ['a long name', { ...MESSAGE, name: 'a'.repeat(81) }],
    ['no email', { ...MESSAGE, email: undefined }],
    ['an email with no domain', { ...MESSAGE, email: 'ana@gmail' }],
    ['an email the mail service refuses', { ...MESSAGE, email: 'añá@gmail.com' }],
    ['two addresses', { ...MESSAGE, email: 'ana@gmail.com,otra@gmail.com' }],
    ['no message', { ...MESSAGE, message: ' \n ' }],
    ['a message past the limit', { ...MESSAGE, message: 'a'.repeat(4001) }],
    ['a message PostgreSQL cannot store', { ...MESSAGE, message: 'a\0b' }],
    ['another language', { ...MESSAGE, language: 'fr' }],
    ['something that is not JSON', 'name=Ana'],
    ['JSON that is not an object', 'null'],
  ])('refuses %s without storing anything', async (_case, body) => {
    const { stored, post } = setup()
    expect((await post(body)).status).toBe(400)
    expect(stored).toEqual([])
  })

  test('counts by the address the load balancer saw, not by one the caller wrote', async () => {
    const { connections, post } = setup()
    await post(MESSAGE, '198.51.100.1, 203.0.113.7')
    await post(MESSAGE, '198.51.100.2, 203.0.113.7')
    await post(MESSAGE, '198.51.100.1, 203.0.113.8')
    // Development has no load balancer, and still works.
    await post(MESSAGE)

    expect(connections[0]).toBe(connections[1])
    expect(new Set(connections).size).toBe(3)
    expect(connections[0]).toHaveLength(64)
  })

  test('answers 429 when a connection writes too much', async () => {
    const response = await setup('rate_limited').post(MESSAGE)
    expect(response.status).toBe(429)
    expect(response.headers.get('retry-after')).toBe('3600')
  })
})

describe('the origin of the form', () => {
  test('is www.allfit.one unless the environment says another', () => {
    expect(siteWebOrigin({})).toBe('https://www.allfit.one')
    expect(siteWebOrigin({ SITE_WEB_URL: 'http://localhost:3102/' })).toBe('http://localhost:3102')
  })

  test('is the only one a browser may post from', async () => {
    process.env.API_PUBLIC_URL = 'https://api.example.test'
    process.env.STUDIO_WEB_URL = 'https://studio.example.test'
    process.env.BACKOFFICE_WEB_URL = 'https://backoffice.example.test'
    const preflight = (origin: string) =>
      createApp().request('/site/v1/contact-messages', {
        method: 'OPTIONS',
        headers: {
          origin,
          'access-control-request-method': 'POST',
          'access-control-request-headers': 'content-type',
        },
      })

    const site = await preflight('https://www.allfit.one')
    expect(site.status).toBe(204)
    expect(site.headers.get('access-control-allow-origin')).toBe('https://www.allfit.one')
    expect(site.headers.get('access-control-allow-headers')?.toLowerCase()).toBe('content-type')
    // No session travels here, so no browser is told to send one.
    expect(site.headers.get('access-control-allow-credentials')).toBeNull()

    const other = await preflight('https://example.com')
    expect(other.headers.get('access-control-allow-origin')).not.toBe('https://example.com')
  })
})
