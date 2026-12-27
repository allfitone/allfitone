/**
 * The one line Inicio says about today's food.
 *
 * It is Comida's energy card in a row, and it must never say something Comida does
 * not: the figure and its sentence come from the same functions that card uses, so a
 * range counts down to its minimum here too (TECH-379), and a day past its maximum
 * says so. Without a goal there is nothing to count down to, so the figure is what she
 * ate and the row invites her to set one.
 */

import { intlLocale, textFor, type Locale } from '../i18n'
import { rangeCardCopy, rangeProgress, remainingFor, type GoalTarget } from './nutrition'

export interface HomeFood {
  /** Kilocalories, grouped as the locale groups them. */
  readonly figure: string
  readonly line: string
  /** How much of the ring is drawn, from 0 to 1; null when there is no goal to draw. */
  readonly share: number | null
  /** Past the top of a range: the ring is drawn as a warning. */
  readonly over: boolean
  readonly setGoal: boolean
}

export function homeFood(goal: GoalTarget | undefined, eaten: number, locale: Locale): HomeFood {
  const text = textFor(locale)
  const figure = (value: number) => Math.round(value).toLocaleString(intlLocale(locale))

  if (!goal) {
    return {
      figure: figure(eaten),
      line: text.training.today.food.today,
      share: null,
      over: false,
      setGoal: true,
    }
  }

  const range = rangeProgress(goal, eaten)
  if (range) {
    const copy = rangeCardCopy(goal, eaten, range, locale)
    return {
      figure: copy.figure,
      line: copy.line,
      share: range.state === 'below' ? remainingFor(goal, eaten).share : 1,
      over: copy.over,
      setGoal: false,
    }
  }

  const remaining = remainingFor(goal, eaten)
  return {
    figure: figure(remaining.left),
    line: text.nutrition.food.leftToday,
    share: remaining.share,
    over: false,
    setGoal: false,
  }
}
