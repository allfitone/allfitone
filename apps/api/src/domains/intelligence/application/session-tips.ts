/**
 * What the assistant says between two sets (ADR-057; HU-SP-136, HU-STUDIO-096): what her
 * device needs to work it out, what is kept of it, and what whoever attends her reads.
 *
 * **What hurts stays here.** PostgreSQL answers the areas she declared; the device only
 * learns which muscles are not to go up, by the same table the adjustment guide uses, so
 * the plan and the session hold back the same exercises.
 */

import { HELD_BACK, type BodyArea } from '@allfitone/coaching-proposals'

import {
  ConsentRequired,
  type IntelligenceCommand,
  type SessionTip,
  type SessionTipContext,
  type SessionTipsDatabase,
} from '../domain/index.js'

export interface MySessionTipsService {
  readSessionTips(input: { personId: string; executionId: string }): Promise<SessionTipContext>
  keepSessionTips(
    input: IntelligenceCommand & {
      personId: string
      executionId: string
      tips: readonly SessionTip[]
    },
  ): Promise<{ replayed: boolean }>
}

export interface ClientSessionTipsService {
  clientSessionTips: SessionTipsDatabase['listClientSessionTips']
}

const NOTHING: SessionTipContext = {
  enabled: false,
  managed: false,
  hold_everything: false,
  held_muscles: [],
  movements: [],
}

export function createMySessionTipsService(
  database: SessionTipsDatabase,
  currentConsent: string | null,
): MySessionTipsService {
  return {
    async readSessionTips(input) {
      if (!currentConsent) return NOTHING
      const read = await database.readSessionTips({ ...input, consentVersion: currentConsent })
      return {
        enabled: read.enabled,
        managed: read.managed,
        hold_everything: read.discomforts.includes(null),
        held_muscles: heldMuscles(read.discomforts),
        movements: read.movements,
      }
    },
    async keepSessionTips(input) {
      if (!currentConsent) throw new ConsentRequired()
      return database.keepSessionTips({ ...input, consentVersion: currentConsent })
    },
  }
}

export function createClientSessionTipsService(
  database: SessionTipsDatabase,
): ClientSessionTipsService {
  return { clientSessionTips: (input) => database.listClientSessionTips(input) }
}

/** Any area holds back what works the whole body, as in the plan. */
function heldMuscles(discomforts: readonly (BodyArea | null)[]): string[] {
  if (discomforts.length === 0) return []
  const held = discomforts.flatMap((area) => (area ? HELD_BACK[area] : []))
  return [...new Set<string>([...held, 'whole_body'])].sort()
}
