/** The landing's words in English. The shape is set by `es.ts`. */

import type { Dictionary } from './es'

export const en: Dictionary = {
  meta: {
    title: 'Allfit Studio | Software for personal trainers and gyms',
    description:
      'Bring your clients, their training programs and every session they log into one panel. For personal trainers, studios and gyms.',
    shareImageAlt:
      'Allfit Studio, software for personal trainers and gyms: a studio’s home panel, with its active clients, the week’s adherence and what it has pending.',
  },
  nav: {
    label: 'Main',
    how: 'How it works',
    audiences: 'Who it is for',
    privacy: 'Privacy',
    faq: 'Questions',
    language: 'Language',
    enter: 'Sign in',
    skip: 'Skip to content',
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
    title: ['Your clients,', 'your team,', 'one workspace.'],
    lead: 'Allfit Studio is the workspace for coaches, studios and gyms. Invite your clients, assign their program and follow what they log in Allfit Space, their app: only what each person chooses to share with you.',
    cta: 'Start with Studio',
    account: 'Already have an account?',
    signIn: 'Sign in',
    workspaceAlt:
      'The Allfit Studio home screen: 55 active clients, 86% adherence last week and the day’s pending items, such as clients with no professional assigned and unanswered invitations.',
  },
  how: {
    title: ['From the invitation', 'to the follow-up.'],
    steps: {
      invite: {
        title: 'You invite your clients',
        text: 'You write to them from Studio and choose what you would like to see. Each person accepts in their app, Allfit Space, and decides what to share with you, category by category.',
        alt: 'The form for inviting a client in Studio: their email and the categories you would like to see, such as training with you, body progress and health context.',
      },
      assign: {
        title: 'You assign their program',
        text: 'You build templates and programs in your Library and assign them to each client. Every version is kept, so adjusting never erases what came before.',
        alt: 'A program assigned to a client in Studio: its version, the sessions done, the schedule and the adjustments, with each scheduled session and its status.',
      },
      follow: {
        title: 'You follow their progress',
        text: 'In each client’s file you see the sessions they log, how they change week by week and what they are lifting.',
        alt: 'A client’s progress in Studio, week by week: sessions, time, working sets, volume and the muscles they landed on.',
      },
    },
  },
  audiences: {
    title: ['On your own', 'or with a team.'],
    lead: 'When you create your workspace you choose how you work, and you can grow it later.',
    solo: {
      title: 'If you work on your own',
      items: [
        'Your Library of templates and programs, with their versions.',
        'Each client’s file, with what they share with you.',
        'Home, with what is pending each day.',
      ],
    },
    team: {
      title: 'If you run a studio or a gym',
      items: [
        'Your team with roles: owner, administration, coaches and staff.',
        'Each coach sees the clients assigned to them.',
        'A dashboard with adherence, client arrivals and departures, and each professional’s clients.',
      ],
    },
    dashboardAlt:
      'The Studio dashboard: client adherence over the last eight weeks, arrivals and departures each month, and the clients each professional has.',
  },
  privacy: {
    title: ['You only see', 'what they share.'],
    lead: 'Each person decides which categories your organization sees and can withdraw them whenever they want. Studio respects that on every screen.',
    alt: 'A client’s file in Studio: what they authorized you to see, category by category, with what you can do and since when.',
    pillars: {
      consent: {
        title: 'Each person decides',
        text: 'Accepting your invitation shares nothing on its own. The person chooses what you see, category by category.',
      },
      purpose: {
        title: 'Your team sees only what it needs',
        text: 'Each member of your team sees the people assigned to them, and only what those people share. Being an owner or administrator grants no access on its own.',
      },
      history: {
        title: 'Their history is theirs',
        text: 'If the relationship ends, your organization stops seeing them and receives nothing new. What they shared up to that day is frozen: it opens only through an audited case, for a reason such as a dispute or a legal obligation, and they can withdraw it whenever they like.',
      },
    },
  },
  faq: {
    title: ['Frequently asked', 'questions.'],
    items: {
      clients: {
        question: 'What do my clients need?',
        answer:
          'The Allfit Space app and an account. Your invitation reaches them by email and they accept it in the app.',
      },
      visibility: {
        question: 'What do I see of each client?',
        answer:
          'Only what each person authorizes, category by category: their training with you, their measurements, their health context or what they eat. What they do not share does not appear.',
      },
      team: {
        question: 'Does it work for a gym with several coaches?',
        answer:
          'Yes. You invite your team, give each person a role and assign each client their professional. Each coach sees the clients in their care.',
      },
      solo: {
        question: 'And if I work on my own?',
        answer:
          'That too. When you create your workspace you choose «I work on my own» and you are the one responsible. You can grow it later.',
      },
      language: {
        question: 'What language is Studio in?',
        answer: 'The workspace is in Spanish.',
      },
      contact: {
        question: 'How do I reach you?',
        answer: 'Write to us at',
      },
    },
  },
  closing: {
    title: ['Your next client', 'starts with an invitation.'],
    cta: 'Start with Studio',
    note: 'Questions? Write to us at',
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
    contact: 'Contact',
    rights: '© 2026 Allfit One',
  },
}
