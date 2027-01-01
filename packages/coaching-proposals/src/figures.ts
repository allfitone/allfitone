/**
 * The figures a text may show, each behind a reference such as `{q3}`.
 *
 * The model never writes a number: it cites one it was given, and whoever shows the text
 * paints it, in the reader's language and unit (ADR-057, decision 7). So a figure cannot
 * be invented, and a load is never frozen in a unit its reader does not use.
 */

export type Language = 'es' | 'en'

/** What a count counts, so a text cannot set days beside sessions. */
export type Counted = 'sessions' | 'weeks' | 'days' | 'reps' | 'sets' | 'effort'

export type Figure =
  | { readonly kind: 'count'; readonly value: number; readonly of: Counted }
  | { readonly kind: 'load'; readonly value: number; readonly unit: 'kg' | 'lb' }
  | { readonly kind: 'nutrient'; readonly value: number; readonly unit: 'g' | 'kcal' }
  | { readonly kind: 'date'; readonly value: string }

export type FigureId = `q${number}`
export type Figures = Readonly<Record<FigureId, Figure>>

export const count = (value: number, of: Counted): Figure => ({ kind: 'count', value, of })
export const load = (value: number, unit: 'kg' | 'lb'): Figure => ({ kind: 'load', value, unit })
export type LoadUnit = 'kg' | 'lb'
const POUND_IN_KG = 0.45359237
/** The finest a gym loads: past it is only what converting left behind. */
const GRAIN = { kg: 0.25, lb: 0.5 } as const

/** A load kept in kilograms, in the unit it is shown in. */
export function loadIn(kilograms: number, unit: LoadUnit): Figure {
  const value = unit === 'kg' ? kilograms : kilograms / POUND_IN_KG
  return load(Math.round(value / GRAIN[unit]) * GRAIN[unit], unit)
}

export const nutrient = (value: number, unit: 'g' | 'kcal'): Figure => ({
  kind: 'nutrient',
  value,
  unit,
})
export const date = (value: string): Figure => ({ kind: 'date', value })

/** Hands out references as a conversation shows figures; it only ever grows. */
export class Ledger {
  readonly #figures: Record<FigureId, Figure> = {}
  readonly #days = new Map<string, FigureId>()
  #next = 1

  add(figure: Figure): FigureId {
    const id: FigureId = `q${String(this.#next++) as `${number}`}`
    this.#figures[id] = figure
    return id
  }

  /** Remembers that these figures belong to that date, and to no other. */
  bind(day: FigureId, ids: readonly FigureId[]): void {
    for (const id of ids) this.#days.set(id, day)
  }

  /** The date a figure belongs to, when its row had one. */
  dayOf(id: string): FigureId | undefined {
    return this.#days.get(id)
  }

  get figures(): Figures {
    return { ...this.#figures }
  }
}

/** How the model reads it: the reference, then what stands behind it. */
export const shown = (id: FigureId, figure: Figure): string => `{${id}} = ${plain(figure)}`

/** For the model. A count is told apart from its noun, which the app does not paint. */
function plain(figure: Figure): string {
  if (figure.kind === 'date') return figure.value
  if (figure.kind === 'count') return `${String(figure.value)} (counts ${figure.of})`
  return `${String(figure.value)} ${figure.unit}`
}

const LOCALE: Record<Language, string> = { es: 'es-CO', en: 'en-US' }

/** One figure as text. A load keeps its unit here; an app may convert it instead. */
export function paint(figure: Figure, language: Language): string {
  if (figure.kind === 'date') {
    return new Intl.DateTimeFormat(LOCALE[language], {
      day: 'numeric',
      month: 'long',
      timeZone: 'UTC',
    }).format(new Date(`${figure.value}T00:00:00Z`))
  }
  const written = new Intl.NumberFormat(LOCALE[language], { maximumFractionDigits: 2 }).format(
    figure.value,
  )
  return 'unit' in figure ? `${written} ${figure.unit}` : written
}

const COUNTED: readonly string[] = ['sessions', 'weeks', 'days', 'reps', 'sets', 'effort']

function isFigure(kept: unknown): kept is Figure {
  if (typeof kept !== 'object' || kept === null) return false
  const { kind, value, unit, of } = kept as Record<string, unknown>
  if (kind === 'date') return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  if (typeof value !== 'number' || !Number.isFinite(value)) return false
  if (kind === 'count') return typeof of === 'string' && COUNTED.includes(of)
  if (kind === 'load') return unit === 'kg' || unit === 'lb'
  return kind === 'nutrient' && (unit === 'g' || unit === 'kcal')
}

/** Figures read back from where they were kept. What is not a figure is left out. */
export function figuresFrom(kept: unknown): Figures {
  if (typeof kept !== 'object' || kept === null) return {}
  return Object.fromEntries(
    Object.entries(kept).filter(([id, figure]) => /^q[0-9]+$/.test(id) && isFigure(figure)),
  ) as Figures
}

export const REFERENCE = /\{([a-z0-9]+)\}/g

/** The text as a person reads it. A reference nobody knows is left as it is. */
export function render(
  text: string,
  shown: {
    readonly figures: Figures
    readonly language: Language
    readonly movement: string | null
    readonly person: string
  },
): string {
  return text.replace(REFERENCE, (whole, id: string) => {
    if (id === 'm1') return shown.movement ?? whole
    if (id === 'person') return shown.person
    const figure = shown.figures[id as FigureId] as Figure | undefined
    return figure ? paint(figure, shown.language) : whole
  })
}
