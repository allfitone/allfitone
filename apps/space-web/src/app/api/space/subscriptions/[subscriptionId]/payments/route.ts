/** `GET /api/space/subscriptions/<id>/payments`: the charges of one subscription (OP-PAY-014). */

import { listPayments } from '@/lib/space-relay'
import { relaySettings } from '@/lib/space-relay-settings'

export async function GET(
  request: Request,
  { params }: { params: Promise<{ subscriptionId: string }> },
): Promise<Response> {
  const { subscriptionId } = await params
  return listPayments(request, subscriptionId, relaySettings())
}
