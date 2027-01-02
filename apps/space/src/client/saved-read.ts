/**
 * Something the server knows about the exercises of a session, read again each time the
 * list it holds is another one.
 *
 * An exercise added while training is on the phone alone until the next save, so what the
 * session read as it opened says nothing of it: «Anterior» stayed at «—» until somebody
 * closed the session and opened it again. The screen calls `saved` whenever a save lands.
 * A set ticked meanwhile does not drop the answer, and one for an older list is not used.
 */
export interface SavedRead {
  /** The list now on the server, by any text that changes with it; empty asks nothing. */
  saved(list: string): void
  /** Leaving the screen: an answer on its way is not used. */
  stop(): void
}

export function createSavedRead<T>(read: () => Promise<T>, apply: (value: T) => void): SavedRead {
  let asked: string | undefined
  let stopped = false
  return {
    saved(list) {
      if (stopped || list === '' || list === asked) return
      asked = list
      read().then(
        (value) => {
          if (!stopped && asked === list) apply(value)
        },
        () => {
          // Asked again with the next save.
          if (asked === list) asked = undefined
        },
      )
    },
    stop() {
      stopped = true
    },
  }
}
