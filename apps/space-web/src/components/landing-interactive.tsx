'use client'

/**
 * What a person shares and, beside it, what her gym gets to see.
 *
 * Each switch puts one piece of Allfit Studio on the gym's side or takes it
 * away, which is what the permission does. The pieces are captures of Studio
 * with sample data. The switches change nothing but the page: they show what
 * sharing looks like, they are not a setting.
 */

import Image from 'next/image'
import { Fragment, useState, type ReactNode } from 'react'

import type { Dictionary } from '@/content'

type Item = keyof Dictionary['privacy']['demo']['items']

/** Captured at three pixels per point, so a piece is drawn at a third of its size. */
const PIECE_WIDTH = 256
const PIECES: readonly { item: Item; captures: readonly { file: string; height: number }[] }[] = [
  { item: 'training', captures: [{ file: 'gym-training', height: 531 }] },
  {
    item: 'body',
    captures: [
      { file: 'gym-body', height: 131 },
      { file: 'gym-photos', height: 102 },
    ],
  },
  { item: 'meals', captures: [{ file: 'gym-meals', height: 160 }] },
]

export function SharingDemo({
  copy,
  children,
}: {
  copy: Dictionary['privacy']['demo']
  children: ReactNode
}) {
  const [shared, setShared] = useState<Record<Item, boolean>>({
    training: true,
    body: true,
    meals: false,
  })

  return (
    <div className="sharing">
      <div className="sharing__intro">
        {children}
        <p className="sharing__label">{copy.hint}</p>
      </div>
      <p className="sharing__gym sharing__label">{copy.label}</p>
      {PIECES.map(({ item, captures }) => (
        <Fragment key={item}>
          <button
            type="button"
            className="sharing__row"
            data-item={item}
            aria-pressed={shared[item]}
            onClick={() => setShared((now) => ({ ...now, [item]: !now[item] }))}
          >
            <span className="sharing__name">{copy.items[item].name}</span>
            <span className="sharing__state">
              <span>{shared[item] ? copy.on : copy.off}</span>
              <span className="sharing__switch" aria-hidden="true" />
            </span>
          </button>
          <div className="sharing__piece" data-item={item} data-shared={shared[item]}>
            <div className="sharing__seen" aria-hidden={!shared[item]}>
              {captures.map(({ file, height }, index) => (
                <Image
                  key={file}
                  src={`/images/screens/${file}.webp`}
                  alt={index === 0 ? copy.items[item].alt : ''}
                  width={PIECE_WIDTH * 3}
                  height={height * 3}
                  quality={88}
                  sizes="256px"
                />
              ))}
            </div>
            <span className="sharing__unseen" aria-hidden="true">
              {copy.off}
            </span>
          </div>
        </Fragment>
      ))}
    </div>
  )
}
