/** A `YYYY-MM-DD` day as somebody types it in a Studio date field. */
export function typed(day: string): string {
  return day.split('-').reverse().join('/')
}
