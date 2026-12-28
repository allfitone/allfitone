/**
 * What Studio is for: four things a trainer or a gym gets from it, each a
 * statement with the screen that proves it beside it.
 *
 * It says the result and never the way there, which is what the steps after it
 * tell. No cards: the statement sits on the page and the screen is the picture.
 */

import type { Dictionary } from '@/content'

import { StudioPiece, type PieceCapture } from './studio-piece'

const USES: readonly {
  key: keyof Dictionary['uses']['items']
  capture: PieceCapture
  narrow: PieceCapture
}[] = [
  {
    key: 'progress',
    capture: { file: 'use-lifts', width: 1628, height: 758 },
    narrow: { file: 'use-progress-narrow', width: 696, height: 902 },
  },
  {
    key: 'library',
    capture: { file: 'use-library', width: 1528, height: 838 },
    narrow: { file: 'use-library-narrow', width: 780, height: 1350 },
  },
  {
    key: 'team',
    capture: { file: 'use-team', width: 1456, height: 756 },
    narrow: { file: 'use-team-narrow', width: 708, height: 756 },
  },
  {
    key: 'business',
    capture: { file: 'use-plans', width: 1714, height: 972 },
    narrow: { file: 'use-plans-narrow', width: 780, height: 1350 },
  },
]

export function StudioUses({ copy }: { copy: Dictionary['uses'] }) {
  return (
    <ul data-sl-uses>
      {USES.map(({ key, capture, narrow }) => (
        <li key={key} data-sl-use={key}>
          <div>
            <h3 data-sl-use-title>{copy.items[key].title}</h3>
            <p data-sl-use-text>{copy.items[key].text}</p>
          </div>
          <StudioPiece
            name={key}
            moments={[capture]}
            narrow={narrow}
            alt={copy.items[key].shot}
            sizes="(max-width: 900px) 92vw, 660px"
          />
        </li>
      ))}
    </ul>
  )
}
