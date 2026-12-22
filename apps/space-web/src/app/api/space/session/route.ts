/**
 * `POST /api/space/session` signs in and `DELETE` signs out. What the relay adds and why
 * lives in `src/lib/space-relay.ts`.
 */

import { signIn, signOut } from '@/lib/space-relay'
import { relaySettings } from '@/lib/space-relay-settings'

export async function POST(request: Request): Promise<Response> {
  return signIn(request, relaySettings())
}

export async function DELETE(request: Request): Promise<Response> {
  return signOut(request, relaySettings())
}
