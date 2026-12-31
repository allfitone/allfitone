import { describe, expect, test } from 'bun:test'

import type { ActiveBackofficeSession, EndedBackofficeSession } from './session-activity.js'
import {
  closeAttemptDelays,
  endedByInactivity,
  parseSessionEndNotice,
  sessionEndNotice,
} from './session-end.js'

const session = (inactivity: number, absolute: number): ActiveBackofficeSession => ({
  version: 1,
  status: 'active',
  lastVerifiedAt: 0,
  inactivityExpiresAt: inactivity,
  absoluteExpiresAt: absolute,
})

const ended = (endedAt: number): EndedBackofficeSession => ({
  version: 1,
  status: 'ended',
  endedAt,
  reason: 'manual',
})

describe('Backoffice session end', () => {
  test('a pressed sign-out is only news in the other tabs', () => {
    expect(sessionEndNotice('manual', false)).toBeUndefined()
    expect(sessionEndNotice('manual', true)).toBe('elsewhere')
  })

  test('any other end reads the same wherever it happened', () => {
    for (const elsewhere of [true, false]) {
      expect(sessionEndNotice('inactivity', elsewhere)).toBe('inactivity')
      expect(sessionEndNotice('unknown', elsewhere)).toBe('expired')
    }
  })

  test('only the idle deadline counts as inactivity', () => {
    expect(endedByInactivity(session(100, 900), 100)).toBe(true)
    expect(endedByInactivity(session(100, 900), 99)).toBe(false)
    expect(endedByInactivity(session(900, 900), 900)).toBe(false)
    expect(endedByInactivity(session(Number.NaN, 900), 901)).toBe(false)
  })

  test('the tab that ended the session gets the first turn at closing it', () => {
    expect(closeAttemptDelays(ended(10_000), 10_500)).toEqual([1_500, 1_000, 2_000])
    expect(closeAttemptDelays(ended(10_000), 70_000)).toEqual([0, 1_000, 2_000])
    // A clock set back must not hold the close.
    expect(closeAttemptDelays(ended(90_000), 10_000)[0]).toBe(2_000)
  })

  test('accepts only the notices it writes', () => {
    expect(parseSessionEndNotice('inactivity')).toBe('inactivity')
    expect(parseSessionEndNotice('<b>elsewhere</b>')).toBeUndefined()
    expect(parseSessionEndNotice(null)).toBeUndefined()
  })
})
