/**
 * Erasing her account from the phone (`OP-PRV-008`, HU-SP-035, TECH-398): the pure half.
 *
 * **Immediate, and asked twice.** The screen says what goes and what stays, a sheet asks
 * once more, and the request erases at once: there is no grace period to undo it in.
 *
 * **The phone forgets only after the server has erased.** It does not sign out first:
 * the erasure closes every session and access of hers, so a revocation would only fail.
 * A refusal — she owns a gym, or works at Allfit — leaves the phone exactly as it was.
 *
 * **A press nobody answered is retried with the same command**, as every command here
 * is. The answer that can be lost is the one that erased, though, and then the retry is
 * refused as signed out, because the erasure closed the session it came with. That
 * refusal, after a lost answer, is taken as the erasure it most likely was.
 */

import type { AllfitV1Schemas } from '@allfitone/contracts'
import type { CommandHeaders } from '@allfitone/contracts/commands'

import type { Dictionary } from '../i18n'
import { ApiError, type ApiFailure } from './api-error'
import { subscriptionOf, type ProStatus, type ProStore } from './pro'

export type AccountErasure = AllfitV1Schemas['AccountErasure']

export type ErasureRefusal = 'owns-organization' | 'platform-role'

export type ErasureOutcome =
  /** Erased, and the phone has forgotten her. `keptUntil` is the last day anything is kept. */
  | { readonly state: 'erased'; readonly keptUntil: string | undefined; readonly held: boolean }
  /** Most likely erased: the phone has forgotten her, and Welcome says it is not sure. */
  | { readonly state: 'unconfirmed' }
  /** Nothing was erased, and she can do something about why. */
  | { readonly state: 'refused'; readonly reason: ErasureRefusal }
  /** Nothing is known to have happened; pressing again retries the same command. */
  | { readonly state: 'failed' }

export interface ErasureTransport {
  erase(command: CommandHeaders): Promise<AccountErasure>
}

export interface ErasureFlow {
  erase(): Promise<ErasureOutcome>
}

const REFUSALS: Partial<Record<ApiFailure, ErasureRefusal>> = {
  'account-owns-organization': 'owns-organization',
  'account-has-platform-role': 'platform-role',
}

export function createErasureFlow(dependencies: {
  readonly transport: ErasureTransport
  readonly newCommand: () => CommandHeaders
  /** What the phone holds of her: the session, her preferences, her session copies. */
  readonly forgetThisPhone: () => Promise<void>
}): ErasureFlow {
  let unanswered: CommandHeaders | undefined

  // The account is gone whatever the phone does next; a token left behind opens nothing.
  const forget = () => dependencies.forgetThisPhone().catch(() => undefined)

  return {
    async erase() {
      const retrying = unanswered !== undefined
      const command = unanswered ?? dependencies.newCommand()
      unanswered = command
      try {
        const erasure = await dependencies.transport.erase(command)
        unanswered = undefined
        await forget()
        return erasedOutcome(erasure)
      } catch (cause) {
        const failure = cause instanceof ApiError ? cause.failure : undefined
        const reason = failure === undefined ? undefined : REFUSALS[failure]
        if (reason) {
          unanswered = undefined
          return { state: 'refused', reason }
        }
        if (retrying && failure === 'unauthenticated') {
          unanswered = undefined
          await forget()
          return { state: 'unconfirmed' }
        }
        return { state: 'failed' }
      }
    },
  }
}

function erasedOutcome(erasure: AccountErasure): ErasureOutcome {
  const kept = erasure.categories.flatMap((entry) =>
    entry.retained_until ? [entry.retained_until] : [],
  )
  return {
    state: 'erased',
    keptUntil: kept.sort()[kept.length - 1],
    held: erasure.categories.some((entry) => entry.status === 'suspended'),
  }
}

export type StoreWarning =
  | { readonly kind: 'waiting' }
  | { readonly kind: 'none' }
  /** The plan could not be read, so the screen warns without naming a store. */
  | { readonly kind: 'unknown' }
  /** `here`: the store this phone can open; the other one is cancelled on its own device. */
  | { readonly kind: 'charging'; readonly store: ProStore; readonly here: boolean }

/** Deleting the account cancels nothing in a store, so a renewing Pro is said first. */
export function storeWarning(
  plan: ProStatus | null | undefined,
  phoneStore: ProStore,
): StoreWarning {
  if (plan === undefined) return { kind: 'waiting' }
  if (plan === null) return { kind: 'unknown' }
  const subscription = subscriptionOf(plan)
  if (!subscription?.auto_renews) return { kind: 'none' }
  return { kind: 'charging', store: subscription.store, here: subscription.store === phoneStore }
}

/** The outcome as Welcome receives it: route params are strings. */
export interface ErasedParams {
  readonly erased?: string | undefined
  readonly keptUntil?: string | undefined
}

export function erasedParams(outcome: ErasureOutcome): ErasedParams {
  if (outcome.state === 'unconfirmed') return { erased: 'unconfirmed' }
  if (outcome.state !== 'erased') return {}
  if (outcome.held) return { erased: 'held' }
  return outcome.keptUntil ? { erased: 'done', keptUntil: outcome.keptUntil } : { erased: 'done' }
}

/** What Welcome says after an erasure; nothing when it did not come from one. */
export function erasedNotice(
  params: ErasedParams,
  text: Dictionary,
): { readonly title: string; readonly message: string } | undefined {
  const words = text.erasure.done
  if (params.erased === 'unconfirmed') return { title: words.title, message: words.unconfirmed }
  if (params.erased === 'held') return { title: words.title, message: words.held }
  if (params.erased !== 'done') return undefined
  if (!params.keptUntil) return { title: words.title, message: words.closed }
  const day = new Date(params.keptUntil)
  const month = text.common.months[day.getMonth()] ?? ''
  return {
    title: words.title,
    message: words.kept(text.common.date(day.getDate(), month, day.getFullYear())),
  }
}
