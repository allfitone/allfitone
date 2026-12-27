import { describe, expect, test } from 'bun:test'

import { isShareLink, routeForSystemPath } from './share-link'

describe('a link the system opens the app with', () => {
  test('T-SPC-UNIT-IMP-22 a share is told by its host, whatever the build calls its scheme', () => {
    expect(isShareLink('allfitspace://expo-sharing')).toBe(true)
    expect(isShareLink('allfitspace://expo-sharing/')).toBe(true)
    expect(isShareLink('com.dinnartec.allfitspace.dev://expo-sharing?x=1')).toBe(true)
    expect(isShareLink('allfitspace://expo-sharing-other')).toBe(false)
    expect(isShareLink('allfitspace://today')).toBe(false)
    expect(isShareLink('/expo-sharing')).toBe(false)
    expect(isShareLink('')).toBe(false)
  })

  test('T-SPC-UNIT-IMP-23 a share lands on its own route, and every other link is left as it came', () => {
    expect(routeForSystemPath('allfitspace://expo-sharing')).toBe('/shared-file')
    expect(routeForSystemPath('allfitspace://client-invitations#token=abc')).toBe(
      'allfitspace://client-invitations#token=abc',
    )
    expect(routeForSystemPath('/today')).toBe('/today')
  })
})
