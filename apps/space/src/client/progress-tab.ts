/**
 * What the Progreso tab says that no other screen computes: the weight in one line, and
 * the small line drawn beside it.
 *
 * The tab is a summary of screens that already exist — the period analysis, the body,
 * the history — so nearly everything it shows is read with their own functions. These
 * two are the exception, because the body screen draws the weight as a whole card with
 * its range and its axis, and here it is one row that opens that card.
 *
 * **It says the same change the body screen opens on.** Both read the last three
 * months; a row that said «−1,2 kg» above a card that says «−0,8 kg» would be two
 * answers to one question.
 */

import type { Dictionary, Locale } from '../i18n'
import { massLabel, type MassUnit } from '../units/units'
import { latestOf, massTenths, seriesOf, shortDay, tenths, type BodyRecord } from './body'

/** The range the body screen opens on. */
const MONTHS = 3
/** Room for the line's round ends and its last dot inside the box. */
const INSET = 6

export interface TrendPoint {
  /** 0 at the first reading drawn and 1 at the last. */
  readonly at: number
  readonly value: number
}

export interface WeightSummary {
  readonly figure: string
  readonly line: string
  /** False with a single reading: the line then says when it was taken, not a change. */
  readonly moved: boolean
  readonly trend: readonly TrendPoint[]
}

const dayNumber = (iso: string): number => {
  const [year = 1970, month = 1, day = 1] = iso.split('-').map(Number)
  return Date.UTC(year, month - 1, day) / 86_400_000
}

/** Her latest weight and how it moved over the last three months; undefined with none. */
export function weightSummary(
  records: readonly BodyRecord[],
  today: string,
  unit: MassUnit,
  locale: Locale,
  text: Dictionary,
): WeightSummary | undefined {
  const latest = latestOf(records, 'body_weight')
  if (!latest) return undefined
  const words = text.progress.body
  const series = seriesOf(records, 'body_weight', MONTHS, today)
  const first = series[0]
  const last = series.at(-1)
  const figure = tenths(massTenths(latest.value, unit), locale)
  // Spread over its own days, not the three months: a line this small has no axis to read.
  const span =
    first && last ? Math.max(1, dayNumber(last.measured_on) - dayNumber(first.measured_on)) : 1
  const trend = series.map((point) => ({
    at:
      first && series.length > 1
        ? (dayNumber(point.measured_on) - dayNumber(first.measured_on)) / span
        : 1,
    value: point.value,
  }))
  if (!first || series.length < 2) {
    return {
      figure,
      line: words.recordedOn(shortDay(latest.measured_on, text)),
      moved: false,
      trend,
    }
  }
  const change = Math.round((latest.value - first.value) * 10) / 10
  const sign = change > 0 ? '+' : change < 0 ? '−' : ''
  return {
    figure,
    line: words.changeSince(
      `${sign}${massLabel(Math.abs(change), unit, locale)}`,
      shortDay(first.measured_on, text),
    ),
    moved: true,
    trend,
  }
}

/** The path of a small trend line inside its box, and where its last reading sits. */
export function trendLine(
  points: readonly TrendPoint[],
  width: number,
  height: number,
): { readonly path: string; readonly last: readonly [number, number] | undefined } {
  const values = points.map((point) => point.value)
  const low = Math.min(...values)
  const span = Math.max(...values) - low
  const placed = points.map(
    (point) =>
      [
        INSET + point.at * (width - INSET * 2),
        // A series that never moved has no top or bottom: it runs through the middle.
        span === 0 ? height / 2 : INSET + (1 - (point.value - low) / span) * (height - INSET * 2),
      ] as const,
  )
  return {
    path:
      placed.length < 2
        ? ''
        : placed
            .map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`)
            .join(' '),
    last: placed.at(-1),
  }
}
