import type { Dictionary } from '../es'

const count = (value: number, one: string, many: string) =>
  `${String(value)} ${value === 1 ? one : many}`
const list = (names: readonly string[]): string =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`
const inSentence = (text: string) => text.charAt(0).toLowerCase() + text.slice(1)
const asSentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

export const fitnessId: Dictionary['fitnessId'] = {
  title: 'My Fitness ID',
  months: [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ],
  list: (names) => list(names.map((name, index) => (index === 0 ? name : inSentence(name)))),
  loading: 'Loading your Fitness ID…',

  card: {
    label: 'Fitness ID',
    founding: (number) => `Founding Member ${number}`,
    since: (month, year) => `Training since ${month} ${String(year)}`,
    startsToday: 'Starts today',
    spoken: (name, line) => (line ? `${name}'s Fitness ID. ${line}` : `${name}'s Fitness ID`),
    failed: "We couldn't load your Fitness ID. Please try again.",
  },

  edit: {
    open: 'Edit my Fitness ID',
    title: 'What do you want to change?',
    name: { title: 'First and last name', caption: 'As it reads on your card' },
    username: { title: 'Username', caption: 'The one after the @' },
    fitness: { title: 'Fitness profile', caption: 'Your goal, how you train and with what' },
  },

  facts: {
    goal: 'Goal',
    target: 'Your target',
    rhythm: 'Pace',
    sessions: 'Workouts',
    training: 'Training for',
    failed: "We couldn't load all of your training. Please try again.",
  },
  perWeek: (figure) => `${figure} a week`,
  span: {
    days: (value) => count(value, 'day', 'days'),
    weeks: (value) => count(value, 'week', 'weeks'),
    months: (value) => count(value, 'month', 'months'),
    years: (value) => count(value, 'year', 'years'),
  },

  start: { first: 'Log my first workout', bring: 'Bring my history' },

  marks: {
    title: 'Your bests',
    all: (value) => `See all ${String(value)}`,
    allSpoken: (value) => `See your ${String(value)} bests`,
    started: (load) => `You started at ${load}`,
    spoken: (name, best, started, gained) =>
      gained ? `${name}, ${best}. ${started}, ${gained}` : `${name}, ${best}. ${started}`,
    intro: 'The heaviest load of each exercise, from highest to lowest.',
    failed: "We couldn't load your bests. Please try again.",
    none: 'Once you log an exercise with weight, it shows up here.',
  },

  history: {
    title: 'Your history',
    all: 'All your workouts',
    imported: (value) => `${String(value)} brought from other apps`,
    byMonth: 'Month by month',
  },

  when: {
    today: 'today',
    yesterday: 'yesterday',
    on: (day, month) => `on ${month} ${String(day)}`,
  },

  who: {
    title: 'Who can see it',
    failed: "We couldn't load who can see it. Please try again.",
    scopes: {
      relationship_training: 'training',
      prior_training_history: 'past training',
      body_progress: 'body progress',
      health_context: 'limitations',
      nutrition_intake: 'meals',
      nutrition_guidance: 'nutrition goals',
      nutrition_media: 'meal photos',
    },
    shares: (names) =>
      asSentence(
        names.length > 3
          ? `${names.slice(0, 2).join(', ')} and ${String(names.length - 2)} more`
          : list(names),
      ),
    sharesNothing: "You don't share anything with them",
    kept: "They don't see anything new",
    takeBack: 'Take back what you shared',
    takeBackCaption: 'They no longer keep your history',
    onlyYou: 'Only you',
    onlyYouCaption: 'If a gym invites you, you choose what to show them',
    opened: (name, when) => `${name} opened it ${when}`,
    openedCaption: 'See who has opened it',
    log: 'Who has opened it',
    logCaption: 'Every read, with a name and a time',
  },

  access: {
    title: 'Who has opened it',
    intro:
      'Every time someone opens something of yours, it stays here with their name. We keep the last 24 months.',
    loading: 'Loading who has opened your data…',
    failed: "We couldn't load who has opened it. Please try again.",
    moreFailed: "We couldn't load more. Please try again.",
    none: 'Nobody has opened your data',
    today: 'Today',
    yesterday: 'Yesterday',
    ofYear: (date, year) => `${date}, ${String(year)}`,
    account: 'Your account details',
    someoneOf: (gym) => `Someone at ${gym}`,
    team: 'Allfit One team',
    byTeam: (what) => `Allfit One team: ${inSentence(what)}`,
    tried: (what) => `Tried to open ${inSentence(what)}`,
    read: (what) => `Read ${inSentence(what)}`,
    purposes: {
      assistant_for_person: (_gym) => 'To help you',
      assistant_for_professional: (gym) =>
        gym ? `To help your coach at ${gym}` : 'To help your coach',
    },
    canOpen: 'Who can open it',
    since: (day, month, year) => `Since ${month} ${String(day)}, ${String(year)}`,
  },
}
