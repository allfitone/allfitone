/**
 * The contact form of www.allfit.one on /site/v1 (`OP-CT-001`).
 *
 * The one surface a browser calls with no account and no secret: www is static files, so
 * there is no server of its own to stand in front, as space-web does for the waitlist.
 * Anybody can post here, and all it does is put a message in the team's inbox, so what
 * protects it is the limit per connection.
 *
 * **The connection is the last entry of `X-Forwarded-For`**, which the load balancer writes
 * with the address it saw. Whatever stands to its left is what the caller chose to send and
 * is never read. Without the header there is no load balancer, as in development, and every
 * message counts as one connection.
 */

import { Hono } from 'hono'

import { problem } from '../../../platform/http/index.js'
import type { ContactMessage, ContactService } from '../application/index.js'
import { contactService } from '../dependencies.js'

const MAX_NAME_LENGTH = 80
const MAX_EMAIL_LENGTH = 254
const MAX_BODY_LENGTH = 4000

/**
 * The address the answer goes to, in the plain characters an email header takes: the mail
 * service refuses any other for good, and the message would never reach the team.
 */
const EMAIL =
  /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,}$/

/** The site that carries the form, the only origin a browser may post from. */
export function siteWebOrigin(environment: NodeJS.ProcessEnv = process.env): string {
  return new URL(environment.SITE_WEB_URL || 'https://www.allfit.one').origin
}

export function siteContactRoutes(injectedService?: ContactService): Hono {
  const contact = () => injectedService ?? contactService()
  const routes = new Hono()

  routes.post('/contact-messages', async (c) => {
    c.header('Cache-Control', 'no-store')
    const message = readMessage(await c.req.json().catch(() => undefined))
    if (!message) return problem(c, 'invalid-request')

    const address = c.req.header('x-forwarded-for')?.split(',').at(-1) ?? '127.0.0.1'
    const outcome = await contact().submit(message, address)
    if (outcome === 'invalid_visitor') return problem(c, 'invalid-request')
    if (outcome === 'rate_limited') {
      c.header('Retry-After', '3600')
      return problem(c, 'rate-limited')
    }
    return c.body(null, 202)
  })

  return routes
}

function readMessage(value: unknown): ContactMessage | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const fields = value as Record<string, unknown>
  // No authorization, no data: anything but an explicit `true` stops here.
  if (fields.consent !== true) return undefined
  const { language } = fields
  if (language !== 'es' && language !== 'en') return undefined

  const name = readText(fields.name, MAX_NAME_LENGTH)
  const email = readText(fields.email, MAX_EMAIL_LENGTH)
  const body = readText(fields.message, MAX_BODY_LENGTH)
  if (!name || !email || !body) return undefined
  // Only the message has lines.
  if (/\p{Cc}/u.test(name) || !EMAIL.test(email)) return undefined
  return { name, email, body, language }
}

/** Trimmed, with one kind of line break. Undefined when empty, too long or not text. */
function readText(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== 'string') return undefined
  const text = value.replace(/\r\n?/g, '\n').trim()
  // PostgreSQL counts characters, and stores no NUL.
  const length = [...text].length
  return length > 0 && length <= maxLength && !text.includes('\0') ? text : undefined
}
