/**
 * The figures a text may show, each behind a reference such as `{q3}`.
 *
 * The model never writes a number: it cites one it was given, and whoever shows the text
 * paints it, in the reader's language and unit (ADR-057, decision 7). So a figure cannot
 * be invented, and a load is never frozen in a unit its reader does not use.
 */

export type Language = 'es' | 'en'

export type Figure =
  | { readonly kind: 'count'; readonly value: number }
  | { readonly kind: 'load'; readonly value: number; readonly unit: 'kg' | 'lb' }
  | { readonly kind: 'date'; readonly value: string }

export type FigureId = `q${number}`
export type Figures = Readonly<Record<FigureId, Figure>>

export const count = (value: number): Figure => ({ kind: 'count', value })
export const load = (value: number, unit: 'kg' | 'lb'): Figure => ({ kind: 'load', value, unit })
export const date = (value: string): Figure => ({ kind: 'date', value })

/** Hands out references as a conversation shows figures; it only ever grows. */
export class Ledger {
  readonly #figures: Record<FigureId, Figure> = {}
  #next = 1

  add(figure: Figure): FigureId {
    const id: FigureId = `q${String(this.#next++) as `${number}`}`
    this.#figures[id] = figure
    return id
  }

  /** How the model reads it: the reference, then what stands behind it. */
  show(figure: Figure): string {
    return `{${this.add(figure)}} = ${plain(figure)}`
  }

  get figures(): Figures {
    return { ...this.#figures }
  }
}

const plain = (figure: Figure): string =>
  figure.kind === 'load' ? `${String(figure.value)} ${figure.unit}` : String(figure.value)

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
  return figure.kind === 'load' ? `${written} ${figure.unit}` : written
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
