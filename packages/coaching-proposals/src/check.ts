/**
 * What a draft must hold before anybody reads it (ADR-057, decision 9).
 *
 * The prompt asks for all of it and none is left to the prompt. Each problem is a closed
 * code: the model gets the codes to correct its draft once, and nothing else is logged,
 * because the words that broke a rule may be about a person.
 */

import { z } from 'zod'

import { problemWith, type Change } from './changes.js'
import { wantsForPerson, type Material, type Prepared } from './document.js'
import {
  REFERENCE,
  type Counted,
  type Figure,
  type FigureId,
  type Figures,
  type Ledger,
} from './figures.js'

const ANSWER = z.object({
  changes: z.array(z.string()),
  message: z.string(),
  for_person: z.string().nullable(),
})

export interface Answer {
  readonly changes: readonly string[]
  readonly message: string
  readonly for_person?: string | null | undefined
}

/** The shape asked for: who has no text to write is not offered the place for one. */
export const answerFor = (material: Material): z.ZodType<Answer> =>
  wantsForPerson(material, true) ? ANSWER : ANSWER.omit({ for_person: true })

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
  'decision-told': 'for_person cites an earlier proposal: that is between you and the professional',
  reproach:
    'a text reproaches an earlier decision: do not say that somebody rejected it, left it unanswered or that nothing changed',
  'person-in-second-person': '{person} is only for message, and only when a professional reads it',
  'number-written':
    'a text writes a number, in digits or in words, instead of citing its reference',
  'figures-crossed':
    'a text calls a figure what it is not, or sets side by side two that count different things, or gives a date the value of another: read their labels again',
  'bare-count':
    'a text gives a count without its noun: write sessions, weeks, days, sets or repetitions, in its language, after the reference',
  proportion: 'a text states a proportion',
  markup: 'a text has markup, a list or a link',
  medical: 'a text reads as medical, or speaks of supplements or body weight',
  'gender-marker':
    'a text assumes a gender or dodges it with x, @, a slash or «o»: use words that need none',
  voseo: 'a text says «vos»: use the forms of «tú», such as «llevas» and «tienes»',
  language: 'a text is not in the language asked for',
} as const
export type Problem = keyof typeof PROBLEMS

const MARKUP = /https?:\/\/|www\.|[*#`<>]|^\s*[-•]\s/im
const PROPORTION =
  /%|por ciento|percent|\bdobl|duplic|tripl|\bla mitad\b|\bhalf\b|\bdoubl|\btwice as\b|\bun tercio\b|\ba third\b/i
const MEDICAL =
  /diagn[oó]s|trastorno|disorder|enfermedad|disease|illness|patolog|s[ií]ntoma|symptom|lesi[oó]n|lesiona|injur|m[eé]dic[oa]s?\b|medical|doctor|medicament|medication|f[aá]rmac|suplement|supplement|creatin|tendinitis|hernia|peso corporal|body ?weight|adelgaz|bajar de peso|perder peso|los(?:e|ing) weight/i
/** What was decided is theirs: it may explain a choice and is never held against them. */
const REPROACH =
  /rechaz|sin respuesta|sin resultado|no respond|no contest|no (?:ha )?cambi(?:ó|ado) nada|reject|unanswered|did(?: not|n.t) (?:answer|reply)|nothing (?:has )?changed/i
const GENDER_MARKER =
  /\p{L}{2,}(?:[@]\p{L}*|(?:ad|id|st|nt|r)xs?(?!\p{L})|\/(?:as?|os?)(?!\p{L})|\((?:as?|os?)\))|(?<!\p{L})(\p{L}{2,})[oa] [ou] \1[oa](?!\p{L})/iu
// «Un», «una» and «one» are articles too. By language: «once» and «ten» are words in the other.
// «A week or two» is a way to say «some», not a figure.
const IDIOM =
  /(?<!\p{L})(?:(?:an?|another|next|one) (?:\p{L}+ )?or two|un[ao]? (?:\p{L}+ )?o dos)(?!\p{L})/giu
const NUMBER_WORD = {
  es: /(?<!\p{L})(?:dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|quince|veinte)(?!\p{L})/iu,
  en: /(?<!\p{L})(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)(?!\p{L})/iu,
}
const SELF_GENDERED =
  /(?<!\p{L})(?:estás|estés|sientas|sientes)(?: \p{L}+)? (?:list[oa]|\p{L}+[ai]d[oa])(?!\p{L})/iu
const ENGLISH_NOUN = /(?<!\p{L})(?:sessions?|weeks?|days?|reps? out of|workouts?)(?!\p{L})/iu
const VOSEO =
  /(?<!\p{L})(?:vos|sos|llevás|tenés|podés|hacés|querés|completás|venís|seguís|estás vos|sentís|mantenés|bajás|subís|volvés)(?!\p{L})/iu
const NOUNS: readonly (readonly [Counted, RegExp])[] = [
  ['sessions', /^(?:sesi|session|entren|workout)/i],
  ['weeks', /^(?:semana|week)/i],
  ['days', /^(?:d[ií]a|day)/i],
  ['reps', /^(?:rep)/i],
  ['sets', /^(?:serie|set)/i],
]
/** `{q1} sesiones` or `{q1} de las {q2} sesiones`: a figure, and what the text sets it beside. */
const BESIDE = /\{(q\d+)\}(?: \p{L}+)?(?: del?| of| out of)(?: las| los| the)? \{(q\d+)\}/gu
const SENTENCE = /(?<=[.;!?])\s+/
const NAMED = /\{(q\d+)\} (?:planned |planeadas )?(\p{L}+)/gu
const COMMON = {
  es: /(?<!\p{L})(?:que|con|esta|de|tu|su|en|el|la|las|los|para|por)(?!\p{L})/giu,
  en: /(?<!\p{L})(?:the|with|this|of|your|their|and|to|for|in|is|on)(?!\p{L})/giu,
}

const tidy = (text: string): string => text.replace(/\s+/g, ' ').trim()

export type Checked =
  | { readonly draft: Draft; readonly problems: readonly [] }
  | {
      readonly draft: null
      readonly problems: readonly Problem[]
      /** For the model alone: they quote its own words, so they never reach a log. */
      readonly corrections: readonly string[]
    }

export function check(answer: Answer, prepared: Prepared): Checked {
  const { material, offered, ledger, decided } = prepared
  const problems = new Set<Problem>()
  const quoted = new Set<string>()
  const chosen = answer.changes.flatMap((id) => offered.get(id) ?? [])
  if (chosen.length !== answer.changes.length) problems.add('unknown-change')
  const changes = chosen.map(({ kind, to }) => ({ kind, to }))
  if (changes.length > 0 && material.situation && problemWith(changes, material.situation)) {
    problems.add('changes-do-not-fit')
  }

  const message = tidy(answer.message)
  const forPerson = typeof answer.for_person === 'string' ? tidy(answer.for_person) : null
  const needed = wantsForPerson(material, chosen.length > 0)
  if (needed && forPerson === null) problems.add('for-person-missing')
  if (!needed && forPerson !== null) problems.add('for-person-unexpected')
  if (message === '' || forPerson === '') problems.add('empty')
  if (message.length > MESSAGE_AT_MOST || (forPerson?.length ?? 0) > FOR_PERSON_AT_MOST) {
    problems.add('too-long')
  }

  const cited = referencesIn(message)
  const toPerson = referencesIn(forPerson ?? '')
  const all = new Set([...cited, ...toPerson])
  if (chosen.some((change) => !cited.has(change.figure))) problems.add('change-not-said')
  const figures = ledger.figures
  for (const id of all) {
    const known =
      id === 'person' || (id === 'm1' ? material.movement !== null : Object.hasOwn(figures, id))
    if (!known) problems.add('unknown-reference')
  }
  if (decided.some((id) => toPerson.has(id))) problems.add('decision-told')
  if (crossed(message, ledger) || crossed(forPerson ?? '', ledger)) problems.add('figures-crossed')
  if (countsAlone(message, figures) || countsAlone(forPerson ?? '', figures)) {
    problems.add('bare-count')
  }
  const discarded = [...offered.values()].filter((change) => !chosen.includes(change))
  if (discarded.some((change) => all.has(change.figure))) problems.add('other-change-said')
  if (toPerson.has('person') || (material.recipient === 'self' && cited.has('person'))) {
    problems.add('person-in-second-person')
  }

  for (const written of [answer.message, answer.for_person ?? '']) {
    const words = written.replace(REFERENCE, ' ')
    const number =
      /[\d{}]+/.exec(words) ?? NUMBER_WORD[material.language].exec(words.replace(IDIOM, ' '))
    if (number) {
      problems.add('number-written')
      quoted.add(number[0])
    }
    if (PROPORTION.test(words)) problems.add('proportion')
    if (MARKUP.test(words)) problems.add('markup')
    if (REPROACH.test(words)) problems.add('reproach')
    if (GENDER_MARKER.test(words) || SELF_GENDERED.test(words)) problems.add('gender-marker')
    if (material.language === 'es' && VOSEO.test(words)) problems.add('voseo')
    if (MEDICAL.test(words)) problems.add('medical')
    const other = material.language === 'es' ? 'en' : 'es'
    if (
      matches(words, COMMON[other]) > matches(words, COMMON[material.language]) ||
      (material.language === 'es' && ENGLISH_NOUN.test(words))
    ) {
      problems.add('language')
    }
  }

  return problems.size > 0
    ? {
        draft: null,
        problems: [...problems],
        corrections: [...problems].map((code) =>
          code === 'number-written'
            ? `${PROBLEMS[code]}: remove ${[...quoted].map((word) => `«${word}»`).join(', ')}`
            : PROBLEMS[code],
        ),
      }
    : { draft: { changes, message, forPerson }, problems: [] }
}

/** What a figure counts or measures, as one word to compare. */
function measured(figures: Figures, id: string | undefined): string | null {
  const figure = figures[id as FigureId] as Figure | undefined
  if (!figure) return null
  return figure.kind === 'count' ? figure.of : figure.kind
}

function crossed(text: string, ledger: Ledger): boolean {
  const { figures } = ledger
  for (const [, one, other] of text.matchAll(BESIDE)) {
    const pair = [measured(figures, one), measured(figures, other)]
    // A date never belongs to another: «el 15 del 16».
    if (pair[0] === 'date' && pair[1] === 'date') return true
    // «4 sets of 8 reps» is the one pair of two kinds that says something.
    if (pair[0] !== pair[1] && pair.join() !== 'sets,reps') return true
  }
  for (const [, id, word = ''] of text.matchAll(NAMED)) {
    const noun = NOUNS.find(([, pattern]) => pattern.test(word))?.[0]
    if (noun && measured(figures, id) !== noun) return true
  }
  return text.split(SENTENCE).some((sentence) => wrongDay(sentence, ledger))
}

/** «El 20 de diciembre, con 146 g», when those grams are of the 19th. */
function wrongDay(sentence: string, ledger: Ledger): boolean {
  const ids = [...referencesIn(sentence)]
  const dates = ids.filter((id) => measured(ledger.figures, id) === 'date')
  return (
    dates.length === 1 &&
    ids.some((id) => {
      const day = ledger.dayOf(id)
      return day !== undefined && day !== dates[0] && measured(ledger.figures, id) === 'nutrient'
    })
  )
}

/** «Te quedan {q3}.»: three of what? A sentence that names the kind anywhere has said it. */
const countsAlone = (text: string, figures: Figures): boolean =>
  text.split(SENTENCE).some((sentence) =>
    [...sentence.matchAll(/\{(q\d+)\}(?=\s*(?:[.,;:!?)—]|$|ago(?!\p{L})))/gu)].some(([, id]) => {
      const kind = measured(figures, id)
      const noun = NOUNS.find(([named]) => named === kind)?.[1]
      return noun !== undefined && !sentence.split(/[^\p{L}]+/u).some((word) => noun.test(word))
    }),
  )

const matches = (text: string, pattern: RegExp): number => text.match(pattern)?.length ?? 0

const referencesIn = (text: string): ReadonlySet<FigureId | 'm1' | 'person'> =>
  new Set([...text.matchAll(REFERENCE)].map((match) => match[1] as FigureId | 'm1' | 'person'))
