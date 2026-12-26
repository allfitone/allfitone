import type { Dictionary } from '../es'

const KEEPS =
  'What you trained in Allfit Space does not change. You can import the same file again whenever you want.'

export const historyImport: Dictionary['historyImport'] = {
  entry: { title: 'Import history', caption: 'Bring your workouts from Hevy' },
  title: 'Import history',
  stage: (current) => `Step ${String(current)} of 3`,
  intro: 'Bring your workouts from Hevy and keep tracking your progress without starting over.',
  steps: [
    { title: 'Open Hevy and go to Settings', caption: 'From your profile' },
    {
      title: 'Export data → “Export Workouts”',
      caption: 'Hevy prepares a file with all your sets',
    },
    {
      title: 'Pick Allfit Space in the menu',
      caption: 'Your history arrives here, ready to import',
    },
  ],
  file: {
    ask: 'Already have the file?',
    choose: 'Choose .csv file',
    another: 'Choose another file',
    reading: 'Reading your sessions…',
    unnamed: 'Your file',
    origin: (source, size) => `From ${source} · ${size}`,
    kilobytes: (figure) => `${figure} KB`,
    megabytes: (figure) => `${figure} MB`,
  },
  refusal: {
    unknownFormat: {
      title: 'This file is not from Hevy',
      body: 'Choose the one from “Export Workouts”. The measurements file has no workouts.',
    },
    empty: {
      title: 'The file is empty',
      body: 'Export it again from Hevy with “Export Workouts”.',
    },
    tooLarge: {
      title: 'The file is too large',
      body: 'It is bigger than we read in one go.',
    },
    malformed: {
      title: 'The file is damaged',
      body: 'Export it again from Hevy.',
      bodyAt: (row) => `It breaks at row ${String(row)}. Export it again from Hevy.`,
    },
    date: {
      title: "We couldn't read a date",
      body: 'Export it again from Hevy.',
      bodyAt: (row) => `It is at row ${String(row)}. Export it again from Hevy.`,
    },
    unreadable: {
      title: "We couldn't read this file",
      body: 'Export it again from Hevy.',
    },
    notOpened: { title: "We couldn't open the file", body: 'Choose it again.' },
    notSent: {
      title: "We couldn't upload the file",
      body: 'Check your connection and try again.',
    },
  },
  summary: {
    sessions: (count, figure) => (count === 1 ? `${figure} session` : `${figure} sessions`),
    sets: (count, figure) => (count === 1 ? `${figure} set` : `${figure} sets`),
    counts: (sessions, sets) => `${sessions} · ${sets}`,
    oneDay: (day) => `On ${day}`,
    range: (first, last) => `From ${first} to ${last}`,
    allHere: 'All of this is already in your history',
    someHere: (count, figure) =>
      count === 1
        ? '1 is already in your history and is not duplicated'
        : `${figure} are already in your history and are not duplicated`,
    recognised: (count, figure) =>
      count === 1 ? '1 exercise recognised' : `${figure} exercises recognised`,
    recognisedCaption: (count) =>
      count === 1
        ? 'It counts for your records from today'
        : 'They count for your records from today',
    byName: (_count, figure, source) => `${figure} with their ${source} name`,
    byNameCaption: (count) =>
      count === 1 ? 'Review it later, whenever you want' : 'Review them later, whenever you want',
    confirm: 'Import',
    confirmCount: (count, figure) =>
      count === 1 ? 'Import 1 session' : `Import ${figure} sessions`,
    undoable: 'You can undo it whenever you want.',
  },
  issues: {
    unsupportedSet: (count, figure) =>
      count === 1
        ? '1 distance or time set is not imported'
        : `${figure} distance or time sets are not imported`,
    invalidNumber: (count, figure) =>
      count === 1
        ? "1 row had a number we couldn't read"
        : `${figure} rows had numbers we couldn't read`,
    endedBeforeStart: (count, figure) =>
      count === 1
        ? '1 session ended before it started; its start is used'
        : `${figure} sessions ended before they started; their start is used`,
    emptySession: (count, figure) =>
      count === 1
        ? '1 session with no exercises is not imported'
        : `${figure} sessions with no exercises are not imported`,
    refusedSession: (count, figure) =>
      count === 1
        ? "1 session couldn't be saved and was left out"
        : `${figure} sessions couldn't be saved and were left out`,
  },
  progress: {
    title: (source) => `Importing from ${source}`,
    of: (total) => `of ${total}`,
    caption: 'sessions in your history',
    spoken: (done, total) => `${done} of ${total} sessions in your history`,
    keepUsing:
      'You can keep using Allfit Space. If the connection drops, the import continues by itself when you are back.',
    cut: {
      title: 'The connection dropped',
      body: 'What already came in is saved. It continues by itself when the connection is back, duplicating nothing.',
    },
    stopped: {
      title: 'The import stopped',
      body: 'What already came in is saved. Continuing duplicates nothing.',
    },
    continueNow: 'Continue now',
  },
  done: {
    headline: 'Your history\nis here',
    body: (count, figure, source, since) => {
      const brought = count === 1 ? `1 session from ${source}` : `${figure} sessions from ${source}`
      const from = since ? `, since ${since.month} ${String(since.year)}` : ''
      const counted = count === 1 ? 'already count it' : 'already count them'
      return `${brought}${from}. Your records and your streak ${counted}.`
    },
    nothingNewTitle: 'Nothing new came in',
    nothingNew: "What this file held was already in your history or couldn't be saved.",
    marks: 'Your best marks',
    mark: (load, reps, month, year) => `${load} × ${String(reps)} · ${month} ${String(year)}`,
    toReview: (count, figure) =>
      count === 1 ? '1 exercise to review' : `${figure} exercises to review`,
    toReviewCaption: (count, source) =>
      count === 1 ? `It came in with its ${source} name` : `They came in with their ${source} name`,
    seeHistory: 'See my history',
    undo: 'Undo import',
  },
  monthsLong: [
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
  undo: {
    title: 'Undo the import?',
    committed: (count, figure) =>
      `${
        count === 1
          ? 'Its session leaves your history, and your records and your streak stop counting it.'
          : `Its ${figure} sessions leave your history, and your records and your streak stop counting them.`
      } ${KEEPS}`,
    halfway: (count, figure) =>
      `${
        count === 1
          ? 'The session that already came in leaves your history and the rest is not imported.'
          : `The ${figure} sessions that already came in leave your history and the rest is not imported.`
      } ${KEEPS}`,
    confirm: 'Undo import',
    keep: 'Keep it',
    failed: "We couldn't undo the import. Try again.",
  },
  undone: {
    title: 'Import undone',
    body: 'Its sessions are no longer in your history. You can import the same file again whenever you want.',
    again: 'Import again',
  },
  expired: {
    title: 'It was never confirmed',
    body: 'Seven days passed since you chose the file. Choose it again to import it.',
    again: 'Choose file',
  },
  unreadable: "We couldn't load this import. Check your connection.",
  earlier: 'Your imports',
  importTitle: (source, date) => `${source} · ${date}`,
  anotherApp: 'Another app',
  status: {
    staged: 'Ready to import',
    committing: (imported, pending) => `Half way: ${imported} imported, ${pending} to go`,
    committed: (count, figure) =>
      count === 1 ? '1 session imported' : `${figure} sessions imported`,
    undone: 'Undone: its sessions are no longer in your history',
    expired: 'It was never confirmed',
  },
  names: {
    title: (source) => `${source} exercises`,
    titleMixed: 'Imported exercises',
    intro: (source) =>
      `They came in with the name they had in ${source}. Tell us which one each is and its sets count for your records.`,
    introMixed:
      'They came in with the name they had in the other app. Tell us which one each is and its sets count for your records.',
    count: (count, figure) =>
      count === 1 ? '1 exercise' : `${figure} exercises · the ones you train most first`,
    trained: (sets, sessions) => `${sets} in ${sessions}`,
    choose: 'Choose',
    change: 'Change',
    chooseLabel: (name) => `Choose which exercise ${name} is`,
    changeLabel: (name) => `Change which exercise ${name} is`,
    none: {
      title: 'All recognised',
      body: 'Every exercise you imported already counts for your records.',
    },
    loadFailed: "We couldn't load your exercises. Check your connection.",
    assignFailed: "We couldn't save it. Try again.",
    pickTitle: 'Choose exercise',
    pickHint: (name) => `Which one is “${name}”?`,
  },
  broughtFrom: (title, source) => `${title} · From ${source}`,
  broughtFromElsewhere: (title) => `${title} · From another app`,
}
