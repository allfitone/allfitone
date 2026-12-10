/**
 * `GET /api/space/subscriptions` lists what the person pays (OP-PAY-013) and `POST`
 * subscribes to one plan version (OP-PAY-012).
 */

import { listSubscriptions, subscribe } from '@/lib/space-relay'
import { relaySettings } from '@/lib/space-relay-settings'

export async function GET(request: Request): Promise<Response> {
  return listSubscriptions(request, relaySettings())
}

export async function POST(request: Request): Promise<Response> {
  return subscribe(request, relaySettings())
}
