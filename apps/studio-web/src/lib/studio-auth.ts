/**
 * Client for Studio's own sign-in routes (ADR-055, OP-IDN-076..079).
 *
 * Each call answers with an outcome a screen can branch on, never a status code
 * or a body. The session travels only as the API's HttpOnly cookie, so the
 * browser never sees a token. The answers are deliberately coarse: the API
 * already refuses to say whether an address has an account, and the client must
 * not reintroduce the difference by reading more than it needs.
 */

export type SignInOutcome =
  'signed-in' | 'wrong-credentials' | 'invalid' | 'rate-limited' | 'unavailable'
export type RegisterOutcome =
  'code-sent' | 'weak-password' | 'invalid' | 'rate-limited' | 'unavailable'
export type ResetOutcome = 'link-sent' | 'invalid' | 'rate-limited' | 'unavailable'

export interface StudioAuth {
  signIn(email: string, password: string): Promise<SignInOutcome>
  register(email: string, password: string): Promise<RegisterOutcome>
  verifyRegistration(email: string, password: string, code: string): Promise<SignInOutcome>
  requestPasswordReset(email: string): Promise<ResetOutcome>
}

const AUTH_PATH = '/studio/v1/auth'

function commonOutcome(status: number): 'invalid' | 'rate-limited' | 'unavailable' {
  if (status === 400) return 'invalid'
  if (status === 429) return 'rate-limited'
  return 'unavailable'
}

export function createStudioAuth(baseUrl: string, fetcher: typeof fetch = fetch): StudioAuth {
  // A network failure reads as a status no route returns, so it lands on unavailable.
  async function post(path: string, body: Record<string, string>): Promise<number> {
    try {
      const response = await fetcher(`${baseUrl}${AUTH_PATH}${path}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      return response.status
    } catch {
      return 0
    }
  }

  function session(status: number): SignInOutcome {
    if (status === 204) return 'signed-in'
    if (status === 401) return 'wrong-credentials'
    return commonOutcome(status)
  }

  return {
    async signIn(email, password) {
      return session(await post('/sessions', { email, password }))
    },
    async register(email, password) {
      const status = await post('/registrations', { email, password })
      if (status === 202) return 'code-sent'
      if (status === 422) return 'weak-password'
      return commonOutcome(status)
    },
    async verifyRegistration(email, password, code) {
      return session(await post('/registrations/verification', { email, password, code }))
    },
    async requestPasswordReset(email) {
      const status = await post('/password-resets', { email })
      return status === 202 ? 'link-sent' : commonOutcome(status)
    },
  }
}
