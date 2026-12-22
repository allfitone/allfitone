/** `POST /api/space/subscriptions/<id>/cancellation`: cancels one subscription (OP-PAY-015). */

import { cancelSubscription } from '@/lib/space-relay'
import { relaySettings } from '@/lib/space-relay-settings'

export async function POST(
  request: Request,
  { params }: { params: Promise<{ subscriptionId: string }> },
): Promise<Response> {
  const { subscriptionId } = await params
  return cancelSubscription(request, subscriptionId, relaySettings())
}
