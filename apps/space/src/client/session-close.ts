/**
 * Ending a session when the answer may get lost (TECH-424).
 *
 * The server closes it and the answer never reaches the phone. From then on every retry
 * was refused, because the session was no longer open, and she read that it could not be
 * closed while it was already saved. So a failure is not the last word: what the server
 * holds is.
 */

/** The two ways a session ends, as the server names them. */
export type Ending = 'completed' | 'abandoned'

const isEnding = (status: string | undefined): status is Ending =>
  status === 'completed' || status === 'abandoned'

/** Answers how the session ended, which is not always how it was asked to. */
export async function closeSession(
  asked: Ending,
  close: () => Promise<void>,
  readStatus: () => Promise<string>,
): Promise<Ending> {
  try {
    await close()
    return asked
  } catch (cause) {
    const status = await readStatus().catch(() => undefined)
    if (isEnding(status)) return status
    throw cause
  }
}
