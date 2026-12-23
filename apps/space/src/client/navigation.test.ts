import { describe, expect, test } from 'bun:test'

import { openAlone } from './navigation'

/** The root stack, with the three moves the router makes on it. */
function stackOf(...screens: string[]) {
  const router = {
    canDismiss: () => screens.length > 1,
    dismissAll: () => {
      if (screens.length === 1) throw new Error('POP_TO_TOP was not handled by any navigator')
      screens.splice(1)
    },
    replace: (route: unknown) => {
      screens.splice(-1, 1, String(route))
    },
  }
  return { router: router as never, screens }
}

describe('openAlone', () => {
  test('T-SP-NAV-01 leaves nothing of the last person under the welcome', () => {
    const { router, screens } = stackOf('/today', '/history', '/profile')
    openAlone(router, '/welcome')
    expect(screens).toEqual(['/welcome'])
  })

  test('T-SP-NAV-02 and does not ask to dismiss when there is nothing below', () => {
    const { router, screens } = stackOf('/profile')
    openAlone(router, '/welcome')
    expect(screens).toEqual(['/welcome'])
  })
})
