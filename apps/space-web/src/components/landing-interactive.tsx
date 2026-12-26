'use client'

/**
 * The three parts of the landing a visitor can touch: the programme list, the
 * share cards and the sharing switches.
 *
 * The first two turn on their own until the visitor picks one, and never under
 * reduced motion. The switches change nothing but the page: they show what
 * sharing looks like, they are not a setting.
 */

import Image from 'next/image'
import { useEffect, useState } from 'react'

import type { Dictionary } from '@/content'

function useTurn(count: number, every: number, first = 0) {
  const [index, setIndex] = useState(first)
  const [held, setHeld] = useState(false)

  useEffect(() => {
    if (held || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % count), every)
    return () => window.clearInterval(timer)
  }, [held, count, every])

  return {
    index,
    /** The visitor chose: it stays there and stops turning for good. */
    pick: (next: number) => {
      setHeld(true)
      setIndex(next)
    },
    /** Stops the turning where it is, as soon as the keyboard reaches the choices. */
    hold: () => {
      setHeld(true)
    },
  }
}

const PROGRAM_PHOTOS = [
  '/images/photos/program-upper-lower.webp',
  '/images/photos/program-strength.webp',
  '/images/photos/program-half-marathon.webp',
  '/images/photos/program-ppl.webp',
]

export function ProgramPicker({ items }: { items: Dictionary['programs']['items'] }) {
  const { index: active, pick, hold } = useTurn(items.length, 4000)
  const current = items[active]

  return (
    <>
      <ul className="program-list" role="list" onFocus={hold}>
        {items.map((program, index) => (
          <li key={program.name}>
            <button
              type="button"
              className="program-row"
              aria-pressed={index === active}
              onClick={() => pick(index)}
              onMouseEnter={() => pick(index)}
            >
              <span className="program-row__name">{program.name}</span>
              <span className="program-row__meta">{program.meta}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="program-photo">
        {PROGRAM_PHOTOS.map((photo, index) => (
          <Image
            key={photo}
            src={photo}
            alt=""
            fill
            quality={88}
            sizes="(max-width: 900px) 100vw, 480px"
            data-active={index === active}
          />
        ))}
        <p className="program-photo__caption" aria-hidden="true">
          {current?.name}
          <span>{current?.meta}</span>
        </p>
      </div>
    </>
  )
}

const CARDS = ['/images/cards/card5.webp', '/images/cards/card2.webp', '/images/cards/photoA.webp']

export function RecordCards({ copy }: { copy: Dictionary['records'] }) {
  const { index: active, pick, hold } = useTurn(CARDS.length, 5000, 1)

  return (
    <>
      <div className="record-tabs" role="group" aria-label={copy.pick} onFocus={hold}>
        {copy.tabs.map((tab, index) => (
          <button
            key={tab}
            type="button"
            className="record-tab"
            aria-pressed={index === active}
            onClick={() => pick(index)}
          >
            {tab}
          </button>
        ))}
      </div>
      <div className="record-fan">
        {CARDS.map((card, index) => (
          <Image
            key={card}
            src={card}
            alt={index === active ? (copy.cards[index] ?? '') : ''}
            width={640}
            height={1137}
            sizes="320px"
            data-place={(index - active + CARDS.length) % CARDS.length}
          />
        ))}
      </div>
    </>
  )
}

export function SharingDemo({ copy }: { copy: Dictionary['privacy']['demo'] }) {
  const [shared, setShared] = useState([true, false, false])

  return (
    <div className="sharing">
      <p className="sharing__label">
        {copy.label}
        <span aria-hidden="true"> · </span>
        {copy.hint}
      </p>
      {copy.items.map((item, index) => (
        <button
          key={item}
          type="button"
          className="sharing__row"
          aria-pressed={Boolean(shared[index])}
          onClick={() =>
            setShared((now) => now.map((value, at) => (at === index ? !value : value)))
          }
        >
          <span className="sharing__name">{item}</span>
          <span className="sharing__state">
            <span>{shared[index] ? copy.on : copy.off}</span>
            <span className="sharing__switch" aria-hidden="true" />
          </span>
        </button>
      ))}
    </div>
  )
}
