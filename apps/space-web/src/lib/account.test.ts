import { describe, expect, test } from 'bun:test'

import {
  calendarDate,
  daysUntil,
  afterValue,
  fill,
  hoursLeft,
  money,
  parseCheckout,
  parseGym,
  parseIdentity,
  parsePayments,
  parsePlans,
  parseSubscriptions,
  parseTransition,
  pendingDeadline,
  renewalDay,
  safeNext,
  signInPath,
} from './account'

const SUBSCRIPTION = '01930000-0000-7000-8000-000000000003'
const subscription = {
  subscription_id: SUBSCRIPTION,
  organization_id: '01930000-0000-7000-8000-000000000001',
  organization_name: 'Gimnasio Norte',
  plan_name: 'Mensual',
  plan_version_id: '01930000-0000-7000-8000-000000000002',
  amount_minor: 12_000_000,
  currency_code: 'COP',
  billing_period: 'month',
  status: 'active',
  current_period_end: '2027-01-09',
  started_at: '2026-11-09T15:00:00.000Z',
  suspended_at: null,
  blocked_since: null,
}

describe('what the server answers', () => {
  test('a subscription keeps only what the pages show', () => {
    expect(parseSubscriptions({ data: [subscription] })).toEqual([
      {
        subscriptionId: SUBSCRIPTION,
        organizationId: '01930000-0000-7000-8000-000000000001',
        organizationName: 'Gimnasio Norte',
        planName: 'Mensual',
        amountMinor: 12_000_000,
        currencyCode: 'COP',
        billingPeriod: 'month',
        status: 'active',
        currentPeriodEnd: '2027-01-09',
        startedAt: '2026-11-09T15:00:00.000Z',
        suspendedAt: null,
        blockedSince: null,
      },
    ])
  })

  test('a suspension keeps when it started', () => {
    const suspended = {
      ...subscription,
      status: 'suspended',
      suspended_at: '2026-12-01T10:00:00.000Z',
    }
    expect(parseSubscriptions({ data: [suspended] })?.[0]?.suspendedAt).toBe(
      '2026-12-01T10:00:00.000Z',
    )
    expect(parseSubscriptions({ data: [{ ...subscription, suspended_at: 7 }] })).toBeNull()
  })

  test('one malformed row makes the whole list untrusted', () => {
    const broken = { ...subscription, status: 'gifted' }
    expect(parseSubscriptions({ data: [subscription, broken] })).toBeNull()
    expect(parseSubscriptions({ data: [{ ...subscription, current_period_end: 5 }] })).toBeNull()
    expect(parseSubscriptions([subscription])).toBeNull()
  })

  test('a charge says whether it went through', () => {
    const charge = {
      payment_id: '01930000-0000-7000-8000-000000000010',
      subscription_id: SUBSCRIPTION,
      amount_minor: 12_000_000,
      currency_code: 'COP',
      result: 'failed',
      failure_code: 'cc_rejected_insufficient_amount',
      occurred_at: '2026-12-09T15:00:00.000Z',
    }
    expect(parsePayments({ data: [charge], page: { has_more: false, next_cursor: null } })).toEqual(
      [
        {
          paymentId: charge.payment_id,
          subscriptionId: SUBSCRIPTION,
          amountMinor: 12_000_000,
          currencyCode: 'COP',
          succeeded: false,
          occurredAt: charge.occurred_at,
        },
      ],
    )
  })

  test('a plan offer needs its version, price and period', () => {
    const offer = {
      plan_id: '01930000-0000-7000-8000-000000000009',
      plan_version_id: '01930000-0000-7000-8000-000000000002',
      plan_name: 'Anual',
      version_number: 1,
      amount_minor: 120_000_000,
      currency_code: 'COP',
      billing_period: 'year',
      published_at: '2026-12-01T00:00:00.000Z',
    }
    expect(parsePlans({ data: [offer] })).toEqual([
      {
        planVersionId: offer.plan_version_id,
        planName: 'Anual',
        amountMinor: 120_000_000,
        currencyCode: 'COP',
        billingPeriod: 'year',
      },
    ])
    expect(parsePlans({ data: [{ ...offer, billing_period: 'week' }] })).toBeNull()
  })

  test('a payment page that is not https is never trusted', () => {
    const base = { subscription_id: SUBSCRIPTION, status: 'pending' }
    expect(parseCheckout({ ...base, checkout_url: null })).toEqual({
      subscriptionId: SUBSCRIPTION,
      status: 'pending',
      checkoutUrl: null,
    })
    expect(parseCheckout({ ...base, checkout_url: 'https://pay.example/x' })?.checkoutUrl).toBe(
      'https://pay.example/x',
    )
    expect(parseCheckout({ ...base, checkout_url: 'javascript:alert(1)' })).toBeNull()
    expect(parseCheckout({ ...base, checkout_url: 'http://pay.example/x' })).toBeNull()
  })

  test('a cancellation answers where the subscription stands', () => {
    expect(parseTransition({ subscription_id: SUBSCRIPTION, status: 'ended' })).toBe('ended')
    expect(parseTransition({ status: 'gone' })).toBeNull()
  })
})

describe('money and dates', () => {
  test('pesos read without cents, in each language', () => {
    expect(money(12_000_000, 'COP', 'es').replace(/\s/g, ' ')).toBe('$ 120.000')
    expect(money(12_000_000, 'COP', 'en')).toBe('$120,000')
  })

  test('the divisor is the ISO 4217 exponent, not what Intl prefers to show', () => {
    expect(money(12_000_000, 'COP', 'en')).not.toBe('$12,000,000')
    expect(money(5_000, 'CLP', 'en')).toBe('$5,000')
  })

  test('an amount with cents keeps them', () => {
    expect(money(999, 'USD', 'en')).toBe('$9.99')
  })

  test('a calendar date is the same day in every time zone', () => {
    expect(calendarDate('2027-01-09', 'en')).toBe('Jan 9, 2027')
  })

  test('days until a date never go below zero', () => {
    const now = Date.parse('2026-12-17T12:00:00Z')
    expect(daysUntil('2027-01-09', now)).toBe(23)
    expect(daysUntil('2026-12-01', now)).toBe(0)
  })

  test('a pending subscription has 24 hours to be paid', () => {
    const started = '2026-12-09T20:40:00.000Z'
    expect(pendingDeadline(started)).toBe('2026-12-10T20:40:00.000Z')
    expect(hoursLeft(started, Date.parse('2026-12-10T04:00:00Z'))).toBe(17)
    expect(hoursLeft(started, Date.parse('2026-12-11T00:00:00Z'))).toBe(0)
  })

  test('a template fills only the names it is given', () => {
    expect(fill('{gym} pausó tu plan {x}', { gym: 'Box Centro' })).toBe(
      'Box Centro pausó tu plan {x}',
    )
  })
})

describe('where a sign-in leads', () => {
  test('only to a page of this site in one of its languages', () => {
    expect(safeNext('/es/gyms/abc/plans')).toBe('/es/gyms/abc/plans')
    expect(safeNext('/en/subscriptions?x=1')).toBe('/en/subscriptions?x=1')
    for (const value of [
      null,
      '',
      'https://evil.example/es/x',
      '//evil.example/es/x',
      '/fr/x',
      '/es',
    ]) {
      expect(safeNext(value)).toBeNull()
    }
  })

  test('the sign-in address carries the way back', () => {
    expect(signInPath('es', '/es/gyms/abc/plans')).toBe(
      '/es/sign-in?next=%2Fes%2Fgyms%2Fabc%2Fplans',
    )
  })
})

describe('a value set apart from its words', () => {
  test('keeps only the words after the value', () => {
    expect(afterValue('{price} al mes', 'price')).toBe('al mes')
    expect(afterValue('{count} horas', 'count')).toBe('horas')
    expect(afterValue('Sin valor', 'count')).toBe('Sin valor')
  })
})

describe('a name and a gym', () => {
  test('the greeting takes the given name, trimmed', () => {
    expect(parseIdentity({ given_name: ' Ana ', family_name: 'Restrepo' })).toEqual({
      givenName: 'Ana',
      familyName: 'Restrepo',
    })
  })

  test('a blank or missing given name is no name', () => {
    for (const value of [null, {}, { given_name: '  ', family_name: 'R' }, { given_name: 'Ana' }]) {
      expect(parseIdentity(value)).toBeNull()
    }
  })

  const ORG = '01930000-0000-7000-8000-000000000001'
  test('a gym name is trusted only for the gym asked for', () => {
    expect(parseGym({ organization_id: ORG, organization_name: 'Box Centro' }, ORG)).toEqual({
      organizationId: ORG,
      organizationName: 'Box Centro',
    })
    expect(parseGym({ organization_id: 'other', organization_name: 'Box Centro' }, ORG)).toBeNull()
    expect(parseGym({ organization_id: ORG, organization_name: '' }, ORG)).toBeNull()
  })

  test('later charges fall on the day she pays', () => {
    const now = Date.parse('2026-12-10T15:00:00Z')
    expect(renewalDay(now, 'month', 'es', 'America/Bogota')).toBe('10')
    expect(renewalDay(now, 'year', 'es', 'America/Bogota')).toBe('10 de diciembre')
    expect(renewalDay(now, 'year', 'en', 'America/Bogota')).toBe('December 10')
  })
})
