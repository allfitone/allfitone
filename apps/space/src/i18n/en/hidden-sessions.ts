import type { Dictionary } from '../es'

export const hiddenSessions: Dictionary['hiddenSessions'] = {
  title: 'Hidden sessions',
  intro: 'A workout you hide from a gym leaves its history. Show it again whenever you like.',
  none: "You don't hide any workout. To hide one, open it in your history and tap «Who sees this workout».",
  hiddenFrom: (gym: string) => `Hidden from ${gym}`,
  show: 'Show',
  showLabel: (session: string, gym: string) => `Show ${session} to ${gym}`,
  loadFailed: 'We could not load your hidden sessions. Check your connection.',
  showFailed: 'We could not show it. Try again.',
}
