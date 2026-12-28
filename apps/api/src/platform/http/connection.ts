/**
 * The connection an anonymous visitor writes from, as the limits per connection count it.
 *
 * It is stored only as a hash made with a key the database never sees, so a copy of its
 * tables cannot be turned back into an address (ADR-050, invariant 3). Each use has a name
 * of its own inside the hash, so what one part of the platform counts cannot be matched
 * with what another does.
 */

import { createHmac } from 'node:crypto'
import { isIP } from 'node:net'

/** Undefined when the address is not one. */
export function connectionFingerprint(
  use: string,
  address: string,
  environment: NodeJS.ProcessEnv = process.env,
): Buffer | undefined {
  const connection = connectionOf(address)
  if (!connection) return undefined
  const key = Buffer.from(environment.WAITLIST_FINGERPRINT_KEY ?? '', 'base64')
  if (key.length !== 32) throw new Error('WAITLIST_FINGERPRINT_KEY must decode to 32 bytes')
  return createHmac('sha256', key).update(`${use}\u0000${connection}`, 'utf8').digest()
}

/**
 * The connection an address belongs to: an IPv4 address itself, or the `/64` of an IPv6
 * one. Undefined when it is not an address.
 */
export function connectionOf(address: string): string | undefined {
  const value = address.trim().toLowerCase()
  if (isIP(value) === 4) return value
  if (isIP(value) !== 6) return undefined

  // An IPv4 address written inside IPv6 is still that IPv4 connection.
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(value)
  if (mapped?.[1]) return mapped[1]

  const [head = '', tail] = value.split('::')
  const leading = head === '' ? [] : head.split(':')
  const trailing = tail === undefined || tail === '' ? [] : tail.split(':')
  const groups =
    tail === undefined
      ? leading
      : [...leading, ...Array<string>(8 - leading.length - trailing.length).fill('0'), ...trailing]
  const prefix = groups.slice(0, 4).map((group) => Number.parseInt(group, 16).toString(16))
  return `${prefix.join(':')}::/64`
}
