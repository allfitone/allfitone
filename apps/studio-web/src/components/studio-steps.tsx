/**
 * The three steps from the plan to what happened, one card each: what the step
 * is, and under it the piece of Studio that shows it.
 */

import type { Dictionary } from '@/content'

import { StudioPiece, type PieceCapture } from './studio-piece'

interface StepPiece {
  key: keyof Dictionary['how']['shots']
  moments: readonly PieceCapture[]
  narrow?: PieceCapture | undefined
  sizes: string
}

/** The moments of a piece: `<file>-0`, `-1`…, all of one size. */
function moments(file: string, count: number, width: number, height: number): PieceCapture[] {
  return Array.from({ length: count }, (_, index) => ({
    file: `${file}-${String(index)}`,
    width,
    height,
  }))
}

const STEPS: readonly {
  key: keyof Dictionary['how']['steps']
  pieces: readonly StepPiece[]
}[] = [
  {
    key: 'invite',
    pieces: [
      {
        key: 'invite',
        moments: moments('step-invite', 3, 776, 1050),
        sizes: '(max-width: 900px) 84vw, 350px',
      },
    ],
  },
  {
    key: 'versions',
    pieces: [
      {
        key: 'versions',
        moments: moments('step-plan', 4, 1442, 891),
        narrow: { file: 'step-plan-narrow', width: 780, height: 816 },
        sizes: '(max-width: 900px) 84vw, 620px',
      },
    ],
  },
  {
    key: 'week',
    pieces: [
      {
        key: 'agenda',
        moments: moments('step-agenda', 3, 1220, 852),
        narrow: { file: 'step-agenda-narrow', width: 712, height: 844 },
        sizes: '(max-width: 900px) 84vw, 551px',
      },
      {
        key: 'adjust',
        moments: moments('step-load', 2, 1016, 820),
        narrow: { file: 'step-load-narrow', width: 888, height: 966 },
        sizes: '(max-width: 900px) 84vw, 480px',
      },
    ],
  },
]

export function StudioSteps({ copy }: { copy: Dictionary['how'] }) {
  return (
    <ol data-sl-steps>
      {STEPS.map(({ key, pieces }, index) => (
        <li key={key} data-sl-step={key}>
          <div data-sl-step-copy>
            <h3 data-sl-step-title>
              <span data-sl-step-number>{index + 1}</span>
              {copy.steps[key].title}
            </h3>
            <p data-sl-step-text>{copy.steps[key].text}</p>
          </div>
          <div data-sl-step-panel>
            {pieces.map((piece) => (
              <StudioPiece
                key={piece.key}
                name={piece.key}
                moments={piece.moments}
                narrow={piece.narrow}
                alt={copy.shots[piece.key]}
                sizes={piece.sizes}
              />
            ))}
          </div>
        </li>
      ))}
    </ol>
  )
}
