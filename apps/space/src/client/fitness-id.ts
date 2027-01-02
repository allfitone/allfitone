/**
 * «Mi Fitness ID» as data (HU-SP-137, TECH-470): what the card says under her name, the
 * figures under it, her marks, and who can see all of it.
 *
 * **What she has not said or done is not listed.** A goal nobody declared, a rhythm with
 * no session in eight weeks: the fact is absent, never a dash or a zero beside her name.
 *
 * **Every figure is of her whole history**, on any plan (`OP-EXE-033`). The history itself
 * still opens the last month on the free plan; that belongs to the history screen.
 */

import type { AllfitV1Schemas } from '@allfitone/contracts'

import type { Dictionary, Locale } from '../i18n'
import type { MassUnit } from '../units/units'
import type { AccessEvent } from './access-log'
import { decimal, massTenths } from './body'
import { entryOf, valueLine, type FitnessProfile, type SpaceIdentity } from './fitness-profile'
import { localDay, plusDays, utcDay } from './local-day'
import { groupConsents, type Consent, type SharingGroup } from './sharing'

export type TrainingSummary = AllfitV1Schemas['SpaceFitnessId']
export type TrainingMark = TrainingSummary['marks'][number]

type FitnessIdText = Dictionary['fitnessId']

/** How many marks the screen shows before «Ver las 24». */
export const MARKS_SHOWN = 3

/** The name as it is said, and the two halves the card breaks it in. */
export const fullName = (identity: Pick<SpaceIdentity, 'given_name' | 'family_name'>): string =>
  `${identity.given_name} ${identity.family_name}`.trim()

/** Her number when she has one; otherwise since when she trains, once that is known. */
export function cardLine(
  identity: Pick<SpaceIdentity, 'founding_member_number'>,
  training: Pick<TrainingSummary, 'training_since'> | undefined,
  text: FitnessIdText,
): string | undefined {
  if (identity.founding_member_number !== null) {
    return text.card.founding(String(identity.founding_member_number).padStart(3, '0'))
  }
  if (!training) return undefined
  if (training.training_since === null) return text.card.startsToday
  const since = utcDay(training.training_since)
  return text.card.since(text.months[since.getUTCMonth()] ?? '', since.getUTCFullYear())
}

const DAY = 86_400_000
const MONTH_DAYS = 30.44

/** «5 días», «3 semanas», «17 meses», «2 años»: from her first session until today. */
export function trainedFor(since: string, today: string, text: FitnessIdText): string {
  const days = Math.max(
    1,
    Math.round((utcDay(today).getTime() - utcDay(since).getTime()) / DAY) + 1,
  )
  if (days < 14) return text.span.days(days)
  if (days < 60) return text.span.weeks(Math.floor(days / 7))
  const months = Math.round(days / MONTH_DAYS)
  if (months < 24) return text.span.months(months)
  return text.span.years(Math.floor(months / 12))
}

export interface Fact {
  readonly key: 'goal' | 'target' | 'rhythm' | 'sessions' | 'training'
  readonly label: string
  readonly value: string
}

/** The figures under the card. Before the first session, what she set out to do. */
export function facts(
  {
    profile,
    training,
    today,
  }: {
    readonly profile: FitnessProfile | undefined
    readonly training: TrainingSummary | undefined
    readonly today: string
  },
  text: Pick<Dictionary, 'fitness' | 'fitnessId'>,
  locale: Locale,
): readonly Fact[] {
  const words = text.fitnessId
  const answer = (code: string) => {
    const entry = entryOf(profile, code)
    return entry ? valueLine(code, entry.values, text.fitness) : undefined
  }
  const goal = answer('primary_training_goal')
  const list: Fact[] = goal ? [{ key: 'goal', label: words.facts.goal, value: goal }] : []
  if (!training) return list

  if (training.sessions.total === 0 || training.training_since === null) {
    const days = Number(entryOf(profile, 'training_days_per_week')?.values[0])
    if (answer('training_days_per_week')) {
      list.push({ key: 'target', label: words.facts.target, value: words.perWeek(String(days)) })
    }
    return list
  }

  if (training.sessions_per_week) {
    list.push({
      key: 'rhythm',
      label: words.facts.rhythm,
      value: words.perWeek(decimal(training.sessions_per_week, locale)),
    })
  }
  list.push(
    { key: 'sessions', label: words.facts.sessions, value: String(training.sessions.total) },
    {
      key: 'training',
      label: words.facts.training,
      value: trainedFor(training.training_since, today, words),
    },
  )
  return list
}

export interface MarkLine {
  readonly best: string
  readonly started: string
  /** «+40 kg»; undefined while the best is still the first. */
  readonly gained: string | undefined
}

/** The gain is taken from the two loads as shown, so the three always add up. */
export function markLine(
  mark: Pick<TrainingMark, 'first_kg' | 'best_kg'>,
  unit: MassUnit,
  text: FitnessIdText,
  locale: Locale,
): MarkLine {
  const first = massTenths(mark.first_kg, unit)
  const best = massTenths(mark.best_kg, unit)
  return {
    best: decimal(best, locale),
    started: text.marks.started(`${decimal(first, locale)} ${unit}`),
    gained: best > first ? `+${decimal(best - first, locale)} ${unit}` : undefined,
  }
}

export interface Watcher {
  readonly relationshipId: string
  readonly name: string
  /** `kept`: she no longer trains there, and they still hold what she shared until then. */
  readonly standing: 'active' | 'kept'
  /** What she shares with them, or that they see nothing new. */
  readonly caption: string
  readonly since: string
}

const shared = (group: SharingGroup) => [...group.training, ...group.nutrition]

/**
 * The gyms that can see something of hers, and the ones she trains at though she shares
 * nothing. A gym she left that kept nothing is not listed: it sees nothing at all.
 */
export function watchers(consents: readonly Consent[], text: FitnessIdText): readonly Watcher[] {
  return groupConsents(consents).flatMap((group): Watcher[] => {
    const held = shared(group).filter(
      (item) => item.grant_status === 'active' || item.grant_status === 'frozen',
    )
    const common = {
      relationshipId: group.relationshipId,
      name: group.organizationName,
      since: group.startedAt,
    }
    if (group.status === 'active') {
      const names = held.map((item) => text.who.scopes[item.scope_code])
      return [
        {
          ...common,
          standing: 'active',
          caption: names.length > 0 ? text.who.shares(names) : text.who.sharesNothing,
        },
      ]
    }
    return held.length > 0 ? [{ ...common, standing: 'kept', caption: text.who.kept }] : []
  })
}

/** The day an instant fell on, as it is said inside a sentence: «hoy», «ayer», «el 30 de…». */
export function whenSaid(
  instant: string,
  now: Date,
  timeZone: string,
  text: FitnessIdText,
): string {
  const day = localDay(new Date(instant), timeZone).iso
  const today = localDay(now, timeZone).iso
  if (day === today) return text.when.today
  if (day === plusDays(today, -1)) return text.when.yesterday
  const at = utcDay(day)
  return text.when.on(at.getUTCDate(), text.months[at.getUTCMonth()] ?? '')
}

/** The last person who read something of hers. Spot and refused attempts are in the log. */
export function lastReader(
  events: readonly AccessEvent[],
): { readonly name: string; readonly at: string } | undefined {
  const event = events.find(
    (one) => one.result === 'allowed' && one.actor.kind !== 'assistant' && one.actor.display_name,
  )
  return event?.actor.display_name
    ? { name: event.actor.display_name, at: event.occurred_at }
    : undefined
}
