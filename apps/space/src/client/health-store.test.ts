import { describe, expect, test } from 'bun:test'

import { healthStoreName } from './health-store'

describe('the health app a phone is offered', () => {
  test('T-SPC-UNIT-792 Android is offered Health Connect, never Apple Health (TECH-372)', () => {
    expect(healthStoreName('android')).toBe('Health Connect')
    expect(healthStoreName('ios')).toBe('Apple Health')
  })
})
