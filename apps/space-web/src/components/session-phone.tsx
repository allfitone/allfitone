'use client'

/**
 * The hero's phone: the same frame and the same capture of the app as the
 * Allfit Space section of www.allfit.one, so both sites show one product. The
 * capture is the session screen with «Dominadas» open, 720 × 1566.
 *
 * The phone works instead of entering. A capture cannot change, so the parts
 * that do are drawn over it, placed by the capture's own pixels: at rest the
 * last two sets of «Dominadas» wait to be logged, and `logged` counts how many
 * sets have been logged since. The first two tick those sets, which leaves the
 * capture exactly as the app took it; the third logs a set of «Remo con barra».
 * Each one moves the volume, the set count and the progress bar.
 *
 * On www the reader's scroll logs the sets. Here the phone opens the page, so
 * it logs them on its own, once, in under five seconds, and stays on the last
 * one: nothing on the page keeps moving without a way to stop it (WCAG 2.2.2).
 * Under reduced motion it stays as the app took the capture.
 */

import Image from 'next/image'
import { useEffect, useState, type CSSProperties } from 'react'

/** The capture's size in px. Every overlay is placed as a share of it. */
const CAPTURE = { src: '/images/screens/sesion.webp', width: 720, height: 1566 } as const

/** The session behind the capture: 14 sets, and what each logged set adds to the volume. */
const TOTAL_SETS = 14
const PULL_UP_SET_KG = 35 * 6
const ROW_SET_KG = 360
/** The capture's own numbers: both «Dominadas» sets ticked, none added. */
const CAPTURED = { sets: 7, volumeKg: 1920, rowSets: 3 }
/** The sets of «Dominadas» still to log at rest, by their order and their top edge in the capture. */
const WAITING_SETS = [
  { order: 3, top: 839 },
  { order: 4, top: 932 },
] as const

/** How long each state stays up before the next set, in ms: at rest, one set, two. */
const HOLD = [1600, 1500, 1500] as const

/** What the screen reads once `logged` sets are on it. */
function sessionAt(logged: number) {
  const pullUps = Math.min(logged, WAITING_SETS.length)
  const rows = logged - pullUps
  const missing = WAITING_SETS.length - pullUps
  return {
    sets: CAPTURED.sets - missing + rows,
    volumeKg: CAPTURED.volumeKg - missing * PULL_UP_SET_KG + rows * ROW_SET_KG,
    rowSets: CAPTURED.rowSets + rows,
  }
}

/** The app writes thousands with a point, in both languages: the capture is the Spanish app. */
const volumeFormat = new Intl.NumberFormat('de-DE')

/** Places an overlay by the capture's pixels. */
function at(box: { left: number; top: number; width?: number; height?: number }): CSSProperties {
  return {
    left: `${String((box.left / CAPTURE.width) * 100)}%`,
    top: `${String((box.top / CAPTURE.height) * 100)}%`,
    ...(box.width === undefined ? {} : { width: `${String((box.width / CAPTURE.width) * 100)}%` }),
    ...(box.height === undefined
      ? {}
      : { height: `${String((box.height / CAPTURE.height) * 100)}%` }),
  }
}

/** A value that rolls into place when it changes: keyed, so each new one enters. */
function Roll({ value }: { value: string | number }) {
  return (
    <span key={value} className="session-roll">
      {value}
    </span>
  )
}

export function SessionPhone({ alt }: { alt: string }) {
  const [logged, setLogged] = useState(0)
  // Nothing rolls until the first set is logged: what is there on load is drawn whole.
  const [live, setLive] = useState(false)

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const still = window.setTimeout(() => {
        setLogged(WAITING_SETS.length)
      }, 0)
      return () => {
        window.clearTimeout(still)
      }
    }
    const wait = HOLD[logged]
    // The third set is the last: the session stays as it is.
    if (wait === undefined) return
    const timer = window.setTimeout(() => {
      setLive(true)
      setLogged((current) => current + 1)
    }, wait)
    return () => {
      window.clearTimeout(timer)
    }
  }, [logged])

  const session = sessionAt(logged)
  const ticked = WAITING_SETS[logged - 1]

  return (
    <div className="session-phone" data-logged={logged} data-live={live}>
      <div className="session-phone__screen">
        <div className="session-phone__capture">
          <Image
            src={CAPTURE.src}
            alt={alt}
            width={CAPTURE.width}
            height={CAPTURE.height}
            sizes="320px"
            priority
          />

          <div aria-hidden="true">
            <span
              className="session-live session-live--volume"
              style={at({ left: 414, top: 260, width: 86, height: 42 })}
            >
              <Roll value={volumeFormat.format(session.volumeKg)} />
            </span>
            <span
              className="session-live session-live--sets"
              style={at({ left: 602, top: 260, width: 28, height: 42 })}
            >
              <Roll value={session.sets} />
            </span>

            <span
              className="session-progress"
              style={at({ left: 43, top: 359, width: 634, height: 17 })}
            >
              <span className="session-progress__track">
                <span
                  className="session-progress__fill"
                  style={{ width: `${String((session.sets / TOTAL_SETS) * 100)}%` }}
                />
              </span>
            </span>

            {WAITING_SETS.map((set, index) => (
              <span
                key={set.order}
                className="session-set"
                data-waiting={logged <= index}
                style={at({ left: 59, top: set.top - 1, width: 602, height: 77 })}
              >
                <span className="session-set__kind">
                  {set.order}
                  <svg viewBox="0 0 10 10" aria-hidden="true">
                    <path
                      d="M2 3.75 5 6.75 8 3.75"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
                <span className="session-set__previous">32.5 kg × 6</span>
                <span className="session-set__field">35</span>
                <span className="session-set__field">6</span>
                <span className="session-set__effort">—</span>
                <span className="session-set__tick" />
              </span>
            ))}
            {ticked && live ? (
              <span
                key={logged}
                className="session-set__pulse"
                style={at({ left: 593, top: ticked.top + 7.5 })}
              />
            ) : null}

            <span
              className="session-live session-live--row"
              style={at({ left: 452, top: 1190, width: 80, height: 36 })}
            >
              <Roll value={`${String(session.rowSets)} de 4`} />
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
