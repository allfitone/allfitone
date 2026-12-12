import { describe, expect, test } from 'bun:test'

import { textFor } from '../i18n'
import { healthStoreName } from './health-store'

describe('the health app a phone is offered', () => {
  test('T-SPC-UNIT-792 Android is offered Health Connect, never Apple Health (TECH-372)', () => {
    expect(healthStoreName('android')).toBe('Health Connect')
    expect(healthStoreName('ios')).toBe('Apple Health')
    const es = textFor('es').preferences.health
    expect(es.publishTo(healthStoreName('android'))).toBe('Publicar en Health Connect')
    expect(es.caption(healthStoreName('android'))).toBe(
      'Tus entrenos salen hacia Health Connect. Nada entra.',
    )
  })
})
