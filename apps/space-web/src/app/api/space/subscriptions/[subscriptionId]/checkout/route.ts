/**
 * `GET /api/space/subscriptions/<id>/checkout`: the return page's poll for the payment page
 * and the status, by replaying the command this session remembers.
 */

import { readCheckout } from '@/lib/space-relay'
import { relaySettings } from '@/lib/space-relay-settings'

export async function GET(
  request: Request,
  { params }: { params: Promise<{ subscriptionId: string }> },
): Promise<Response> {
  const { subscriptionId } = await params
  return readCheckout(request, subscriptionId, relaySettings())
}
