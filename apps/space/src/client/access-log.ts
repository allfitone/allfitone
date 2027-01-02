/**
 * «Quién lo ha abierto» as data (HU-SP-138, TECH-471): the reads of her data by somebody
 * else, by day, newest first.
 *
 * **One line per visit, not per query.** A coach's screen asks for several things at once,
 * and the log keeps each one. What one person read in the same minute is one line that
 * names everything they opened; nothing is left out of it.
 *
 * A category says the name it has in «Lo que compartes», so a line here can be matched
 * with the permission that allowed it. It never says a code: a read with no category, or
 * with one this version does not know, is «Datos de tu cuenta».
 */

import type { AllfitV1Schemas } from '@allfitone/contracts'

import type { Dictionary } from '../i18n'
import { clockOf } from './finished'
import { localDay, plusDays, utcDay } from './local-day'

export type AccessEvent = AllfitV1Schemas['MyAccessEvent']
export type AccessPage = AllfitV1Schemas['MyAccessEventPage']

type AccessText = Pick<Dictionary, 'fitnessId' | 'gyms' | 'training'>

export interface AccessLine {
  readonly key: string
  readonly kind: AccessEvent['actor']['kind']
  readonly name: string
  readonly what: string
  /** Only for Spot, whose line leads with what it read for: then, what it read. */
  readonly detail: string | undefined
  readonly time: string
}

export interface AccessDay {
  readonly day: string
  readonly title: string
  readonly lines: readonly AccessLine[]
}

function scopeSaid(code: AccessEvent['scope_code'], text: AccessText): string {
  const names: Readonly<Record<string, string | undefined>> = text.gyms.scopes
  return (code === null ? undefined : names[code]) ?? text.fitnessId.access.account
}

function actorSaid({ actor, organization }: AccessEvent, text: AccessText): string {
  const words = text.fitnessId.access
  if (actor.kind === 'assistant') return 'Spot'
  if (actor.display_name) return actor.display_name
  return organization ? words.someoneOf(organization.display_name) : words.team
}

/** What the line says they did, with everything they opened in that minute. */
function whatSaid(
  events: readonly AccessEvent[],
  text: AccessText,
): Pick<AccessLine, 'what' | 'detail'> {
  const words = text.fitnessId.access
  const [event] = events
  if (!event) return { what: '', detail: undefined }
  const opened = text.fitnessId.list([
    ...new Set(events.map((one) => scopeSaid(one.scope_code, text))),
  ])
  const said = event.result === 'denied' ? words.tried(opened) : undefined
  // HU-SP-128: what Spot read, what for and, for a professional, of which gym.
  if (event.purpose) {
    const purpose = words.purposes[event.purpose](event.organization?.display_name)
    return { what: purpose, detail: said ?? words.read(opened) }
  }
  const what = said ?? (event.actor.kind === 'allfit_team' ? words.byTeam(opened) : opened)
  return { what, detail: undefined }
}

function dayTitle(day: string, today: string, text: AccessText): string {
  if (day === today) return text.fitnessId.access.today
  if (day === plusDays(today, -1)) return text.fitnessId.access.yesterday
  const at = utcDay(day)
  const date = text.training.today.date(at.getUTCDay(), at.getUTCDate(), at.getUTCMonth())
  // A date within the last year is the last one of its name, so its year says nothing.
  return day > plusDays(today, -365)
    ? date
    : text.fitnessId.access.ofYear(date, at.getUTCFullYear())
}

/** Given every event read so far, so a visit split between two pages is still one line. */
export function accessDays(
  events: readonly AccessEvent[],
  now: Date,
  timeZone: string,
  text: AccessText,
): readonly AccessDay[] {
  const today = localDay(now, timeZone).iso
  const days = new Map<string, Map<string, AccessEvent[]>>()
  for (const event of events) {
    const day = localDay(new Date(event.occurred_at), timeZone).iso
    const visits = days.get(day) ?? new Map<string, AccessEvent[]>()
    days.set(day, visits)
    const key = [
      clockOf(event.occurred_at, timeZone),
      event.actor.kind,
      event.actor.display_name,
      event.organization?.id,
      event.result,
      event.purpose,
    ].join('|')
    const visit = visits.get(key) ?? []
    visits.set(key, visit)
    visit.push(event)
  }
  return [...days].map(([day, visits]) => ({
    day,
    title: dayTitle(day, today, text),
    lines: [...visits].flatMap(([key, visit]): AccessLine[] => {
      const [event] = visit
      if (!event) return []
      return [
        {
          key: `${day}|${key}`,
          kind: event.actor.kind,
          name: actorSaid(event, text),
          ...whatSaid(visit, text),
          time: clockOf(event.occurred_at, timeZone),
        },
      ]
    }),
  }))
}
