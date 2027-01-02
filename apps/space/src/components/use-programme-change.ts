/**
 * Starting a programme while another of her own is running: the question and its answer.
 *
 * Two screens start one — the programme she opens (TECH-428) and the one she has just
 * written (TECH-429) — and both must ask the same thing in the same order. The screen
 * says how it starts and how it says that it could not; when to ask lives here.
 *
 * **The plan refusing is answered with the question too.** Her list may be old, and being
 * told about Pro is no answer for somebody who wants to change.
 */

import { semanticMotion } from '@allfitone/react-native/tokens'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { isProgrammeLimit, programmeInTheWay } from '../client/programme-change'
import type { MyProgram } from '../client/programs'
import { createSpaceProgramFlow } from '../client/programs-transport'
import { refusedFeature } from './upgrade-sheet'

/** Until the sheet has left: iOS leaves a closing modal over the one that follows it. */
const SHEET_LEAVES_MS = semanticMotion.exit.duration + 60

export interface ProgrammeChange {
  /** Her programmes; undefined until read. */
  readonly mine: readonly MyProgram[] | undefined
  /** Whether the question is open. */
  readonly asking: boolean
  /** The one it is about; it outlives `asking` while the sheet leaves, so it closes whole. */
  readonly leaving: MyProgram | undefined
  readonly busy: boolean
  /** Starts it, asking first when one of hers is running. */
  readonly ask: () => Promise<void>
  /** Her answer: in place of the one named, or beside it. */
  readonly answer: (replaced: MyProgram | undefined) => void
  readonly cancel: () => void
}

export function useProgrammeChange({
  start,
  failed,
}: {
  /** Starts it and leaves the screen; what it throws is either asked about or `failed`. */
  readonly start: (replaced: MyProgram | undefined) => Promise<void>
  readonly failed: (cause: unknown) => void
}): ProgrammeChange {
  const flow = useMemo(() => createSpaceProgramFlow(), [])
  const [mine, setMine] = useState<readonly MyProgram[] | undefined>(undefined)
  const [leaving, setLeaving] = useState<MyProgram | undefined>(undefined)
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const closing = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const open = (other: MyProgram) => {
    clearTimeout(closing.current)
    setLeaving(other)
    setAsking(true)
  }

  const close = (then?: () => void) => {
    setAsking(false)
    closing.current = setTimeout(() => {
      setLeaving(undefined)
      then?.()
    }, SHEET_LEAVES_MS)
  }

  const read = useCallback(async (): Promise<readonly MyProgram[]> => {
    const list = await flow.readMyPrograms().catch(() => undefined)
    if (list) setMine(list)
    return list ?? []
  }, [flow])

  useEffect(() => void read(), [read])

  const run = async (replaced?: MyProgram) => {
    setBusy(true)
    try {
      await start(replaced)
    } catch (cause: unknown) {
      const limited = isProgrammeLimit(refusedFeature(cause))
      const other = limited ? programmeInTheWay(await read()) : undefined
      if (other) open(other)
      else failed(cause)
    } finally {
      setBusy(false)
    }
  }

  return {
    mine,
    asking,
    leaving,
    busy,
    ask: async () => {
      setBusy(true)
      const other = programmeInTheWay(mine ?? (await read()))
      if (!other) return run()
      setBusy(false)
      open(other)
    },
    answer: (replaced) => close(() => void run(replaced)),
    cancel: () => close(),
  }
}
