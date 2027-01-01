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
    uses: 'What it does',
    how: 'How it works',
    audience: 'Who it is for',
    privacy: 'Privacy',
    questions: 'Questions',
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
    screen:
      'The dashboard of Allfit Gym in Allfit Studio: 55 active clients, 86% adherence in the last week and the clients who joined and left each month.',
    lead: 'The software for trainers, studios and gyms. You build the programs, see what each client logs and adjust in time.',
    cta: 'Start with Studio',
  },
  uses: {
    title: 'What Studio does for you.',
    items: {
      progress: {
        title: 'You know if each client is progressing.',
        text: 'Their loads and their sessions, week by week.',
        shot: 'The progress of a client in Allfit Studio: her best weight in each exercise and how much it went up, such as 120 kg in the back squat, 7.5 kg more.',
      },
      library: {
        title: 'Build it once, assign it many times.',
        text: 'Your workouts and programs stay in your library.',
        shot: 'The library of Allfit Gym with four published programs, such as an 8-week hypertrophy one with 32 sessions.',
      },
      team: {
        title: 'Your team knows who they look after.',
        text: 'Who takes care of each client and who covers for them.',
        shot: 'The clients each professional of Allfit Gym looks after: Laura Gómez 14, Andrés Ruiz 11 and four more.',
      },
      business: {
        title: 'You see how the business is doing.',
        text: 'Active clients, who joins, who leaves and the plans you sell.',
        shot: 'The plans Allfit Gym sells, each with its monthly price, such as an unlimited one at $120,000 COP.',
      },
    },
  },
  audience: {
    title: 'Who Studio is for.',
    items: {
      solo: {
        title: 'Independent trainers',
        text: 'Your clients, their programs and their progress in one place, without spreadsheets or loose chats.',
      },
      studio: {
        title: 'Studios',
        text: 'Your whole team works with the same programs, and each coach sees the clients they look after.',
      },
      gym: {
        title: 'Gyms',
        text: 'Your coaches, their clients and the plans you sell, with a dashboard that says how it is all going.',
      },
    },
  },
  how: {
    title: ['From the plan', 'to what happened.'],
    shots: {
      invite:
        'Invitation to a client: her email and what the gym asks to see, her training and her body progress.',
      versions:
        'A four-week program: lower body, upper body, full body and mobility, each session with its version.',
      agenda: 'A client’s schedule: four sessions done and one planned, each with its date.',
      adjust: 'Back squat adjusted for one client: the routine asks for 40 kg and it becomes 45.',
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
    shots: {
      training: 'A permission a client granted: her training with the gym.',
      body: 'A permission she withdrew: her body progress, with the date she stopped sharing it.',
      team: 'Who looks after a client: Laura Gómez, and Andrés Ruiz while he covers for her. Being in charge is not having permission.',
      history:
        'Frozen history of Mateo Rojas: the cut-off date, the purpose, the justification and the deadline of the case.',
    },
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
  },
  questions: {
    title: 'Your questions, answered.',
    items: {
      clients: {
        question: 'What do my clients need?',
        answer:
          'The Allfit Space app, which is free. There they follow the program you assign, log every set and decide what to share with you.',
      },
      team: {
        question: 'Can I work with my team?',
        answer:
          'Yes. You invite each person and give them their role. Each coach sees the clients assigned to them, and only what those clients share.',
      },
      install: {
        question: 'Do I have to install anything?',
        answer: 'No. Studio opens in the browser, on a computer or on a phone.',
      },
      start: {
        question: 'How do I start?',
        answer:
          'You create your account, invite your clients and assign their program. If you already train with Space, you sign in with that same account.',
      },
    },
  },
  closing: {
    title: ['Your next client', 'starts with an invitation.'],
    cta: 'Start with Studio',
    note: 'Your Allfit One account works in both Studio and Space.',
    shot: 'The email your client receives, in Spanish: «Allfit Gym wants to train you», with a button to review the invitation.',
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
    ended: {
      inactivity: 'Your session ended due to inactivity.',
      elsewhere: 'You signed out in another tab.',
      unfinished: 'We couldn’t close your previous session.',
      retry: 'Try again',
    },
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
    rights: '© 2027 Allfit One',
  },
}
