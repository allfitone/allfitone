import { describe, expect, test } from 'bun:test'

import { switchedOn } from './switched-on.js'

describe('a job switched on without its settings stays off, and only it', () => {
  test('T-WRK-SWITCH-01 switched off, nothing is built and nothing is said', () => {
    const said: string[] = []
    let built = false

    const settings = switchedOn(
      'client invitations',
      false,
      () => {
        built = true
        return 'https://space.example.test/'
      },
      (line) => said.push(line),
    )

    expect(settings).toBeUndefined()
    expect(built).toBeFalse()
    expect(said).toEqual([])
  })

  test('T-WRK-SWITCH-02 switched on and configured, it gets its settings', () => {
    const said: string[] = []

    const settings = switchedOn(
      'client invitations',
      true,
      () => 'https://space.example.test/',
      (line) => said.push(line),
    )

    expect(settings).toBe('https://space.example.test/')
    expect(said).toEqual([])
  })

  test('T-WRK-SWITCH-03 switched on with a setting missing, it stays off and names the setting', () => {
    const said: string[] = []

    const settings = switchedOn(
      'client invitations',
      true,
      () => {
        throw new Error('CLIENT_INVITATION_PUBLIC_BASE_URL is not set')
      },
      (line) => said.push(line),
    )

    expect(settings).toBeUndefined()
    expect(said).toEqual([
      '[worker] client invitations is switched on but not configured: ' +
        'CLIENT_INVITATION_PUBLIC_BASE_URL is not set. It stays off.',
    ])
  })

  test('T-WRK-SWITCH-04 any other failure is reported without its message, which may hold a value', () => {
    const said: string[] = []

    const settings = switchedOn(
      'checkout preparation',
      true,
      () => {
        throw new Error('key "0123abcd" is not 32 bytes')
      },
      (line) => said.push(line),
    )

    expect(settings).toBeUndefined()
    expect(said).toEqual([
      '[worker] checkout preparation is switched on but not configured: ' +
        'its settings are invalid. It stays off.',
    ])
  })
})
