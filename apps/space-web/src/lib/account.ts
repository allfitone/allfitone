/**
 * What the account pages need in the browser: the calls to this app's own server
 * (`/api/space/*`, see `space-relay.ts`), the answers checked before a page trusts
 * them, and how money and dates read in each language.
 *
 * The browser never holds a token, so every call is same-origin and carries only the
 * session cookie. A failure arrives as a status and one word (`SpaceProblem`); a page
 * decides what to say from those two and nothing else.
 *
 * There is no call to change plan: the API has no such operation (OP-PAY-011..015).
 */

import { LOCALES, type Locale } from './locale'
import type { SpaceProblem } from './space-relay'

export const SIGN_IN_PATH = '/sign-in'
export const SUBSCRIPTIONS_PATH = '/subscriptions'

export function plansPath(organizationId: string): string {
  return `/gyms/${organizationId}/plans`
}

export function returnPath(subscriptionId: string): string {
  return `/subscriptions/${subscriptionId}/return`
}

/** A pending subscription expires unpaid 24 hours after it was created (OP-PAY-012). */
export const PENDING_WINDOW_MS = 24 * 3_600_000

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type SubscriptionStatus = 'pending' | 'active' | 'suspended' | 'expired' | 'ended'
export type BillingPeriod = 'month' | 'year'

const STATUSES: readonly SubscriptionStatus[] = [
  'pending',
  'active',
  'suspended',
  'expired',
  'ended',
]
const PERIODS: readonly BillingPeriod[] = ['month', 'year']
const PROBLEMS: readonly SpaceProblem[] = [
  'invalid-request',
  'invalid-credentials',
  'signed-out',
  'forbidden',
  'not-found',
  'conflict',
  'rate-limited',
  'unavailable',
]

export interface Subscription {
  subscriptionId: string
  organizationId: string
  organizationName: string
  planName: string
  amountMinor: number
  currencyCode: string
  billingPeriod: BillingPeriod
  status: SubscriptionStatus
  /** Null until the gateway reports a charge. */
  currentPeriodEnd: string | null
  startedAt: string
  /** When the gym suspended the subscription, if it did. */
  suspendedAt: string | null
  /** Set while the gym has paused access for non-payment. */
  blockedSince: string | null
}

export interface Payment {
  paymentId: string
  subscriptionId: string
  amountMinor: number
  currencyCode: string
  succeeded: boolean
  occurredAt: string
}

export interface PlanOffer {
  planVersionId: string
  planName: string
  amountMinor: number
  currencyCode: string
  billingPeriod: BillingPeriod
}

export interface Checkout {
  subscriptionId: string
  status: SubscriptionStatus
  checkoutUrl: string | null
}

export interface Identity {
  givenName: string
  familyName: string
}

export interface Gym {
  organizationId: string
  organizationName: string
}

export class SpaceRequestError extends Error {
  readonly status: number
  readonly problem: SpaceProblem

  constructor(status: number, problem: SpaceProblem) {
    super(problem)
    this.name = 'SpaceRequestError'
    this.status = status
    this.problem = problem
  }
}

/** Status 0 means the server could not be reached at all. */
export function problemOf(error: unknown): { status: number; problem: SpaceProblem } {
  return error instanceof SpaceRequestError
    ? { status: error.status, problem: error.problem }
    : { status: 0, problem: 'unavailable' }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function text(record: Record<string, unknown>, key: string): string | null {
  const value = record[key]
  return typeof value === 'string' && value.length > 0 ? value : null
}

/** `undefined` when the field is neither a string nor an explicit null. */
function optionalText(record: Record<string, unknown>, key: string): string | null | undefined {
  const value = record[key]
  if (value === null) return null
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

function amount(record: Record<string, unknown>, key: string): number | null {
  const value = record[key]
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null
}

function oneOf<T extends string>(options: readonly T[], value: unknown): T | null {
  return options.find((option) => option === value) ?? null
}

function listOf<T>(value: unknown, parse: (item: unknown) => T | null): T[] | null {
  if (!isObject(value) || !Array.isArray(value.data)) return null
  const items: T[] = []
  for (const item of value.data) {
    const parsed = parse(item)
    if (parsed === null) return null
    items.push(parsed)
  }
  return items
}

export function parseSubscription(value: unknown): Subscription | null {
  if (!isObject(value)) return null
  const subscriptionId = text(value, 'subscription_id')
  const organizationId = text(value, 'organization_id')
  const organizationName = text(value, 'organization_name')
  const planName = text(value, 'plan_name')
  const amountMinor = amount(value, 'amount_minor')
  const currencyCode = text(value, 'currency_code')
  const billingPeriod = oneOf(PERIODS, value.billing_period)
  const status = oneOf(STATUSES, value.status)
  const startedAt = text(value, 'started_at')
  const currentPeriodEnd = optionalText(value, 'current_period_end')
  const suspendedAt = optionalText(value, 'suspended_at')
  const blockedSince = optionalText(value, 'blocked_since')
  if (
    subscriptionId === null ||
    organizationId === null ||
    organizationName === null ||
    planName === null ||
    amountMinor === null ||
    currencyCode === null ||
    billingPeriod === null ||
    status === null ||
    startedAt === null ||
    currentPeriodEnd === undefined ||
    suspendedAt === undefined ||
    blockedSince === undefined
  ) {
    return null
  }
  return {
    subscriptionId,
    organizationId,
    organizationName,
    planName,
    amountMinor,
    currencyCode,
    billingPeriod,
    status,
    currentPeriodEnd,
    startedAt,
    suspendedAt,
    blockedSince,
  }
}

export function parsePayment(value: unknown): Payment | null {
  if (!isObject(value)) return null
  const paymentId = text(value, 'payment_id')
  const subscriptionId = text(value, 'subscription_id')
  const amountMinor = amount(value, 'amount_minor')
  const currencyCode = text(value, 'currency_code')
  const result = oneOf(['succeeded', 'failed'], value.result)
  const occurredAt = text(value, 'occurred_at')
  if (
    paymentId === null ||
    subscriptionId === null ||
    amountMinor === null ||
    currencyCode === null ||
    result === null ||
    occurredAt === null
  ) {
    return null
  }
  return {
    paymentId,
    subscriptionId,
    amountMinor,
    currencyCode,
    succeeded: result === 'succeeded',
    occurredAt,
  }
}

export function parsePlan(value: unknown): PlanOffer | null {
  if (!isObject(value)) return null
  const planVersionId = text(value, 'plan_version_id')
  const planName = text(value, 'plan_name')
  const amountMinor = amount(value, 'amount_minor')
  const currencyCode = text(value, 'currency_code')
  const billingPeriod = oneOf(PERIODS, value.billing_period)
  if (
    planVersionId === null ||
    planName === null ||
    amountMinor === null ||
    currencyCode === null ||
    billingPeriod === null
  ) {
    return null
  }
  return { planVersionId, planName, amountMinor, currencyCode, billingPeriod }
}

export function parseSubscriptions(value: unknown): Subscription[] | null {
  return listOf(value, parseSubscription)
}

export function parsePayments(value: unknown): Payment[] | null {
  return listOf(value, parsePayment)
}

export function parsePlans(value: unknown): PlanOffer[] | null {
  return listOf(value, parsePlan)
}

/** A payment page that is not https is never followed, whatever the server said. */
export function parseCheckout(value: unknown): Checkout | null {
  if (!isObject(value)) return null
  const subscriptionId = text(value, 'subscription_id')
  const status = oneOf(STATUSES, value.status)
  const url = value.checkout_url
  if (subscriptionId === null || status === null) return null
  if (url === null) return { subscriptionId, status, checkoutUrl: null }
  return typeof url === 'string' && url.startsWith('https://')
    ? { subscriptionId, status, checkoutUrl: url }
    : null
}

export function parseTransition(value: unknown): SubscriptionStatus | null {
  return isObject(value) ? oneOf(STATUSES, value.status) : null
}

/** Only the name the greeting needs; an empty given name is no name at all. */
export function parseIdentity(value: unknown): Identity | null {
  if (!isObject(value)) return null
  const givenName = typeof value.given_name === 'string' ? value.given_name.trim() : ''
  const familyName = typeof value.family_name === 'string' ? value.family_name.trim() : null
  if (givenName.length === 0 || familyName === null) return null
  return { givenName, familyName }
}

/** A gym's name, trusted only when it is the gym that was asked for. */
export function parseGym(value: unknown, organizationId: string): Gym | null {
  if (!isObject(value) || value.organization_id !== organizationId) return null
  const organizationName = text(value, 'organization_name')
  return organizationName === null ? null : { organizationId, organizationName }
}

async function send(
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<unknown> {
  let response: Response
  try {
    response = await fetch(path, {
      method: init.method ?? 'GET',
      headers:
        init.body === undefined
          ? { accept: 'application/json' }
          : { accept: 'application/json', 'content-type': 'application/json' },
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
      credentials: 'same-origin',
      cache: 'no-store',
    })
  } catch {
    throw new SpaceRequestError(0, 'unavailable')
  }
  if (response.status === 204) return null
  let body: unknown
  try {
    body = await response.json()
  } catch {
    body = undefined
  }
  if (!response.ok) {
    const word = isObject(body) ? body.error : undefined
    throw new SpaceRequestError(response.status, oneOf(PROBLEMS, word) ?? 'unavailable')
  }
  return body
}

function trusted<T>(value: T | null): T {
  if (value === null) throw new SpaceRequestError(502, 'unavailable')
  return value
}

export const spaceAccount = {
  async signIn(email: string, password: string): Promise<void> {
    await send('/api/space/session', { method: 'POST', body: { email, password } })
  },
  /** Never fails: the server clears the cookie whatever the API answers. */
  async signOut(): Promise<void> {
    try {
      await send('/api/space/session', { method: 'DELETE' })
    } catch {
      // The next page asks for a sign-in either way.
    }
  },
  async subscriptions(): Promise<Subscription[]> {
    return trusted(parseSubscriptions(await send('/api/space/subscriptions')))
  },
  async payments(subscriptionId: string): Promise<Payment[]> {
    const id = encodeURIComponent(subscriptionId)
    return trusted(parsePayments(await send(`/api/space/subscriptions/${id}/payments`)))
  },
  async plans(organizationId: string): Promise<PlanOffer[]> {
    const id = encodeURIComponent(organizationId)
    return trusted(parsePlans(await send(`/api/space/organizations/${id}/plans`)))
  },
  async subscribe(planVersionId: string): Promise<Checkout> {
    const body = { plan_version_id: planVersionId }
    return trusted(parseCheckout(await send('/api/space/subscriptions', { method: 'POST', body })))
  },
  async checkout(subscriptionId: string): Promise<Checkout> {
    const id = encodeURIComponent(subscriptionId)
    return trusted(parseCheckout(await send(`/api/space/subscriptions/${id}/checkout`)))
  },
  async identity(): Promise<Identity> {
    return trusted(parseIdentity(await send('/api/space/me')))
  },
  async gym(organizationId: string): Promise<Gym> {
    const id = encodeURIComponent(organizationId)
    return trusted(parseGym(await send(`/api/space/organizations/${id}`), organizationId))
  },
  async cancel(subscriptionId: string): Promise<SubscriptionStatus> {
    const id = encodeURIComponent(subscriptionId)
    const answer = await send(`/api/space/subscriptions/${id}/cancellation`, { method: 'POST' })
    return trusted(parseTransition(answer))
  },
}

const TAGS: Record<Locale, string> = { es: 'es-CO', en: 'en-US' }

// ISO 4217 exponents other than 2. Never ask Intl: it gives COP 0 digits (no centavos
// written) although its minor unit is 1/100, which shows $120.000 as $12.000.000.
const MINOR_DIGITS: Readonly<Record<string, number>> = { CLP: 0, JPY: 0, KRW: 0, PYG: 0 }

/** An amount in minor units, with decimals only when it has some. */
export function money(amountMinor: number, currency: string, locale: Locale): string {
  const digits = MINOR_DIGITS[currency] ?? 2
  const value = amountMinor / 10 ** digits
  return new Intl.NumberFormat(TAGS[locale], {
    style: 'currency',
    currency,
    currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: 0,
    maximumFractionDigits: Number.isInteger(value) ? 0 : digits,
  }).format(value)
}

/** A date the API sends without a time (`2027-01-09`): the same day everywhere. */
export function calendarDate(value: string, locale: Locale): string {
  return new Intl.DateTimeFormat(TAGS[locale], {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${value}T00:00:00Z`))
}

/** The day of an instant, in the reader's own time zone unless one is given. */
export function instantDate(value: string, locale: Locale, timeZone?: string): string {
  return new Intl.DateTimeFormat(TAGS[locale], {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(timeZone ? { timeZone } : {}),
  }).format(new Date(value))
}

export function instantTime(value: string, locale: Locale, timeZone?: string): string {
  return new Intl.DateTimeFormat(TAGS[locale], {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    ...(timeZone ? { timeZone } : {}),
  }).format(new Date(value))
}

/** When later charges fall, from the day she pays: its day, or its day and month for a year. */
export function renewalDay(
  now: number,
  period: BillingPeriod,
  locale: Locale,
  timeZone?: string,
): string {
  return new Intl.DateTimeFormat(TAGS[locale], {
    day: 'numeric',
    ...(period === 'year' ? { month: 'long' as const } : {}),
    ...(timeZone ? { timeZone } : {}),
  }).format(new Date(now))
}

/** Whole days left until a calendar date, never negative. */
export function daysUntil(date: string, now: number): number {
  return Math.max(0, Math.ceil((Date.parse(`${date}T00:00:00Z`) - now) / 86_400_000))
}

export function pendingDeadline(startedAt: string): string {
  return new Date(Date.parse(startedAt) + PENDING_WINDOW_MS).toISOString()
}

export function hoursLeft(startedAt: string, now: number): number {
  return Math.max(0, Math.ceil((Date.parse(pendingDeadline(startedAt)) - now) / 3_600_000))
}

/** Replaces each `{name}` with its value; an unknown name stays as written. */
export function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (match, name: string) => values[name] ?? match)
}

const BASE = 'https://space.invalid'
const LOCALIZED = new RegExp(`^/(${LOCALES.join('|')})/`)

/** Where to go after signing in: only a page of this site, never another origin. */
export function safeNext(value: string | null): string | null {
  if (!value) return null
  let url: URL
  try {
    url = new URL(value, BASE)
  } catch {
    return null
  }
  if (url.origin !== BASE || !LOCALIZED.test(url.pathname)) return null
  return `${url.pathname}${url.search}`
}

export function signInPath(locale: Locale, next: string): string {
  return `/${locale}${SIGN_IN_PATH}?${new URLSearchParams({ next }).toString()}`
}

/** Sends a person whose session lapsed to sign in, and back here afterwards. */
export function signInAgain(locale: Locale): void {
  const here = `${window.location.pathname}${window.location.search}`
  window.location.replace(signInPath(locale, here))
}

/** The words after `{name}` in a template, for a layout that sets the value apart. */
export function afterValue(template: string, name: string): string {
  const mark = `{${name}}`
  const at = template.indexOf(mark)
  return (at < 0 ? template : template.slice(at + mark.length)).trim()
}
