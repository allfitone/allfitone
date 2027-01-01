/** English copy. Its shape is the Spanish dictionary's, enforced by the type. */

import { accountEn } from './account-en'
import type { Dictionary } from './es'

export const en: Dictionary = {
  meta: {
    title: 'Allfit Space | Training and nutrition app',
    description:
      "Training and nutrition app: follow a programme for your goal, beat last time's sets and track your meals against your target. Free.",
    shareImageAlt:
      "Allfit Space, training and nutrition app: three screens of the app with a session in progress, today's workout and the day's meals.",
  },
  nav: {
    skip: 'Skip to content',
    label: 'Main',
    features: 'The app',
    programs: 'Programmes',
    privacy: 'Privacy',
    questions: 'Questions',
    language: 'Language',
    home: 'Allfit Space, home',
    join: 'Join the list',
    openMenu: 'Open the menu',
    closeMenu: 'Close the menu',
    menu: 'Sections of the page',
  },
  stores: {
    soon: 'Coming soon on',
    appStore: 'App Store',
    googlePlay: 'Google Play',
    download: 'Get it on',
  },
  hero: {
    lines: ['BEAT', 'YOUR LAST', 'SESSION.'],
    lead: 'A programme for your goal, every set logged and what you eat against your target. All in one app, so your next session beats this one.',
    join: 'Join the waitlist',
    note: 'Free. Coming soon to the App Store and Google Play.',
    sessionAlt:
      'Pull session in progress: four sets of pull-ups at 35 kg, against 32.5 kg last time.',
    today: {
      label: '4 of 4 sets',
      value: '35 kg × 6, today',
      previous: '32.5 last time',
    },
  },
  features: {
    title: ['FROM THE FIRST SET', 'TO THE LAST BITE.'],
    cards: {
      day: {
        title: 'YOUR WEEK, AT A GLANCE',
        text: "What's on today and how far into the week you are.",
        alt: "Today's session, a pull day with 4 exercises and 14 sets, and the week below it: 1 of 4 sessions, 48 minutes, 16 sets and 7 tonnes lifted.",
      },
      set: {
        title: 'EVERY SET COUNTS',
        text: 'See what you lifted last time and beat it, set by set.',
        alt: 'Four sets of pull-ups logged at 35 kg for 6, beside the 32.5 kg of last time.',
      },
      food: {
        title: 'WHAT YOU EAT, AGAINST YOUR GOAL',
        text: "The day's calories and macros against the goal that comes with your programme.",
        alt: "The day's food: 1,086 kcal left to the minimum, with 91 g of protein, 150 g of carbs and 46 g of fat.",
      },
    },
  },
  programs: {
    title: ['A PROGRAMME', 'FOR YOUR GOAL.'],
    lead: "Tell it what you want to achieve and how much you've trained, and the app suggests where to start. Strength, hypertrophy, running or getting moving again.",
    items: {
      strength: { goal: 'STRENGTH', name: 'Basic strength', meta: '3 days · 8 weeks' },
      muscle: { goal: 'HYPERTROPHY', name: 'Upper and lower', meta: '4 days · 10 weeks' },
      race: { goal: 'RUNNING', name: 'Running base', meta: '3 days · 8 weeks' },
      start: { goal: 'GETTING MOVING', name: 'Start moving', meta: '3 days · 6 weeks' },
    },
  },
  privacy: {
    title: ['YOUR DATA', 'IS YOURS.'],
    lead: 'Your gym and your coach see only what you accept, category by category. And you take it back whenever you want, without losing anything of yours.',
    alt: 'What you share screen: each gym with the categories it can see.',
    demo: {
      label: 'Your gym sees',
      hint: 'Try changing it',
      items: {
        training: {
          name: 'Your training with them',
          alt: 'In Allfit Studio: what Ana lifts in the deadlift, squat, row, bench press and pull-ups, and how much it went up.',
        },
        body: {
          name: 'Your measurements and photos',
          alt: 'In Allfit Studio: Ana’s weight, waist, hips and body fat, and one photo she chose to show.',
        },
        meals: {
          name: 'Your meals',
          alt: 'In Allfit Studio: the calories, protein, carbohydrates and fat of Ana’s three meals in a day.',
        },
      },
      on: 'Sees it',
      off: 'Does not see it',
    },
    pillars: [
      {
        title: 'Nothing is shared on its own',
        text: 'Accepting a gym shows it nothing. You decide whether it sees your training with them, your measurements and photos, or your meals.',
      },
      {
        title: 'Cut it off whenever you want',
        text: 'Tap “Remove” and they stop seeing it at once. If you end things with a gym, it stops seeing you that day. What you shared until then is frozen: it opens only through an audited case, for a reason such as a dispute or a legal obligation, and you can take that back too.',
      },
      {
        title: 'You leave with everything',
        text: 'If you leave a gym, your programmes, your sets and your records stay in your account, and you pick up where you left off.',
      },
    ],
  },
  pro: {
    title: ['DOES YOUR GYM', 'PAY FOR ALLFIT STUDIO?', 'PRO IS INCLUDED.'],
    highlight: 'ALLFIT STUDIO',
    text: 'The app is free. Allfit Pro gives you unlimited programmes and all your progress in detail. If your gym or your coach has a paid Allfit Studio plan, Pro is included while you stay with them.',
    alt: 'A woman swings a kettlebell, blurred by the movement, against a teal light.',
  },
  studio: {
    title: 'Do you run a gym or coach others?',
    text: 'Invite your clients, assign their programme and follow them from Allfit Studio.',
    cta: 'Discover Allfit Studio',
  },
  questions: {
    title: ['YOUR QUESTIONS,', 'ANSWERED.'],
    items: {
      alone: {
        question: 'Do I need a gym or a coach?',
        answer:
          'No. You train on your own, with a programme from the app or with your own routines. If a gym or a coach invites you, you join with this same account.',
      },
      beginner: {
        question: 'Is it for me if I am just starting?',
        answer:
          'Yes. You say what you want to achieve and how much you have trained, and the app suggests a programme for your level, from three days a week.',
      },
      free: {
        question: 'What is free and what does Allfit Pro add?',
        answer:
          'For free you log your workouts and your meals, follow a selection of programmes, keep up to three routines of your own and see your last month. With Allfit Pro you get every programme, unlimited routines and all of your history.',
      },
      history: {
        question: 'Can I bring my workouts from another app?',
        answer:
          'Yes, from Hevy. You export your history, import it into Allfit Space and carry on without starting from zero.',
      },
      phones: {
        question: 'Which phones does it work on?',
        answer: "On iPhone and Android. Join the waitlist and we'll let you know when it opens.",
      },
    },
  },
  closing: {
    title: ['EVERY WEEK,', 'A LITTLE MORE.'],
  },
  waitlist: {
    title: ['BE AMONG', 'THE FIRST 100.'],
    lead: "Join the waitlist and we'll let you know when Allfit Space opens. The first 100 people to confirm their email become its Founding Members.",
  },
  form: {
    nameLabel: 'Your name',
    emailLabel: 'Your email',
    consent: 'I authorise Allfit One to process my data under its [privacy policy].',
    submit: 'Join the list',
    pending: 'One moment…',
    errorNameEmpty: 'Enter your name to join.',
    errorEmailEmpty: 'Enter your email to join.',
    errorEmailInvalid: 'Check the email: it needs the form name@email.com.',
    errorConsent: 'We need your authorisation to add you.',
    failed: "We couldn't add you. Try again or write to us at {email}.",
    joinedTitle: 'One step to go, {name}.',
    joinedBody:
      'We sent an email to {email}. Open it and confirm: your place on the list counts from then.',
    joinedSpam: "Can't find it? Look in spam or promotions.",
    reset: 'Use another email',
    errorEmailDisposable:
      "That's a disposable address. Use one you check: your confirmation goes there.",
    rateLimited: 'Too many attempts from this connection. Try again in an hour.',
    listedTitle: 'You were already on the list, {name}.',
    listedBody:
      "We wrote to {email} again: that email has the link to your place on the list, or the link to confirm if you haven't yet.",
  },
  founding: {
    title: 'Founding Members',
    rows: [
      {
        term: 'Your number',
        value:
          'From #001 to #100, in the order you confirm your email. It stays on your Allfit Space profile.',
      },
      {
        term: 'Early access',
        value: 'You get into Allfit Space before launch, in a closed beta.',
      },
      {
        term: 'Allfit Pro',
        value:
          "The founder price on the monthly plan, for life as long as you don't cancel. It's yours if you subscribe within 6 months of launch.",
      },
    ],
  },
  waitlistPage: {
    meta: {
      title: 'Waitlist | Allfit Space',
      description:
        'Join the Allfit Space waitlist: the first 100 people to confirm their email become Founding Members.',
      shareImageAlt:
        "Allfit Space waitlist: three screens of the app with a session in progress, today's workout and the day's meals.",
    },
    title: ['THE FIRST 100 ARE', 'FOUNDING MEMBERS.'],
    highlight: 'FOUNDING MEMBERS',
    lead: "Join the waitlist and we'll let you know when Allfit Space opens. If you're among the first 100 people to confirm their email, you join as a Founding Member.",
    joinTitle: 'Join the waitlist',
    pro: {
      title: 'What Allfit Pro is',
      text: 'Allfit Space is free. Allfit Pro is its optional subscription: unlimited programmes and all your progress in detail.',
      rows: [
        {
          term: 'If your gym pays for Allfit Studio',
          value:
            "If your gym or your coach has a paid Allfit Studio plan, Allfit Pro is included while you stay with them. Studio's free plan doesn't include it.",
        },
        {
          term: 'Your data',
          value:
            'Controlling it is never paid for. Deciding what you share and with whom is free on every plan.',
        },
        {
          term: 'If you go back to the free plan',
          value:
            'Nothing is deleted. On the free plan you see your last month; with Allfit Pro you see it all again.',
        },
      ],
    },
    terms: {
      title: 'Terms',
      items: [
        'Founding Members are the first 100 people who join the waitlist and confirm their email. Their number, from #001 to #100, follows the order in which they confirm it.',
        "Your number is reserved from the moment you confirm your email. To activate it, create your Allfit Space account with the same email during the closed beta or within 7 days of launch. If you don't create it in that time, your number passes to the next person on the list.",
        "The founder price applies to the monthly Allfit Pro plan if you subscribe within 6 months of launch, and stays yours while you don't cancel, even if the price goes up. If you cancel, you lose it; a failed payment while the store retries it is not a cancellation.",
        "The status is personal and can't be transferred. You only lose it if you delete your account or for proven fraud.",
        "Disposable emails don't count.",
        'Nothing is drawn by lot: places go by order.',
      ],
    },
  },
  // What a client invitation email opens (TECH-360). Private: never indexed.
  invitationLink: {
    meta: {
      title: 'Your invitation | Allfit Space',
      description: 'Open your gym’s invitation in Allfit Space.',
    },
    opening: 'Opening your invitation…',
    phoneTitle: 'Your invitation is waiting in the app',
    phoneBody:
      'A gym invited you to train with them. Open it in Allfit Space to see what they propose and decide on each thing.',
    open: 'Open in Allfit Space',
    noAppTitle: 'Don’t have the app yet?',
    noAppBody: 'Install it and open this link again from the email.',
    computerTitle: 'Open it on your phone',
    computerBody:
      'Invitations are decided in the Allfit Space app. Open this same email on your phone and tap the link there.',
    computerNoAppBody: 'Install it on your phone and open the link again from the email.',
    expiry: 'The invitation expires after 7 days. Nothing is shared until you decide in the app.',
    computerExpiry: 'The invitation expires after 7 days.',
    invalidTitle: 'This link is incomplete',
    invalidBody:
      'Open it straight from your invitation email. If it still doesn’t work, ask your gym to send it again.',
    home: 'Go to Allfit Space',
  },
  linkPages: {
    checking: 'Checking your link…',
    failedTitle: "We couldn't check your link.",
    failedBody: 'Try again in a moment. If it keeps happening, write to us at {email}.',
    rateLimited: 'Too many attempts from this connection. Try again in an hour.',
    retry: 'Try again',
    home: 'Go to Allfit Space',
    confirm: {
      meta: {
        title: 'Confirm your email | Allfit Space',
        description: 'Confirm your email so your place on the Allfit Space waitlist counts.',
      },
      pending: 'Confirming your email…',
      confirmedTitle: 'Email confirmed.',
      confirmedBody:
        "Your place on the list counts from now. We'll write to this address when Allfit Space opens.",
      foundingTitle: 'You’re Founding Member {number}.',
      foundingBody:
        'Your email is confirmed and your number is reserved. To activate it, create your Allfit Space account with this same email during the closed beta or within 7 days of launch. We’ll write to this address when you can create it.',
      foundingAlreadyBody:
        'Your email was already confirmed and your number is still reserved. To activate it, create your Allfit Space account with this same email during the closed beta or within 7 days of launch.',
      alreadyTitle: 'Your email was already confirmed.',
      alreadyBody:
        "Your place on the list still counts. We'll write to you when Allfit Space opens.",
    },
    place: {
      meta: {
        title: 'Your place on the list | Allfit Space',
        description: 'Your place on the Allfit Space waitlist.',
      },
      title: 'Your place on the list',
      body: "Your place on the list still counts. We'll write to you when Allfit Space opens.",
      foundingLabel: 'Founding Member',
      unconfirmedTitle: 'Your email is not confirmed.',
      unconfirmedBody:
        'Find the Allfit Space email in your inbox and open its link: your place on the list counts from then.',
      leave: 'Leave the list',
    },
    leave: {
      meta: {
        title: 'Leave the list | Allfit Space',
        description: 'Leave the Allfit Space waitlist and delete your data.',
      },
      title: 'Are you sure you want to leave the list?',
      body: 'We delete your name and your email. You lose your place. It cannot be undone.',
      submit: 'Yes, leave the list',
      pending: 'Leaving…',
      stay: 'Stay on the list',
      leftTitle: 'You left the list.',
      leftBody:
        'We deleted your data and every link we sent you stopped working. If you change your mind, you can join again.',
      join: 'Join again',
    },
    invalid: {
      title: 'This link no longer works.',
      body: "It may be incomplete, expired, or belong to someone who left the list. Enter your email and, if it's on the list, we'll send you a new one.",
      emailEmpty: 'Enter your email to get the link.',
      submit: 'Send me a new link',
      sentTitle: 'Check your email.',
      sentBody: 'If {email} is on the list, an email with a new link reaches you within minutes.',
    },
  },
  account: accountEn,
  nvidia: {
    member: 'Allfit One is a member of NVIDIA Inception.',
    trademark:
      '© 2026 NVIDIA, the NVIDIA logo, and NVIDIA Inception are trademarks and/or registered trademarks of NVIDIA Corporation in the U.S. and other countries.',
    alt: 'NVIDIA Inception Program',
  },
  footer: {
    terms: 'Terms',
    privacy: 'Privacy',
    analytics: 'Analytics',
    studio: 'Allfit Studio',
    rights: '© 2027 Allfit One',
    newWindow: 'Opens in a new tab.',
  },
}
