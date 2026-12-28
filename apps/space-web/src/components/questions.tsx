/**
 * What a person asks before joining, each answer one tap away.
 *
 * Every row is the browser's own disclosure: it opens without JavaScript, the
 * answers are in the page for whoever reads it without opening them, and several
 * may stay open at once. What the app gives for free and what Pro adds are the
 * app's own words (`apps/space`, `i18n/es/plans.ts`): change them together.
 */

import { ExpandIcon } from '@allfitone/react/icons'

import type { Dictionary } from '@/content'

const QUESTIONS: readonly (keyof Dictionary['questions']['items'])[] = [
  'alone',
  'beginner',
  'free',
  'history',
  'phones',
]

export function Questions({ copy }: { copy: Dictionary['questions'] }) {
  return (
    <div className="questions__list">
      {QUESTIONS.map((key) => (
        <details key={key} className="question">
          <summary>
            <h3>{copy.items[key].question}</h3>
            <ExpandIcon size="md" decorative />
          </summary>
          <p>{copy.items[key].answer}</p>
        </details>
      ))}
    </div>
  )
}
