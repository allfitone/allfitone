/** The landing's words in English. The shape is set by `es.ts`. */

import type { Dictionary } from './es'

export const en: Dictionary = {
  meta: {
    title: 'Allfit Studio | Software for personal trainers and gyms',
    description:
      'Bring your clients, their training programs and every session they log into one panel. For personal trainers, studios and gyms.',
    shareImageAlt:
      'Allfit Studio, software for personal trainers and gyms: a client’s sheet compares what was planned with what was logged, between the week’s sessions and what a client shares.',
  },
  nav: {
    label: 'Main',
    how: 'How it works',
    privacy: 'Privacy',
    modules: 'Modules',
    language: 'Language',
    enter: 'Sign in',
    skip: 'Skip to content',
    openMenu: 'Open the menu',
    closeMenu: 'Close the menu',
    menu: 'Sections of the page',
  },
  links: {
    newTab: '(opens in a new tab)',
  },
  partialLogout: {
    title: 'You were signed out on this device',
    description:
      'We could not confirm the whole remote sign-out. If you sign in again, complete the access with the identity provider once more.',
  },
  expiredAccess: {
    title: 'Signing in took too long',
    description:
      'For security, each sign-in attempt expires after 10 minutes. If you already created your account, it is still there: sign in again to continue.',
    action: 'Sign in again',
  },
  expiredGateway: {
    title: 'Connecting Mercado Pago took too long',
    description:
      'For security, each attempt to connect the payment account expires after 10 minutes. Nothing was saved: open Billing and connect it again.',
  },
  hero: {
    title: ['Your clients', 'train.', 'You see every', 'session.'],
    shots: {
      weeks:
        'Progress screen of Ana Álvarez in Allfit Studio: sessions, time, sets and volume of each week.',
      sets: 'Result of one of Ana Álvarez’s sessions: every set with its reps, its load and its effort.',
      lifts: 'What Ana Álvarez is lifting: her best load in each movement and how much it went up.',
    },
    lead: 'Allfit Studio brings together your clients, their programs and what they log in every session. Compare the plan with what happened and adjust without losing the thread.',
    cta: 'Start with Studio',
    account: 'Already have an account?',
    signIn: 'Sign in',
  },
  people: {
    title: 'People',
    laura: 'Session logged',
    camilo: 'Accepted your invitation',
    valentina: 'Program assigned',
  },
  sheet: {
    program: 'Strength · Program v3 · Week 4',
    shared: 'Shares their training and progress with you',
    columns: { exercise: 'Exercise', planned: 'Plan', logged: 'Logged' },
    exercises: {
      squat: 'Back squat',
      bench: 'Bench press',
      row: 'Barbell row',
      deadlift: 'Romanian deadlift',
    },
    changes: { bench: 'One set fewer', row: 'Two more reps' },
    footer: 'Logged today, 07:42',
  },
  sharing: {
    yours: 'What they share with you',
    shared: 'Shared',
    notShared: 'Not shared',
    categories: {
      training: 'Training',
      progress: 'Progress',
      nutrition: 'Nutrition',
      health: 'Health context',
    },
  },
  how: {
    title: ['From the plan', 'to what happened.'],
    shots: {
      invite:
        'Clients screen of Allfit Gym, with the «Invite client» button and six active people.',
      versions:
        'Programme «Fuerza general · bloque de otoño» assigned to a client: version 3, six of eight sessions done.',
      week: 'A client’s prescription: what the routine asks for and what her coach adjusted for her.',
    },
    steps: {
      invite: {
        title: 'Invite your clients',
        text: 'The relationship starts when the person accepts your invitation in Allfit Space. They choose what to share with you.',
      },
      versions: {
        title: 'Assign their program',
        text: 'Build templates, assign them and adjust them without losing what came before: every version is kept.',
      },
      week: {
        title: 'Compare and adjust',
        text: 'Every logged session appears next to what you planned. You see the whole week and where to adjust.',
      },
    },
    versions: {
      template: 'Upper and lower body',
      current: 'Current',
      notes: {
        v3: 'Assigned on October 14',
        v2: 'More pulling volume',
        v1: 'Starting point',
      },
    },
    week: {
      title: 'This week',
      count: '3 of 4 sessions',
      days: { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat' },
      note: 'Saturday not logged · review next week’s load',
    },
  },
  privacy: {
    title: ['You only see what', 'they share.'],
    shot: 'Ana Álvarez’s card: she authorized her training and her health context, and withdrew her body progress.',
    lead: 'Each person decides which categories your organization sees and can withdraw them whenever they want. Studio respects that on every screen.',
    pillars: {
      consent: {
        title: 'Each person decides',
        text: 'Accepting your invitation shares nothing on its own. The person chooses what you see, category by category.',
      },
      purpose: {
        title: 'Your team sees only what it needs',
        text: 'Each team member sees the people assigned to them, and only what those people share. Being an owner or an administrator grants no access on its own.',
      },
      history: {
        title: 'Their history is theirs',
        text: 'If the relationship ends, your organization stops seeing them and receives nothing new. What they shared up to that day is frozen: it opens only through an audited case, for a reason such as a dispute or a legal obligation, and they can withdraw it whenever they like.',
      },
    },
  },
  modules: {
    title: ['What you manage', 'from Studio.'],
    shot: 'Home screen of Allfit Studio at Allfit Gym: active clients, the week’s adherence and what is pending.',
    lead: 'What you keep in spreadsheets and chats today, in one place.',
    items: {
      people: {
        name: 'People',
        description: 'Invitations, relationships and client follow-up',
      },
      training: {
        name: 'Training',
        description: 'Templates, programs, assignments and version history',
      },
      progress: {
        name: 'Progress',
        description: 'Logged sessions, adherence and shared results',
      },
      team: { name: 'Team', description: 'Members, roles and permissions' },
      plans: {
        name: 'Plans',
        description:
          'Plans you sell and active subscriptions. Every payment goes through your own payment gateway.',
      },
    },
    space: {
      title: 'Your clients train in Allfit Space',
      text: 'There they follow the program you assign, log every set and decide what to share with you.',
      cta: 'Discover Allfit Space',
    },
  },
  closing: {
    title: ['Your next client', 'starts with an invitation.'],
    cta: 'Start with Studio',
    note: 'Your Allfit One account works in both Studio and Space.',
    shot: '«Invite a person» form: their email and what you want to be able to see.',
    price: {
      label: 'Pricing',
      text: 'Write to us and we will tell you the price for your case.',
      cta: 'Talk to sales',
    },
  },
  signIn: {
    metaTitle: 'Allfit Studio | Sign in',
    home: 'Allfit Studio, home',
    title: 'Sign in to Studio',
    email: 'Email',
    emailPlaceholder: 'name@yourstudio.co',
    invalidEmail: 'Enter a full email address, for example name@yourstudio.co.',
    password: 'Password',
    missingPassword: 'Enter your password.',
    showPassword: 'Show password',
    hidePassword: 'Hide password',
    forgot: 'Forgot it?',
    submit: 'Sign in',
    working: 'One moment…',
    wrongCredentials: 'That email and password do not match.',
    rateLimited: 'Too many attempts. Wait a few minutes and try again.',
    unavailable: 'We could not reach Studio. Try again in a moment.',
    or: 'or',
    google: 'Continue with Google',
    noAccount: 'No account yet?',
    createAccount: 'Create one',
    legalLead: 'By continuing you accept the Allfit One documents:',
    terms: 'Terms',
    privacy: 'Privacy policy',
    panel: {
      pill: 'For trainers and gyms',
      title: 'Start your day in Studio',
      lead: 'Three steps to get your clients training with you.',
      steps: ['Create your account or sign in', 'Invite your clients', 'Assign their program'],
    },
  },
  signUp: {
    metaTitle: 'Allfit Studio | Create account',
    title: 'Create your account',
    submit: 'Create account',
    ruleLabel: 'Your password needs',
    rules: ['A lowercase letter', 'An uppercase letter', 'A number', 'Eight characters or more'],
    weakPassword: 'Your password is missing what is still grey.',
    hasAccount: 'Already have an account?',
    signIn: 'Sign in',
    panel: {
      title: 'Create your Studio account',
      lead: 'It is the same Allfit One account: if you already train with Space, use it.',
    },
    code: {
      title: 'Enter the code',
      sentTo: 'We sent it to',
      sentNote: 'It has 6 digits and expires in a few minutes.',
      label: '6-digit code',
      submit: 'Verify and sign in',
      incomplete: 'Enter all 6 digits of the code.',
      wrong: 'That code is wrong or has expired.',
      changeEmail: 'Change email',
      panel: {
        title: 'Check your inbox',
        lead: 'We confirm the email is yours before opening your workspace.',
      },
    },
  },
  passwordReset: {
    metaTitle: 'Allfit Studio | Reset password',
    title: 'Reset your password',
    lead: 'Enter the email you use to sign in to Studio.',
    submit: 'Send link',
    back: 'Back to sign in',
    sentTitle: 'Check your inbox',
    sentBody:
      'If that email has an account, a link to change the password is on its way. Changing it signs out your other sessions.',
    panel: {
      title: 'Get back in',
      lead: 'We send you a link to set a new password.',
    },
  },
  footer: {
    nvidia: 'Allfit One is a member of NVIDIA Inception.',
    terms: 'Terms',
    privacy: 'Privacy',
    analytics: 'Analytics',
    analyticsPreferences: 'Analytics preferences',
    rights: '© 2026 Allfit One',
  },
}
