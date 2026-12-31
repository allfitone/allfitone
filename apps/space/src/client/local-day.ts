/**
 * Today, as the person's zone counts it.
 *
 * The calendar date and the programme's weekday come from one reading of the clock, so
 * they cannot disagree. They used to be worked out apart — the weekday from the phone
 * and the date from the zone — and each was read once, when the screen was first drawn.
 */

export interface LocalDay {
  /** `YYYY-MM-DD` in her zone, which is how history rows and meals are dated. */
  readonly iso: string
  /** 1 is Monday and 7 Sunday, as the programme counts. */
  readonly programDay: number
}

/** `en-CA` writes a date as `2026-12-30`. */
export function localDay(now: Date, timezone: string): LocalDay {
  const iso = new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(now)
  return { iso, programDay: programDayOn(iso) }
}

/** A local `YYYY-MM-DD` as UTC midnight, so a weekday never depends on the device's zone. */
export function utcDay(iso: string): Date {
  const [year = 1970, month = 1, day = 1] = iso.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day))
}

/** The calendar date some days after another, or before it when they are negative. */
export function plusDays(iso: string, days: number): string {
  const at = utcDay(iso)
  at.setUTCDate(at.getUTCDate() + days)
  return at.toISOString().slice(0, 10)
}

/** The programme's weekday of a calendar date: Monday is 1 and Sunday 7. */
export function programDayOn(iso: string): number {
  return ((utcDay(iso).getUTCDay() + 6) % 7) + 1
}
