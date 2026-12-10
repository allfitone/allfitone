/** `GET /api/space/organizations/<id>/plans`: a gym's in-person plans (OP-PAY-011). */

import { listPlans } from '@/lib/space-relay'
import { relaySettings } from '@/lib/space-relay-settings'

export async function GET(
  request: Request,
  { params }: { params: Promise<{ organizationId: string }> },
): Promise<Response> {
  const { organizationId } = await params
  return listPlans(request, organizationId, relaySettings())
}
