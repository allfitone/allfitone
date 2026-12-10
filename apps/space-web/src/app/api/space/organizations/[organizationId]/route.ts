/** `GET /api/space/organizations/<id>`: the name of a gym she trains at (OP-REL-012). */

import { readGym } from '@/lib/space-relay'
import { relaySettings } from '@/lib/space-relay-settings'

export async function GET(
  request: Request,
  { params }: { params: Promise<{ organizationId: string }> },
): Promise<Response> {
  const { organizationId } = await params
  return readGym(request, organizationId, relaySettings())
}
