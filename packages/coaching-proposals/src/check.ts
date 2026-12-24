/**
 * What a draft must hold before anybody reads it (ADR-057, decision 9).
 *
 * The prompt asks for all of it and none is left to the prompt. Each problem is a closed
 * code: the model gets the codes to correct its draft once, and nothing else is logged,
 * because the words that broke a rule may be about a person.
 */

import { z } from 'zod'

import { problemWith, type Change } from './changes.js'
import type { Prepared } from './document.js'
import { REFERENCE, type FigureId } from './figures.js'

export const ANSWER = z.object({
  changes: z.array(z.string()),
  message: z.string(),
  for_person: z.string().nullable(),
})

export const MESSAGE_AT_MOST = 400
export const FOR_PERSON_AT_MOST = 300

export interface Draft {
  readonly changes: readonly Change[]
  /** For whoever decides. */
  readonly message: string
  /** For the person, when a professional decides: the reason of a change, or the observation. */
  readonly forPerson: string | null
}

export const PROBLEMS = {
  'unknown-change': 'a change is not one of changes_you_may_choose',
  'changes-do-not-fit': 'choose at most two changes, each of a different kind',
  'change-not-said': 'message must cite the new value of every change chosen',
  'other-change-said': 'a text cites the new value of a change that was not chosen',
  'for-person-missing': 'for_person is needed here',
  'for-person-unexpected': 'for_person must be null here',
  empty: 'a text is empty',
  'too-long': `message holds ${String(MESSAGE_AT_MOST)} characters and for_person ${String(FOR_PERSON_AT_MOST)}`,
  'unknown-reference': 'a text cites a reference that was never given',
  'person-in-second-person': '{person} is only for message, and only when a professional reads it',
  'number-written':
    'a text writes a number, in digits or in words, instead of citing its reference',
  proportion: 'a text states a proportion',
  markup: 'a text has markup, a list or a link',
  medical: 'a text reads as medical, or speaks of supplements or body weight',
  language: 'a text is not in the language asked for',
} as const
export type Problem = keyof typeof PROBLEMS

const MARKUP = /https?:\/\/|www\.|[*#`<>]|^\s*[-•]\s/im
const PROPORTION =
  /%|por ciento|percent|\bdobl|duplic|tripl|\bla mitad\b|\bhalf\b|\bdoubl|\btwice as\b|\bun tercio\b|\ba third\b/i
const MEDICAL =
  /diagn[oó]s|trastorno|disorder|enfermedad|disease|illness|patolog|s[ií]ntoma|symptom|lesi[oó]n|lesiona|injur|m[eé]dic[oa]s?\b|medical|doctor|medicament|medication|f[aá]rmac|suplement|supplement|creatin|tendinitis|hernia|peso corporal|body ?weight|adelgaz|bajar de peso|perder peso|los(?:e|ing) weight/i
// «Un», «una» and «one» are articles too. By language: «once» and «ten» are words in the other.
const NUMBER_WORD = {
  es: /(?<!\p{L})(?:dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|quince|veinte)(?!\p{L})/iu,
  en: /(?<!\p{L})(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)(?!\p{L})/iu,
}
const COMMON = {
  es: /(?<!\p{L})(?:que|con|esta|de|tu|su|en|el|la|las|los|para|por)(?!\p{L})/giu,
  en: /(?<!\p{L})(?:the|with|this|of|your|their|and|to|for|in|is|on)(?!\p{L})/giu,
}

const tidy = (text: string): string => text.replace(/\s+/g, ' ').trim()

/** Whether the person needs a text of her own beside the professional's. */
function needsForPerson({ material }: Prepared, changes: number): boolean {
  return (
    material.recipient === 'professional' && (changes > 0 || material.signal === 'missed-sessions')
  )
}

export type Checked =
  | { readonly draft: Draft; readonly problems: readonly [] }
  | { readonly draft: null; readonly problems: readonly Problem[] }

export function check(answer: z.infer<typeof ANSWER>, prepared: Prepared): Checked {
  const { material, offered, ledger } = prepared
  const problems = new Set<Problem>()
  const chosen = answer.changes.flatMap((id) => offered.get(id) ?? [])
  if (chosen.length !== answer.changes.length) problems.add('unknown-change')
  const changes = chosen.map(({ kind, to }) => ({ kind, to }))
  if (changes.length > 0 && material.situation && problemWith(changes, material.situation)) {
    problems.add('changes-do-not-fit')
  }

  const message = tidy(answer.message)
  const forPerson = answer.for_person === null ? null : tidy(answer.for_person)
  const needed = needsForPerson(prepared, chosen.length)
  if (needed && forPerson === null) problems.add('for-person-missing')
  if (!needed && forPerson !== null) problems.add('for-person-unexpected')
  if (message === '' || forPerson === '') problems.add('empty')
  if (message.length > MESSAGE_AT_MOST || (forPerson?.length ?? 0) > FOR_PERSON_AT_MOST) {
    problems.add('too-long')
  }

  const cited = referencesIn(message)
  const all = new Set([...cited, ...referencesIn(forPerson ?? '')])
  if (chosen.some((change) => !cited.has(change.figure))) problems.add('change-not-said')
  const figures = ledger.figures
  for (const id of all) {
    const known =
      id === 'person' || (id === 'm1' ? material.movement !== null : Object.hasOwn(figures, id))
    if (!known) problems.add('unknown-reference')
  }
  const discarded = [...offered.values()].filter((change) => !chosen.includes(change))
  if (discarded.some((change) => all.has(change.figure))) problems.add('other-change-said')
  if (
    referencesIn(forPerson ?? '').has('person') ||
    (material.recipient === 'self' && cited.has('person'))
  ) {
    problems.add('person-in-second-person')
  }

  for (const written of [answer.message, answer.for_person ?? '']) {
    const words = written.replace(REFERENCE, ' ')
    if (/[\d{}]/.test(words) || NUMBER_WORD[material.language].test(words))
      problems.add('number-written')
    if (PROPORTION.test(words)) problems.add('proportion')
    if (MARKUP.test(words)) problems.add('markup')
    if (MEDICAL.test(words)) problems.add('medical')
    const other = material.language === 'es' ? 'en' : 'es'
    if (matches(words, COMMON[other]) > matches(words, COMMON[material.language])) {
      problems.add('language')
    }
  }

  return problems.size > 0
    ? { draft: null, problems: [...problems] }
    : { draft: { changes, message, forPerson }, problems: [] }
}

const matches = (text: string, pattern: RegExp): number => text.match(pattern)?.length ?? 0

const referencesIn = (text: string): ReadonlySet<FigureId | 'm1' | 'person'> =>
  new Set([...text.matchAll(REFERENCE)].map((match) => match[1] as FigureId | 'm1' | 'person'))
