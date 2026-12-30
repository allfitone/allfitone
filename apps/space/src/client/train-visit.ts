/**
 * Going to Entrenamiento to see the week, told once to the tab that shows it (TECH-455).
 *
 * The tab stays mounted with the half she last looked at. Coming from the training line of
 * Inicio, from choosing a programme or from leaving a session, what she goes for is the
 * week, and landing on «Rutinas» would hide it. A route parameter would stay in the URL
 * and say it again on every visit, so the word is taken, not read.
 */

let asked = false

export function askForWeek(): void {
  asked = true
}

export function takeWeekAsked(): boolean {
  const was = asked
  asked = false
  return was
}
