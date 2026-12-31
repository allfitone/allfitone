import { describe, expect, test } from 'bun:test'

import {
  parseStudioClose,
  readSessionEndNotice,
  returnAfterClose,
  sessionEndNotice,
  withoutSessionEndNotice,
} from './session-close'

describe('where a tab goes once its close comes back', () => {
  test('the workspace gives way to the sign-in screen, with the reason', () => {
    const from = { pathname: '/organizations/x', locale: 'es', invitationPending: false } as const

    expect(returnAfterClose({ ...from, notice: 'inactivity' })).toBe('/es/sign-in?ended=inactivity')
    expect(returnAfterClose(from)).toBe('/es/sign-in')
  })

  test('a public page keeps the person on it, in its language', () => {
    for (const pathname of ['/es', '/en', '/en/sign-up', '/es/password-reset']) {
      const locale = pathname.startsWith('/en') ? 'en' : 'es'
      expect(
        returnAfterClose({ pathname, locale, notice: 'inactivity', invitationPending: false }),
      ).toBe(pathname)
    }
  })

  test('the sign-in screen gains the reason', () => {
    expect(
      returnAfterClose({
        pathname: '/en/sign-in',
        locale: 'en',
        notice: 'inactivity',
        invitationPending: false,
      }),
    ).toBe('/en/sign-in?ended=inactivity')
  })

  test('a pending team invitation comes first', () => {
    const invitation = { locale: 'es', notice: 'inactivity' } as const

    expect(returnAfterClose({ ...invitation, pathname: '/es', invitationPending: true })).toBe(
      '/invitations',
    )
    expect(
      returnAfterClose({ ...invitation, pathname: '/invitations', invitationPending: false }),
    ).toBe('/invitations')
  })
})

describe('the notice a person reads', () => {
  test('names inactivity anywhere and another tab only when somebody pressed it there', () => {
    expect(sessionEndNotice('inactivity', false)).toBe('inactivity')
    expect(sessionEndNotice('inactivity', true)).toBe('inactivity')
    expect(sessionEndNotice('manual', true)).toBe('elsewhere')
    expect(sessionEndNotice('manual', false)).toBeUndefined()
    expect(sessionEndNotice('unknown', true)).toBeUndefined()
    expect(sessionEndNotice(undefined, true)).toBeUndefined()
  })

  test('is read from the address and leaves the rest of it alone', () => {
    expect(readSessionEndNotice(new URLSearchParams('ended=inactivity'))).toBe('inactivity')
    expect(readSessionEndNotice(new URLSearchParams('ended=<b>'))).toBeUndefined()
    expect(withoutSessionEndNotice('https://studio.test/es/sign-in?ended=elsewhere&a=1')).toBe(
      'https://studio.test/es/sign-in?a=1',
    )
  })
})

describe('the note a tab keeps while its close is away', () => {
  test('accepts only the addresses a close returns to', () => {
    const note = (to: unknown, endedAt: unknown = 5) => JSON.stringify({ endedAt, to })

    expect(parseStudioClose(note('/es/sign-in?ended=inactivity'))).toEqual({
      endedAt: 5,
      to: '/es/sign-in?ended=inactivity',
    })
    expect(parseStudioClose(note('/invitations'))).toEqual({ endedAt: 5, to: '/invitations' })
    for (const to of ['https://other.test', '//other.test', '/organizations/x', 'es', 7]) {
      expect(parseStudioClose(note(to))).toBeUndefined()
    }
    expect(parseStudioClose(note('/es', 'yesterday'))).toBeUndefined()
    expect(parseStudioClose('not-json')).toBeUndefined()
    expect(parseStudioClose(null)).toBeUndefined()
  })
})
