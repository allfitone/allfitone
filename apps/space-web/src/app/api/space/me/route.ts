/** `GET /api/space/me`: the person's name for the greeting (OP-IDN-012), nothing else. */

import { readIdentity } from '@/lib/space-relay'
import { relaySettings } from '@/lib/space-relay-settings'

export async function GET(request: Request): Promise<Response> {
  return readIdentity(request, relaySettings())
}
