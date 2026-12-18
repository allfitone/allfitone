import type { Dictionary } from '../es'

export const erasure: Dictionary['erasure'] = {
  title: 'Delete my account',
  lead: 'Your account closes on all your devices and your gyms stop seeing your data. This cannot be undone.',
  deleted: {
    label: 'What is deleted',
    training: 'Your workouts, routines and programs',
    body: 'Your body measurements and photos',
    health: 'Your health',
    nutrition: 'Your meals and their photos',
    identity: 'Your name, email, phone and username',
  },
  kept: {
    label: 'What we keep for 10 years, without your name',
    payments: 'Your payments',
    consents: 'What you authorized and who saw your data',
    note: 'Nobody uses it: it only serves as proof if the law asks for it.',
  },
  store: {
    title: 'Your subscription keeps charging',
    charging: (store) => `Deleting your account does not cancel Pro on ${store}. Cancel it there.`,
    open: (store) => `Open ${store}`,
    unknown:
      'If you pay for Pro through Apple or Google Play, cancel it there: deleting your account does not stop the charge.',
  },
  erase: 'Delete my account',
  confirm: {
    title: 'Delete your account?',
    body: 'It is deleted right now and nothing that is deleted can be recovered.',
    yes: 'Yes, delete',
    no: 'Cancel',
  },
  refused: {
    'owns-organization':
      'You own a gym in Allfit Studio. Transfer or close it there before deleting your account.',
    'platform-role':
      'Your account has a role on the Allfit team. Ask for it to be removed before deleting the account.',
  },
  failed: 'We could not delete your account. Check your connection and try again.',
  done: {
    title: 'We deleted your account',
    kept: (day) =>
      `We keep your payments and what you authorized, without your name, until ${day}.`,
    closed: 'Your account is closed on all your devices.',
    held: 'Part of it is held for a legal process; we will delete it when that ends.',
    unconfirmed:
      'We could not confirm that your account was deleted. If you can still sign in, try again from Profile.',
  },
}
