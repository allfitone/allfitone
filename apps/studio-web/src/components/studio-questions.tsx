/**
 * What a trainer or a gym asks before starting, each answer one tap away.
 *
 * Every row is the browser's own disclosure: it opens without JavaScript, the
 * answers are in the page for whoever reads it without opening them, and several
 * may stay open at once.
 */

import { FoundationIcon } from '@allfitone/react/icons'

import type { Dictionary } from '@/content'

const QUESTIONS: readonly (keyof Dictionary['questions']['items'])[] = [
  'clients',
  'team',
  'install',
  'start',
]

export function StudioQuestions({ copy }: { copy: Dictionary['questions'] }) {
  return (
    <div data-sl-questions>
      {QUESTIONS.map((key) => (
        <details key={key} data-sl-question={key}>
          <summary>
            <h3>{copy.items[key].question}</h3>
            <FoundationIcon name="expand" decorative data-sl-question-mark />
          </summary>
          <p>{copy.items[key].answer}</p>
        </details>
      ))}
    </div>
  )
}
