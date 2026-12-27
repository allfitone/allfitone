/**
 * The native half of the assistant in Space (OP-ITL-001, 002, 004 to 006, 010 to 012, 016
 * to 020, 024, 028 to 031): the stored session, the bearer header and `expo-crypto`. Split
 * from the rules (`assistant.ts`, `assistant-said.ts`, `assistant-proposals.ts`,
 * `assistant-memory.ts`, `meal-suggestion.ts`) so those files stay loadable by the test
 * runner.
 *
 * Every call makes its own command. Asking for a summary again after a failure must be a
 * new command: the old one answers what it answered, and that was the failure. Asking for
 * a meal again is a new command too, and that is what «another» means.
 */

import { newCommand } from '@allfitone/contracts/commands'
import * as Crypto from 'expo-crypto'

import type {
  AssistantConsent,
  WeeklySummary,
  WeeklySummaryAnswer,
  WeeklySummaryPage,
} from './assistant'
import type { AssistantMemory } from './assistant-memory'
import type {
  AssistantProposalList,
  ConfirmedChange,
  DismissalReason,
  ProfessionalChangeList,
  ProposalState,
} from './assistant-proposals'
import type {
  AssistantLevel,
  AssistantMuteList,
  AssistantNotePage,
  NoteAnswer,
  NoteReaction,
  SignalKind,
} from './assistant-said'
import { authorizedAsk, authorizedGet, authorizedPost, authorizedSend } from './index'
import type { MealSuggestionAnswer, SuggestedMealType } from './meal-suggestion'
import type { NutritionMeal } from './nutrition'
import { authenticated } from './session'
import type { SessionTip, SessionTipContext } from './session-tips'

/** The contract's ceiling per page, and more weeks than a year has. */
const PAGE_SIZE = 50
const MAX_PAGES = 4
/** The notes a screen draws at once; the memory screen reads its own twenty. */
const NOTES_SHOWN = 10

const command = () =>
  newCommand(
    { randomBytes: (length) => Crypto.getRandomValues(new Uint8Array(length)) },
    Date.now(),
  )

export const assistant = {
  consent: () =>
    authenticated((token) =>
      authorizedGet<AssistantConsent>('/space/v1/intelligence/consent', token),
    ),

  give: (version: string) =>
    authenticated((token) =>
      authorizedSend<AssistantConsent>(
        'PUT',
        '/space/v1/intelligence/consent',
        command(),
        { version },
        token,
      ),
    ),

  withdraw: () =>
    authenticated((token) =>
      authorizedPost<AssistantConsent>(
        '/space/v1/intelligence/consent/withdrawal',
        command(),
        undefined,
        token,
      ),
    ),

  summaries: () =>
    authenticated(async (token) => {
      const all: WeeklySummary[] = []
      let cursor: string | null = null
      for (let page = 0; page < MAX_PAGES; page += 1) {
        const path: string =
          cursor === null
            ? `/space/v1/intelligence/weekly-summaries?limit=${String(PAGE_SIZE)}`
            : `/space/v1/intelligence/weekly-summaries?limit=${String(PAGE_SIZE)}&cursor=${encodeURIComponent(cursor)}`
        const found: WeeklySummaryPage = await authorizedGet<WeeklySummaryPage>(path, token)
        all.push(...found.data)
        if (!found.page.has_more || found.page.next_cursor === null) return all
        cursor = found.page.next_cursor
      }
      return all
    }),

  ask: (weekStartsOn: string, timezone: string, language: 'es' | 'en') =>
    authenticated((token) =>
      authorizedAsk<WeeklySummaryAnswer>(
        '/space/v1/intelligence/weekly-summaries',
        command(),
        { week_starts_on: weekStartsOn, timezone, language },
        token,
      ),
    ),

  remove: (weekStartsOn: string) =>
    authenticated((token) =>
      authorizedSend<undefined>(
        'DELETE',
        `/space/v1/intelligence/weekly-summaries/${weekStartsOn}`,
        command(),
        undefined,
        token,
      ),
    ),

  suggestMeal: (mealType: SuggestedMealType, timezone: string, language: 'es' | 'en') =>
    authenticated((token) =>
      authorizedAsk<MealSuggestionAnswer>(
        '/space/v1/intelligence/meal-suggestions',
        command(),
        { timezone, language, meal_type: mealType },
        token,
      ),
    ),

  /** The suggestion becomes a meal of hers; the device says only where it is. */
  addSuggestedMeal: (suggestionId: string, timezone: string) =>
    authenticated((token) =>
      authorizedPost<NutritionMeal>(
        `/space/v1/intelligence/meal-suggestions/${suggestionId}/meal`,
        command(),
        { timezone },
        token,
      ),
    ),

  /** Her latest notes, the newest first: one page is what a screen shows. */
  notes: (limit = NOTES_SHOWN) =>
    authenticated((token) =>
      authorizedGet<AssistantNotePage>(
        `/space/v1/intelligence/notes?limit=${String(limit)}`,
        token,
      ),
    ).then((page) => page.data),

  react: (noteId: string, reaction: NoteReaction) =>
    authenticated((token) =>
      authorizedSend<NoteAnswer>(
        'PUT',
        `/space/v1/intelligence/notes/${noteId}/reaction`,
        command(),
        { reaction },
        token,
      ),
    ),

  removeNote: (noteId: string) =>
    authenticated((token) =>
      authorizedSend<undefined>(
        'DELETE',
        `/space/v1/intelligence/notes/${noteId}`,
        command(),
        undefined,
        token,
      ),
    ),

  /** The changes left ready over her own routine; empty for whoever trains with a professional. */
  proposals: () =>
    authenticated((token) =>
      authorizedGet<AssistantProposalList>('/space/v1/intelligence/proposals', token),
    ).then((list) => list.data),

  /** With no values it enters as it was written; with them, as she adjusted it. */
  confirm: (proposalId: string, changes: readonly ConfirmedChange[]) =>
    authenticated((token) =>
      authorizedPost<ProposalState>(
        `/space/v1/intelligence/proposals/${proposalId}/confirmation`,
        command(),
        changes.length === 0 ? {} : { changes },
        token,
      ),
    ),

  dismiss: (proposalId: string, reason: DismissalReason) =>
    authenticated((token) =>
      authorizedPost<ProposalState>(
        `/space/v1/intelligence/proposals/${proposalId}/dismissal`,
        command(),
        { reason },
        token,
      ),
    ),

  forget: (proposalId: string) =>
    authenticated((token) =>
      authorizedSend<undefined>(
        'DELETE',
        `/space/v1/intelligence/proposals/${proposalId}`,
        command(),
        undefined,
        token,
      ),
    ),

  /** What her professional confirmed, with its explanation and how it went. */
  changes: () =>
    authenticated((token) =>
      authorizedGet<ProfessionalChangeList>('/space/v1/intelligence/changes', token),
    ).then((list) => list.data),

  /** What the phone needs to advise in this session, read once as it opens. */
  sessionTips: (executionId: string) =>
    authenticated((token) =>
      authorizedGet<SessionTipContext>(`/space/v1/intelligence/session-tips/${executionId}`, token),
    ),

  /** Everything said in the session so far, and what she answered. */
  keepSessionTips: (executionId: string, tips: readonly SessionTip[]) =>
    authenticated((token) =>
      authorizedSend<undefined>(
        'PUT',
        `/space/v1/intelligence/session-tips/${executionId}`,
        command(),
        { tips },
        token,
      ),
    ),

  level: () =>
    authenticated((token) =>
      authorizedGet<{ level: AssistantLevel }>('/space/v1/intelligence/level', token),
    ).then((answer) => answer.level),

  setLevel: (level: AssistantLevel) =>
    authenticated((token) =>
      authorizedSend<{ level: AssistantLevel }>(
        'PUT',
        '/space/v1/intelligence/level',
        command(),
        { level },
        token,
      ),
    ).then((answer) => answer.level),

  mutes: () =>
    authenticated((token) =>
      authorizedGet<AssistantMuteList>('/space/v1/intelligence/mutes', token),
    ).then((list) => list.data),

  mute: (kind: SignalKind) =>
    authenticated((token) =>
      authorizedSend<AssistantMuteList>(
        'PUT',
        `/space/v1/intelligence/mutes/${kind}`,
        command(),
        undefined,
        token,
      ),
    ).then((list) => list.data),

  unmute: (kind: SignalKind) =>
    authenticated((token) =>
      authorizedSend<AssistantMuteList>(
        'DELETE',
        `/space/v1/intelligence/mutes/${kind}`,
        command(),
        undefined,
        token,
      ),
    ).then((list) => list.data),

  memory: () =>
    authenticated((token) =>
      authorizedGet<AssistantMemory>('/space/v1/intelligence/memory', token),
    ),
}
