'use client'

/**
 * One piece of Studio on the landing: a capture of the app with the data of
 * «Allfit Gym», cut to the part it is there to show, and never a drawing.
 *
 * What moves is the app too. A piece may hold the captures of its moments, one
 * over the other, and goes through them once when it comes into view. It ends on
 * the last one and stays, so it needs no way to stop it (WCAG 2.2.2); under
 * reduced motion the last one is there from the start.
 */

import Image from 'next/image'
import { useEffect, useRef, useState } from 'react'

/** How long each moment stays up before the next, in ms. */
const HOLD = 1000

export interface PieceCapture {
  file: string
  width: number
  height: number
}

export function StudioPiece({
  name,
  moments,
  narrow,
  alt,
  sizes,
}: {
  name: string
  /** The captures of the piece, in order. The last is the one that stays. */
  moments: readonly PieceCapture[]
  /** The capture of a phone, or none when the same one reads well there. It does not move. */
  narrow?: PieceCapture | undefined
  alt: string
  sizes: string
}) {
  const box = useRef<HTMLDivElement>(null)
  const [seen, setSeen] = useState(false)
  const [moment, setMoment] = useState(0)
  const last = moments.length - 1

  useEffect(() => {
    const element = box.current
    if (!element || seen) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setSeen(true)
      },
      { threshold: 0.6 },
    )
    observer.observe(element)
    return () => {
      observer.disconnect()
    }
  }, [seen])

  useEffect(() => {
    if (!seen || moment === last) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const timer = window.setTimeout(
      () => {
        setMoment(still ? last : moment + 1)
      },
      still ? 0 : HOLD,
    )
    return () => {
      window.clearTimeout(timer)
    }
  }, [seen, moment, last])

  return (
    <div ref={box} data-sl-piece={name}>
      <div data-sl-piece-moments data-sl-width={narrow ? 'wide' : undefined}>
        {moments.map((capture, index) => (
          <Image
            key={capture.file}
            data-shown={index <= moment}
            src={`/images/landing/${capture.file}.webp`}
            alt={index === last ? alt : ''}
            width={capture.width}
            height={capture.height}
            sizes={sizes}
            quality={90}
          />
        ))}
      </div>
      {narrow ? (
        <Image
          data-sl-width="narrow"
          src={`/images/landing/${narrow.file}.webp`}
          alt={alt}
          width={narrow.width}
          height={narrow.height}
          sizes="84vw"
          quality={90}
        />
      ) : null}
    </div>
  )
}
