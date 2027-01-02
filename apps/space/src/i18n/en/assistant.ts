import type { Dictionary } from '../es'
import type { ConsentWords } from '../es/assistant'

// The approved English words of each version: allfitone-docs, ASSISTANT_CONSENT_TEXT.md.
const TEXTS: Readonly<Record<string, ConsentWords>> = {
  '2026-12-23': {
    title: 'Spot watches your progress to help you',
    intro:
      'Spot is the intelligence of Allfit One. It checks your logs on its own and tells you when it sees something useful: a record, an exercise that has stalled or a change that would suit you.',
    sections: [
      {
        heading: 'What it uses.',
        body: 'Your workouts, your plans, your nutrition, your measurements, what you told us in your profile and the discomforts you declared. Also the photo of a meal, when you ask to recognize it.',
      },
      {
        heading: 'Where it goes.',
        body: "What each task needs is sent to Claude, an Anthropic model running on Amazon Web Services in the United States. It isn't stored there or used to train models.",
      },
      {
        heading: 'What is never sent.',
        body: 'Your name, email, phone, ID, address or profile photo.',
      },
      {
        heading: 'If you train with a professional.',
        body: "Spot also tells them about what you already share with them, and nothing else. They decide whether to change your plan. If you don't authorize Spot, your professional will know.",
      },
      {
        heading: 'How long it is kept.',
        body: "In Allfit One, Spot's alerts and notes last 12 months, and the data it wrote them with, 90 days. Your weekly summaries stay until you delete them.",
      },
      {
        heading: 'You are in charge.',
        body: 'Withdraw this authorization whenever you want in "My data". Spot stops looking at your logs, its notes are deleted and its pending proposals are cancelled. What already changed in your plan stays. Without it, the rest of the app works the same.',
      },
    ],
  },
  '2026-12-25': {
    title: 'Spot watches your progress to help you',
    intro:
      'Spot is the intelligence of Allfit One. It checks your logs on its own and tells you when it sees something useful: a record, an exercise that has stalled or a change that would suit you.',
    sections: [
      {
        heading: 'What it uses.',
        body: 'Your workouts, your plans, your nutrition, your measurements, what you told us in your profile and the discomforts you declared. Also the photo of a meal, when you ask to recognize it.',
      },
      {
        heading: 'Where it goes.',
        body: "What each task needs is sent to Claude, an Anthropic model running on Amazon Web Services in the United States. It isn't stored there or used to train models.",
      },
      {
        heading: 'What is never sent.',
        body: 'Your name, email, phone, ID, address or profile photo.',
      },
      {
        heading: 'If you train with a professional.',
        body: "Spot also tells them about what you already share with them, and nothing else. They decide whether to change your plan. If you don't authorize Spot, your professional will know.",
      },
      {
        heading: 'How long it is kept.',
        body: "In Allfit One, Spot's alerts and notes last 12 months, and the data it wrote them with, 90 days. Your weekly summaries stay until you delete them.",
      },
      {
        heading: 'You are in charge.',
        body: 'Withdraw this authorization whenever you want in "Privacy". Spot stops looking at your logs, its notes are deleted and its pending proposals are cancelled. What already changed in your plan stays. Without it, the rest of the app works the same.',
      },
    ],
  },
  '2026-12-26': {
    title: 'Spot watches your progress to help you',
    intro:
      'Spot is the intelligence of Allfit One. It checks your logs on its own and tells you when it sees something useful: a record, an exercise that has stalled or a change that would suit you.',
    sections: [
      {
        heading: 'What it uses.',
        body: 'Your workouts, your plans, your nutrition, your measurements, what you told us in your profile and the discomforts you declared. Also the photo of a meal, when you ask to recognize it.',
      },
      {
        heading: 'Where it goes.',
        body: "What each task needs is sent to an external artificial intelligence. It doesn't store it or train on it.",
      },
      {
        heading: 'What is never sent.',
        body: 'Your name, email, phone, ID, address or profile photo.',
      },
      {
        heading: 'If you train with a professional.',
        body: "Spot also tells them about what you already share with them, and nothing else. They decide whether to change your plan. If you don't authorize Spot, your professional will know.",
      },
      {
        heading: 'How long it is kept.',
        body: "In Allfit One, Spot's alerts and notes last 12 months, and the data it wrote them with, 90 days. Your weekly summaries stay until you delete them.",
      },
      {
        heading: 'You are in charge.',
        body: 'Withdraw this authorization whenever you want in "Privacy". Spot stops looking at your logs, its notes are deleted and its pending proposals are cancelled. What already changed in your plan stays. Without it, the rest of the app works the same.',
      },
    ],
  },
}

export const assistant: Dictionary['assistant'] = {
  title: 'Spot',
  entry: { name: 'Spot', caption: 'What it sees and what it leaves you' },
  unreadable: "I couldn't read this. Check your connection and try again.",
  invite: {
    read: 'Read and authorize',
    note: 'Without it, the rest of the app works the same.',
    withdrawn: (date) => `You withdrew your authorization on ${date}.`,
    textChanged: 'The authorization text changed. Read it to keep going with Spot.',
  },
  consent: {
    screen: 'Authorize Spot',
    accept: 'Authorize Spot',
    decline: 'Not now',
    failed: "I couldn't save your authorization. Try again.",
    replaced: 'This text changed while you were reading. Open it again to read the current one.',
    texts: TEXTS,
  },
  authorization: {
    title: 'Your authorization',
    row: (date) => `You authorized Spot on ${date}`,
    badge: 'Authorized',
    since: (date) => `You authorized Spot on ${date}.`,
    version: (date) => `With the text of ${date}.`,
    scope: 'It covers everything Spot does, here and with your professional.',
    words: 'What you authorized',
    withdraw: 'Withdraw authorization',
    sheet: {
      title: 'Withdraw your authorization for Spot?',
      lines: [
        'Spot stops looking at your logs.',
        'Its notes are deleted and its pending proposals are cancelled.',
        'What already changed in your plan stays.',
        'Your weekly summaries stay until you delete them.',
        'If you train with a professional, they will know.',
      ],
      confirm: 'Withdraw authorization',
      keep: 'Keep it',
    },
    failed: "I couldn't withdraw your authorization. Try again.",
  },
  week: {
    label: 'Your week',
    card: (range) => `Spot · ${range}`,
    rangeIn: (from, to, month) => `${month} ${String(from)} – ${String(to)}`,
    rangeAcross: (from, fromMonth, to, toMonth) =>
      `${fromMonth} ${String(from)} – ${toMonth} ${String(to)}`,
    ask: {
      title: "I'll tell you how this week went, with your numbers.",
      body: 'I read your training and your nutrition from Monday to Sunday.',
      action: "Ask for this week's summary",
    },
    lastWeek: {
      name: (range) => `Last week · ${range}`,
      caption: "You haven't asked me for it yet.",
      action: 'Ask',
    },
    writing: {
      title: "I'm reading your week…",
      body: "It takes a few seconds. If you leave, you'll find it here when it's ready.",
    },
    written: { read: 'Read', again: 'Ask again' },
    locked: {
      badge: 'Pro',
      title: 'The weekly summary comes with Allfit Pro.',
      body: 'Your earlier summaries are still here.',
      action: 'See Allfit Pro',
    },
    ceiling: {
      title: "You reached this week's limit of summaries.",
      from: (day) => `You can ask for another from ${day}.`,
      later: 'You can ask for another next week.',
      day: (weekday, day, month) => `${weekday}, ${month} ${String(day)}`,
    },
    nothing: {
      title: 'This week has nothing logged.',
      body: 'Log a workout or a meal and ask me again.',
    },
    failed: {
      title: "I couldn't write your summary.",
      body: "Nothing was saved and this try doesn't count. Try again.",
      retry: 'Try again',
    },
    stillWriting: {
      title: "I'm still writing your summary.",
      body: "It's taking longer than usual. You'll find it here when it's ready.",
      check: "See if it's ready",
    },
  },
  earlier: {
    label: 'Earlier summaries',
    generated: (date) => `Generated on ${date}`,
  },
  summary: {
    label: 'Spot · Summary of your week',
    sections: {
      training: 'Training',
      nutrition: 'Nutrition',
      changes: 'Against the week before',
    },
    sources: {
      training: 'your training',
      nutrition: 'your nutrition',
      nutrition_goal: 'your nutrition goal',
    },
    and: 'and',
    written: (date, sources) => `Generated by Spot on ${date} from ${sources}.`,
    remove: 'Delete this summary',
    sheet: {
      title: (range) => `Delete the summary of ${range}?`,
      lead: "Only the summary is deleted. Your workouts and your meals aren't touched.",
      confirm: 'Delete summary',
      keep: 'Keep it',
    },
    removeFailed: "I couldn't delete it. Try again.",
    gone: 'This summary no longer exists.',
  },
  forYou: { label: 'For you', controls: "You're in charge" },
  movement: { own: 'your exercise' },
  signals: {
    'missed-sessions': { name: 'Missed sessions', muted: 'your missed sessions' },
    'stalled-progress': { name: 'Plateau', muted: 'your plateaus' },
    'performance-drop': { name: 'Performance drop', muted: 'your performance drops' },
    progress: { name: 'Progress', muted: 'your progress' },
    'nutrition-gap': { name: 'Nutrition', muted: 'your nutrition' },
    'plan-ending': { name: 'Plan about to end', muted: 'the end of your plan' },
  },
  figures: {
    set: (load, reps) => `${load} × ${String(reps)}`,
    reps: (count) => (count === 1 ? '1 rep' : `${String(count)} reps`),
    sets: (count) => (count === 1 ? '1 set' : `${String(count)} sets`),
    arrow: (from, to) => `${from} → ${to}`,
  },
  note: {
    card: 'Spot · Note',
    alertCard: 'Spot · Heads-up',
    useful: 'This helps',
    notUseful: "This doesn't help",
    mute: "Don't tell me about this",
    answered: { useful: 'It helped', not_useful: "It didn't help" },
    muted: (what) =>
      `I won't tell you about ${what} anymore. You turn it back on in “What Spot knows about you”.`,
    failed: "I couldn't save your answer. Try again.",
    remove: 'Delete this note',
    sheet: {
      title: 'Delete this note?',
      lead: "It's deleted now, with what I read to write it. I won't use it again.",
      confirm: 'Delete note',
      keep: 'Keep it',
    },
    removeFailed: "I couldn't delete it. Try again.",
  },
  proposal: {
    card: 'Spot · Proposal',
    see: 'See and decide',
    kinds: { target_load: 'Load', target_sets: 'Sets', target_reps: 'Reps' },
    change: (movement, kind) => `${movement} · ${kind}`,
    evidence: (count) =>
      count === 1 ? "I'm going on this session" : `I'm going on these ${String(count)} sessions`,
    waits: (day) => `Your routine doesn't change until you apply it. It expires on ${day}.`,
    apply: 'Apply',
    adjust: 'Adjust',
    notNow: 'Not now',
    adjustSheet: {
      title: (movement) => `Adjust · ${movement}`,
      lead: "Change what you want. What you don't touch goes in as I proposed it.",
      load: (unit) => `Load (${unit})`,
      hint: (current, proposed) =>
        `Today your routine asks for ${current}. I proposed ${proposed}.`,
      apply: 'Apply with these values',
      back: 'Back',
      problems: {
        empty: 'Enter a value.',
        'not-whole': 'It has to be a whole number.',
        'out-of-range': "That value doesn't fit your routine.",
      },
    },
    applied: 'Done. The sessions you have left already ask for the change.',
    dismissed: 'Dismissed. Your routine stays as it was.',
    failures: {
      unpublished: 'Your routine has unpublished changes. Publish or discard them and apply again.',
      ended: "This proposal no longer waits for your answer. Your routine didn't change.",
      gone: 'This proposal no longer exists.',
      values: "Those values don't fit this exercise, or they leave your routine as it is.",
      other: "I couldn't apply it. Nothing changed, so you can try again.",
    },
    status: {
      pending: (day) => `Waiting for your answer · expires on ${day}`,
      confirmed: (day) => `You applied it on ${day}`,
      dismissed: (day) => `You dismissed it on ${day}`,
      expired: 'Expired with no answer',
      superseded: {
        plan_changed: 'No longer applies: you changed your routine',
        other: 'No longer applies: what I saw is no longer happening',
      },
      cancelled: {
        professional_assigned: 'Cancelled: a professional now decides the changes to your plan',
        plan_not_own: "Cancelled: that plan isn't yours to change",
        consent_withdrawn: 'Cancelled when you withdrew your authorization',
        sessions: 'Cancelled: the sessions I was going on changed',
        other: 'Cancelled',
      },
    },
    emptied: 'Proposal with no content',
    forget: 'Forget this',
    forgetSheet: {
      title: 'Forget this proposal?',
      applied:
        "I delete what it said and won't use it again. The change it made to your routine stays.",
      other: "It's deleted whole and I won't use it again.",
      confirm: 'Forget',
      keep: 'Keep it',
    },
    forgetFailed: "I couldn't forget it. Try again.",
    unreadable: "I couldn't read your proposals. Check your connection and try again.",
  },
  outcome: {
    label: 'Three weeks later',
    results: { improved: 'Improved', flat: 'Held', declined: 'Dropped', unknown: 'No data' },
    sets: (before, after) => `Your best set went from ${before} to ${after}.`,
    same: (set) => `Your best set is still ${set}.`,
    unknown: "You didn't train this exercise again in the three weeks that followed.",
  },
  change: {
    card: 'Spot · Change in your plan',
    screen: 'Changes in your plan',
    row: {
      name: 'Changes in your plan',
      caption: 'What your professional confirmed',
    },
    confirmed: (day) => `I proposed it and your professional confirmed it on ${day}.`,
    adjusted: 'Your professional adjusted the values before confirming it.',
    observation: 'Your professional wrote to you',
    see: 'See the change',
    empty: {
      title: "Here you'll see why your plan changes",
      body: 'When your professional confirms a change I proposed, you read it here with its explanation.',
    },
    unreadable: "I couldn't read the changes in your plan. Check your connection and try again.",
  },
  /** What is said between two sets: short, because it is read mid-rest. */
  tips: {
    raise: (spare: number, load: string) =>
      `You had ${String(spare)} to spare. Go up to ${load} next.`,
    hold: (load: string) => `You are right where you should be. Stay at ${load}.`,
    lower: (load: string, reps: number) => `Drop to ${load} and finish all ${String(reps)}.`,
    rest: (rest: string, load: string) => `That was a short rest. Take ${rest} and repeat ${load}.`,
    restOf: (seconds: number) =>
      seconds === 60
        ? 'the full minute'
        : seconds % 60 === 0
          ? `the full ${String(seconds / 60)} minutes`
          : `the full ${String(seconds)} seconds`,
    aim: (load: string, reps: number) =>
      `Last time you did ${load} × ${String(reps)}. Go for ${String(reps + 1)} today.`,
    improvedReps: (more: number) =>
      more === 1
        ? 'You improved! One more rep than last time.'
        : `You improved! ${String(more)} more reps than last time.`,
    improvedLoad: (more: string) => `You improved! ${more} more than last time.`,
    start: (load: string, reps: number, suggested: string) =>
      `Last time you did ${load} × ${String(reps)} on every set. Try ${suggested} today.`,
    use: (load: string) => `Use ${load}`,
    keep: (load: string) => `Stay at ${load}`,
    read: 'Got it',
  },
  meal: {
    screen: 'Suggested meal',
    nouns: {
      breakfast: 'a breakfast',
      lunch: 'a lunch',
      dinner: 'a dinner',
      snack: 'a snack',
    },
    lacking: {
      protein: (left) => `You have ${left} g of protein to go.`,
      energy: (left) => `You have ${left} kcal left.`,
      carbohydrates: (left) => `You have ${left} g of carbs to go.`,
      fat: (left) => `You have ${left} g of fat to go.`,
    },
    offer: (lacking, meal) => `${lacking} Want ${meal} from what you usually eat?`,
    open: 'Opens the meal I put together',
    label: (meal: string) => `Spot · ${meal}`,
    asking: {
      title: "I'm putting your meal together",
      body: "I'm choosing from the foods you've already logged.",
    },
    carries: {
      protein: (grams) => `${grams} g of protein`,
      carbohydrates: (grams) => `${grams} g of carbs`,
      fat: (grams) => `${grams} g of fat`,
    },
    figures: (carried) => `It brings ${carried}`,
    grams: (grams: string) => `${grams} g`,
    basis: "I made it from foods you've already logged, in amounts like the ones you usually have.",
    add: 'Add',
    another: 'Give me another',
    nothingLeft: {
      title: "You don't need another meal today",
      body: "You've reached today's goal, or you have no calories left for one more meal.",
    },
    nothingLogged: {
      title: 'I have nothing to make it from',
      body: "I make it from catalogue foods you've already logged. Log a meal by searching its foods and ask me again.",
      action: 'Log a meal',
    },
    nothingNew: {
      title: "I don't have another option for today",
      body: "The foods you've logged don't give me another meal that fits today's goal. Log others and I'll make you more.",
    },
    needsConsent: {
      title: 'I need your authorization',
      body: 'To put a meal together I read what you log. Authorize me and ask again.',
      action: 'Read and authorize',
    },
    locked: {
      title: 'Suggested meals come with Allfit Pro.',
      body: 'Your meals and your goal are still here.',
      action: 'See Allfit Pro',
    },
    ceiling: { title: "I've made you several today", body: "I'll make you more tomorrow." },
    failed: {
      title: "I couldn't put it together",
      body: 'I kept nothing. Try again.',
      retry: 'Try again',
    },
    addFailed: "I couldn't add it. Try again.",
    addGone: 'This meal can no longer be added. Ask me for another.',
  },
  level: {
    screen: 'How much Spot does',
    options: {
      proposes: {
        name: 'Tells and proposes',
        caption: 'I tell you what I see and leave changes ready to apply to your routine.',
      },
      flags: {
        name: 'Tells',
        caption: 'I tell you what I see. What would be a proposal reaches you as a note.',
      },
      off: {
        name: 'Off',
        caption:
          "I tell you nothing. It doesn't withdraw your authorization or delete anything, and you turn it on whenever you want.",
      },
    },
    note: 'If you train with a professional, that person decides the changes to your plan and never learns what you choose here.',
    failed: "I couldn't save it. Nothing changed, so you can try again.",
    unreadable: "I couldn't read your choice. Check your connection and try again.",
  },
  memory: {
    screen: 'What Spot knows about you',
    row: {
      name: 'What Spot knows about you',
      caption: 'What you told us and what it noted',
    },
    lead: 'This is what you told us, what you muted and what I wrote for you. I only use it if you authorize me, together with your workouts, your plans, your nutrition, your measurements and the photo of a meal, when you ask to recognize it.',
    since: (day) => `Since ${day}`,
    declared: {
      label: 'What you told us',
      change: 'Change',
      empty: "You haven't told us anything about your training.",
      other: 'Another answer in your fitness profile',
    },
    limitations: {
      label: 'Pain and limitations',
      name: (type, area) => `${type} · ${area}`,
      correct: 'Correct',
      empty: 'You have no current discomforts.',
    },
    mutes: {
      label: 'What you muted',
      since: (day) => `Muted on ${day}`,
      lift: 'Tell me again',
      empty: "You haven't muted anything.",
      failed: "I couldn't turn it back on. Try again.",
    },
    notes: {
      label: 'Notes',
      caption: (day, answer) => (answer === undefined ? day : `${day} · ${answer}`),
      empty: "I haven't written you any note yet.",
    },
    proposals: {
      label: 'Proposals',
      empty: "I haven't proposed any change yet.",
    },
    unreadable: "I couldn't read what I know about you. Check your connection and try again.",
  },
}
