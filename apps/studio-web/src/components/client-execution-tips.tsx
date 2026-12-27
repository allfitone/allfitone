'use client'

/**
 * What Spot advised her during this session, and what she did with it (HU-STUDIO-096).
 *
 * **Nothing advised draws nothing**, and neither does a read that failed: the session is
 * what the coach came for, and this only explains why a load moved in the middle of it.
 */

import { Badge } from '@allfitone/react/components/badge'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@allfitone/react/components/card'
import { Separator } from '@allfitone/react/components/separator'
import { useQuery } from '@tanstack/react-query'

import { tipAnswer, tipLine, tipMoment } from '@/lib/client-session-tips'
import { clientSessionTipsQueryOptions } from '@/lib/studio-query'

export function ClientExecutionTips({
  organizationId,
  personId,
  executionId,
}: {
  organizationId: string
  personId: string
  executionId: string
}) {
  const query = useQuery(clientSessionTipsQueryOptions(organizationId, personId, executionId))
  const tips = query.data?.data ?? []
  if (tips.length === 0) return null
  return (
    <Card data-client-execution-tips>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Consejos de Spot
        </CardTitle>
        <CardDescription>
          Lo que Spot le aconsejó entre serie y serie, y lo que ella decidió. Su plan no cambió.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul data-client-execution-result-list>
          {tips.map((tip, index) => (
            <li key={`${tip.movement_id}-${String(index)}`}>
              {index > 0 ? <Separator aria-hidden data-divider /> : null}
              <article data-client-execution-result>
                <div data-client-execution-result-head>
                  <strong data-client-execution-result-name>{tipMoment(tip)}</strong>
                  {tipAnswer(tip) ? <Badge variant="outline">{tipAnswer(tip)}</Badge> : null}
                </div>
                <p data-client-execution-result-detail>{tipLine(tip)}</p>
              </article>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}
