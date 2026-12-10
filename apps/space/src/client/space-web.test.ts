import { describe, expect, test } from 'bun:test'

import { gymPlansUrl, spaceWebBaseUrl } from './space-web'

const GYM = '019c8000-0000-7000-8000-000000000101'

describe('where the app sends her to see a gym plans', () => {
  test('without configuration it is production', () => {
    expect(spaceWebBaseUrl(undefined)).toBe('https://space.allfit.one')
    expect(spaceWebBaseUrl('  ')).toBe('https://space.allfit.one')
  })

  test('a configured address wins, without a trailing slash', () => {
    expect(spaceWebBaseUrl('http://localhost:3002/')).toBe('http://localhost:3002')
  })

  test('the page is the gym, in the language the app speaks', () => {
    expect(gymPlansUrl(GYM, 'es', 'https://space.allfit.one')).toBe(
      `https://space.allfit.one/es/gyms/${GYM}/plans`,
    )
    expect(gymPlansUrl(GYM, 'en', 'https://space.allfit.one')).toBe(
      `https://space.allfit.one/en/gyms/${GYM}/plans`,
    )
  })

  test('an identifier cannot reshape the path', () => {
    expect(gymPlansUrl('a/../b', 'es', 'https://space.allfit.one')).toBe(
      'https://space.allfit.one/es/gyms/a%2F..%2Fb/plans',
    )
  })
})
