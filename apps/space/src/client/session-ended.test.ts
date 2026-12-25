import { describe, expect, test } from 'bun:test'

import { createSessionEnded } from './session-ended'

describe('whether the session is over', () => {
  test('T-SPC-UNIT-805 it is marked once, cleared by a new session, and tells who listens (TECH-402)', () => {
    const ended = createSessionEnded()
    let heard = 0
    const stop = ended.subscribe(() => {
      heard += 1
    })

    expect(ended.get()).toBe(false)
    ended.mark()
    ended.mark()
    expect(ended.get()).toBe(true)
    expect(heard).toBe(1)

    ended.clear()
    expect(ended.get()).toBe(false)
    expect(heard).toBe(2)

    stop()
    ended.mark()
    expect(heard).toBe(2)
  })
})
