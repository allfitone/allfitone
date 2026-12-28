/**
 * What a client shares, in three cards on the night section: the piece of Studio
 * that shows it, and under it what it means.
 *
 * The pieces are Studio in its light theme, so they stand out on the night as
 * the dark ones of the steps do on their light ground.
 */

import type { Dictionary } from '@/content'

import { StudioPiece, type PieceCapture } from './studio-piece'

const SIZES = '(max-width: 900px) 84vw, 330px'

const PILLARS: readonly {
  key: keyof Dictionary['privacy']['pillars']
  pieces: readonly {
    key: keyof Dictionary['privacy']['shots']
    moments: readonly PieceCapture[]
  }[]
}[] = [
  {
    key: 'consent',
    pieces: [
      { key: 'training', moments: [{ file: 'privacy-grant', width: 714, height: 384 }] },
      {
        key: 'body',
        moments: [
          { file: 'privacy-revoke-0', width: 714, height: 334 },
          { file: 'privacy-revoke-1', width: 714, height: 392 },
        ],
      },
    ],
  },
  {
    key: 'purpose',
    pieces: [{ key: 'team', moments: [{ file: 'privacy-staff', width: 808, height: 892 }] }],
  },
  {
    key: 'history',
    pieces: [{ key: 'history', moments: [{ file: 'privacy-frozen', width: 778, height: 634 }] }],
  },
]

export function StudioPrivacy({ copy }: { copy: Dictionary['privacy'] }) {
  return (
    <ul data-sl-pillars>
      {PILLARS.map(({ key, pieces }) => (
        <li key={key} data-sl-pillar={key}>
          <div data-sl-pillar-panel>
            {pieces.map((piece) => (
              <StudioPiece
                key={piece.key}
                name={piece.key}
                moments={piece.moments}
                alt={copy.shots[piece.key]}
                sizes={SIZES}
              />
            ))}
          </div>
          <div data-sl-pillar-copy>
            <h3 data-sl-pillar-title>{copy.pillars[key].title}</h3>
            <p data-sl-pillar-text>{copy.pillars[key].text}</p>
          </div>
        </li>
      ))}
    </ul>
  )
}
