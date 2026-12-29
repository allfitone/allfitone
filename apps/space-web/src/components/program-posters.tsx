/**
 * One programme for each goal the text names, as posters: the goal, large, and
 * under it the programme the app proposes for it.
 *
 * All four photographs and all the words are on the page at once. On a wide
 * screen the one under the pointer opens and the others make room, which shows
 * more of the photograph and nothing else, so it needs no button and no
 * JavaScript. The figures are the catalogue's own.
 */

import Image from 'next/image'

import type { Dictionary } from '@/content'

type Goal = keyof Dictionary['programs']['items']

/** `centre` is where the person stands in the photograph, `top` how far down the crop begins. */
const POSTERS: readonly { goal: Goal; photo: string; centre: number; top: string }[] = [
  { goal: 'strength', photo: 'program-strength-deadlift', centre: 0.55, top: '0%' },
  { goal: 'muscle', photo: 'program-muscle-pull-up', centre: 0.68, top: '0%' },
  { goal: 'race', photo: 'program-race-sprint', centre: 0.5, top: '0%' },
  { goal: 'start', photo: 'program-start-lunge', centre: 0.56, top: '0%' },
]

export function ProgramPosters({ items }: { items: Dictionary['programs']['items'] }) {
  return (
    <ul className="posters" role="list">
      {POSTERS.map(({ goal, photo, centre, top }) => (
        <li key={goal} className="poster" style={{ '--centre': centre, '--top': top }}>
          <div className="poster__photo">
            <Image
              src={`/images/photos/${photo}.webp`}
              alt=""
              fill
              quality={88}
              sizes="(max-width: 700px) 50vw, 510px"
            />
          </div>
          <div className="poster__copy">
            <h3>{items[goal].goal}</h3>
            <p className="poster__name">{items[goal].name}</p>
            <p className="poster__meta">{items[goal].meta}</p>
          </div>
        </li>
      ))}
    </ul>
  )
}
