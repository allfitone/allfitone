/**
 * One item handed from a meal to the item's own screen and back (R-F4, R-A3), and the
 * search that adds a food to that meal or changes one of its foods (TECH-425).
 *
 * The item is edited on a screen of its own, not in a sheet: a sheet lifted by the
 * keyboard stayed afloat on device. The meal keeps its items; this carries one across and
 * its outcome back, taken once when the meal is in view again, as the saved meal is
 * handed to the diary.
 *
 * Editing keeps every change as it happens, so leaving by the back gesture loses nothing.
 * A food picked from the search joins the meal only when the person says so, and the one
 * it would replace stays as it is until then: going back is how a change is cancelled.
 */

import { replacedBy, type CaptureItem } from './capture'
import type { GoalTarget, MealType } from './nutrition'

export interface FoodSearch {
  readonly targets: readonly GoalTarget[]
  readonly mealType: MealType
  /** The item whose food is being changed; without one, a food is being added. */
  readonly changing?: CaptureItem | undefined
}

export interface OpenedItem extends FoodSearch {
  readonly item: CaptureItem
  /** `edit` an item of the meal, or `add` a food picked from the search. */
  readonly mode: 'edit' | 'add'
  /** Opened over the search screen, which closes with it once the food is chosen. */
  readonly overSearch?: boolean
}

export type ItemOutcome =
  | { readonly kind: 'kept'; readonly item: CaptureItem }
  | { readonly kind: 'added'; readonly item: CaptureItem }
  | { readonly kind: 'removed'; readonly key: string }

let opened: OpenedItem | null = null
let search: FoodSearch | null = null
let outcome: ItemOutcome | null = null

const asItIs = ({ changing }: FoodSearch): ItemOutcome | null =>
  changing ? { kind: 'kept', item: changing } : null

export function openItem(item: OpenedItem): void {
  opened = item
  outcome = asItIs(item)
}

export function openFoodSearch(next: FoodSearch): void {
  search = next
  outcome = asItIs(next)
}

/** What the item screen shows; read, not taken, since the screen renders more than once. */
export const openedItem = (): OpenedItem | null => opened
export const openedSearch = (): FoodSearch | null => search

/** A change while editing; one to a food not yet added is the screen's alone. */
export function keepItem(item: CaptureItem): void {
  if (opened?.mode === 'edit') outcome = { kind: 'kept', item }
}

/** A food chosen on purpose: it joins the meal, or takes the place of the one it changes. */
export function chooseFood(chosen: CaptureItem, { changing }: FoodSearch): void {
  outcome = changing
    ? { kind: 'kept', item: replacedBy(changing, chosen) }
    : { kind: 'added', item: chosen }
}

export function removeItem({ key }: CaptureItem): void {
  outcome = { kind: 'removed', key }
}

export function takeItemOutcome(): ItemOutcome | null {
  const taken = outcome
  outcome = null
  return taken
}
