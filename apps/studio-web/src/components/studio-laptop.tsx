'use client'

/**
 * The hero's laptop: Studio whole on one screen, as the phone of
 * space.allfit.one shows Space. The capture is the dashboard of «Allfit Gym»,
 * 2560 × 1600, taken from the app.
 *
 * The screen works instead of entering. While it is up two more sessions get
 * logged, and the adherence of the week follows them: 80 %, 84 %, 86 %. Nothing
 * is drawn over the capture to say so. Each state is a capture of its own, cut
 * to the two places that change — the adherence card and the last week of the
 * line — and laid over the same pixels, so the last one is the capture itself.
 *
 * The card is lifted off the screen, larger, because it is the part that moves.
 * It plays once, in under four seconds, and stays: nothing on the page keeps
 * moving without a way to stop it (WCAG 2.2.2). Under reduced motion the last
 * state is there from the start.
 */

import Image from 'next/image'
import { useEffect, useState } from 'react'

/** The states of each place, in order; the last is what the capture reads. */
const ADHERENCE = ['dashboard-adherence-0', 'dashboard-adherence-1', 'dashboard-adherence-2']
/** One less: under them the capture already shows the last. */
const WEEK = ['dashboard-week-0', 'dashboard-week-1']
const LAST = ADHERENCE.length - 1

/** How long each state stays up before the next session, in ms. */
const HOLD = [1900, 1500] as const

function Adherence({ logged, lifted = false }: { logged: number; lifted?: boolean }) {
  return (
    <span data-sl-laptop-adherence={lifted ? 'lifted' : 'screen'}>
      {ADHERENCE.map((file, index) => (
        // Served as they are: they have to match the capture pixel by pixel.
        <Image
          key={file}
          data-shown={index <= logged}
          src={`/images/landing/${file}.webp`}
          alt=""
          width={944}
          height={292}
          loading="eager"
          unoptimized
        />
      ))}
    </span>
  )
}

export function StudioLaptop({ alt }: { alt: string }) {
  const [logged, setLogged] = useState(0)

  useEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const wait = still ? 0 : HOLD[logged]
    if (wait === undefined || logged === LAST) return
    const timer = window.setTimeout(() => {
      setLogged(still ? LAST : logged + 1)
    }, wait)
    return () => {
      window.clearTimeout(timer)
    }
  }, [logged])

  return (
    <div data-sl-laptop data-afo-theme="dark">
      <div data-sl-laptop-lid>
        <div data-sl-laptop-screen>
          <Image
            src="/images/landing/dashboard-gym.webp"
            alt={alt}
            width={2560}
            height={1600}
            sizes="(max-width: 1248px) 92vw, 1140px"
            quality={90}
            priority
          />
          <div aria-hidden="true">
            <Adherence logged={logged} />
            <span data-sl-laptop-week>
              {WEEK.map((file, index) => (
                <Image
                  key={file}
                  data-shown={index === logged}
                  src={`/images/landing/${file}.webp`}
                  alt=""
                  width={210}
                  height={80}
                  loading="eager"
                  unoptimized
                />
              ))}
            </span>
          </div>
        </div>
      </div>
      <div data-sl-laptop-base aria-hidden="true" />
      <div data-sl-laptop-lift aria-hidden="true">
        <Adherence logged={logged} lifted />
      </div>
    </div>
  )
}
