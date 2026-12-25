/**
 * When a list that loads on its own may say it is empty.
 *
 * Entrenamiento started its routines as `[]`, so «No hay rutinas aún» showed while they
 * were still on their way and again after the read failed (TECH-395). An empty list is
 * only empty once it has arrived: before that it is unknown, and after a failure it is
 * the failure that has to be said. Kept apart from the screen so that rule is tested.
 */

/** True only for a list that arrived with nothing in it, and is not in a failed state. */
export function knownEmpty(items: readonly unknown[] | undefined, failed: boolean): boolean {
  return !failed && items !== undefined && items.length === 0
}
