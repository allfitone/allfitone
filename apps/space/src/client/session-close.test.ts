import { describe, expect, test } from 'bun:test'

import { closeSession } from './session-close'

const lost = async () => {
  throw new Error('the answer never arrived')
}

describe('closing a session whose answer got lost (TECH-424)', () => {
  test('T-SPC-UNIT-840 an answer that arrives is believed, and nothing else is asked', async () => {
    let asked = 0
    const ending = await closeSession(
      'completed',
      async () => undefined,
      async () => {
        asked += 1
        return 'completed'
      },
    )

    expect(ending).toBe('completed')
    expect(asked).toBe(0)
  })

  test('T-SPC-UNIT-841 a session the server already closed counts as closed', async () => {
    expect(await closeSession('completed', lost, async () => 'completed')).toBe('completed')
    expect(await closeSession('abandoned', lost, async () => 'abandoned')).toBe('abandoned')
  })

  test('T-SPC-UNIT-842 it ends as the server has it, not as it was asked', async () => {
    // «Descartar» after a «Terminar» that did arrive: the session is saved, and she is told so.
    expect(await closeSession('abandoned', lost, async () => 'completed')).toBe('completed')
  })

  test('T-SPC-UNIT-843 one still open, or that cannot be read, fails with the first cause', async () => {
    const stillOpen = closeSession('completed', lost, async () => 'in_progress')
    await expect(stillOpen).rejects.toThrow('the answer never arrived')

    const unread = closeSession('completed', lost, async () => {
      throw new Error('no signal')
    })
    await expect(unread).rejects.toThrow('the answer never arrived')
  })
})
