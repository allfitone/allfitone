/**
 * The training experience screen, minus the rendering.
 *
 * Everything decidable lives here rather than in `app/`, because `bun test src` is
 * the only glob this workspace runs and no component renderer is installed: what
 * stays in a screen file cannot be checked at all. `sex-form.ts` and `goal-form.ts`
 * made the same split for the same reason.
 *
 * **Three levels, and never `beginner`, `intermediate`, `advanced`.** HU-SP-012 asks
 * for simple terms, and the reason is behavioural rather than stylistic: "advanced"
 * makes people underrate themselves, pick below their real level, and get a plan that
 * bores them until they leave. So the words carry no rank and the order carries all of
 * it: three cards, least to most, without hanging a gym label on anybody.
 *
 * **The chosen card says what changes.** A level that only highlights itself asks
 * someone to guess what they are choosing; naming the consequence is what lets them
 * choose honestly instead of modestly. That is also why the footer notice is fixed
 * rather than revealed: the loads move from the first week either way, and someone
 * who fears being mislabelled needs to read that before they answer, not after.
 *
 * **Re-tapping the chosen level does not clear it.** "No level" is not an answer this
 * screen offers — unlike the biological sex, where declining is a real answer with its
 * own meaning. Nothing arrives selected, though: a default would write a declaration
 * nobody made, which is the rule `sex-form.ts` states in full.
 *
 * **La consecuencia dice el volumen y nada más.** Decía también cuánta explicación
 * llevaría cada ejercicio y que habría progresiones desde la primera semana, y ninguna
 * de las dos cosas está automatizada: eran promesas que el producto todavía no cumple,
 * escritas donde alguien las lee para decidir. Se quitaron el 22 de septiembre de 2026.
 *
 * El volumen que queda —poco, medio, alto— y los cortes de tiempo **tampoco están
 * validados** por nadie que programe entrenamiento, y ninguna pieza de `planning`
 * consume todavía el nivel. Están anotados como pendientes de confirmar en
 * `allfitone-docs`, que es donde vive una afirmación de producto.
 */

import type { Dictionary } from '../i18n'

/** The three simple terms of HU-SP-012 criterion 2, least to most. */
export const TRAINING_EXPERIENCE = ['starting', 'some_practice', 'experienced'] as const

export type TrainingExperience = (typeof TRAINING_EXPERIENCE)[number]

/**
 * What the chosen card promises. Split into three parts so the screen can emphasise
 * the part that carries the information without parsing a string in the view.
 *
 * **En infinitivo y no en primera persona del plural.** «Empezaremos» es una promesa
 * que hace alguien, y aquí no hay nadie prometiendo: es la etiqueta de lo que esa
 * parada significa, leída mientras se compara con las otras dos. «Empezar con volumen
 * medio» se lee como lo que es —una opción— y no como una frase que ya te incluye.
 */
export interface LevelOutcome {
  readonly before: string
  readonly emphasis: string
  readonly after: string
}

export interface LevelDefinition {
  readonly level: TrainingExperience
  readonly name: string
  readonly description: string
  readonly outcome: LevelOutcome
}

type ExperienceText = Dictionary['fitness']['experience']

/** The three levels in the words of `text`, least to most. */
export function experienceLevels(text: ExperienceText): readonly LevelDefinition[] {
  return TRAINING_EXPERIENCE.map((level) => ({ level, ...text.levels[level] }))
}

/** The definition of a level, or undefined for a code this version cannot draw. */
export function levelDefinition(
  level: TrainingExperience,
  text: ExperienceText,
): LevelDefinition | undefined {
  return experienceLevels(text).find((entry) => entry.level === level)
}

/**
 * Choosing a level. Exclusive in one direction only: tapping the one already chosen
 * leaves it chosen, because unchoosing would produce a state this screen has no
 * answer for.
 */
export function chooseLevel(
  current: TrainingExperience | undefined,
  level: TrainingExperience,
): TrainingExperience {
  return level === current ? current : level
}

/** One level and whether it is the answer, which is all a card needs to draw itself. */
export interface LevelChoice {
  readonly entry: LevelDefinition
  readonly chosen: boolean
}

export function experienceChoices(
  chosen: TrainingExperience | undefined,
  text: ExperienceText,
): readonly LevelChoice[] {
  return experienceLevels(text).map((entry) => ({ entry, chosen: entry.level === chosen }))
}

/** Whether the answer read back from the server is one this version can draw. */
export function readLevel(value: string | null | undefined): TrainingExperience | undefined {
  if (!value) return undefined
  return TRAINING_EXPERIENCE.find((level) => level === value)
}

export interface ExperienceSubmission {
  /** Undefined is nothing chosen yet, which is not an answer. */
  level: TrainingExperience | undefined
  submitting: boolean
  sessionExpired: boolean
}

export function canSubmitExperience({
  level,
  submitting,
  sessionExpired,
}: ExperienceSubmission): boolean {
  if (submitting || sessionExpired) return false
  return level !== undefined
}
