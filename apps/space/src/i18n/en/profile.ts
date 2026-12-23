import type { Dictionary } from '../es'

export const profile: Dictionary['profile'] = {
  title: 'Profile',
  fitnessIdActive: 'Fitness ID active',
  signedOutLocally:
    "We signed you out on this phone. We couldn't reach the server, so sign out again once you're online.",
  badge: { soon: 'Soon', active: 'Active' },
  readFailed: "We couldn't load all of your profile. Please try again.",
  loadingPlan: 'Loading your plan…',
  loadingGyms: 'Loading your gyms…',
  groups: {
    you: 'You',
    account: 'Account',
    gyms: 'Your gyms',
    privacy: 'Privacy',
    plan: 'Plan and payments',
  },
  rows: {
    progress: { title: 'Progress', caption: 'Your training, week by week' },
    body: { title: 'Body', caption: 'Weight, measurements and photos' },
    fitness: { title: 'Fitness profile', caption: 'Your goal, how you train and with what' },
    health: { title: 'Pain and limitations', caption: 'Only visible to those with permission' },
    identity: { title: 'Identity and access', caption: 'Fitness ID, email, phone and password' },
    notifications: { title: 'Notifications', caption: 'What we tell you about and where' },
    preferences: { title: 'Preferences', caption: 'Kilos, kilometers and language' },
    gym: { caption: 'Includes Allfit Pro for you' },
    noGym: { title: 'No gym', caption: 'If a gym invites you, it shows up here' },
    pastRelationships: { title: 'Past relationships', caption: 'The ones that have ended' },
    sharing: { title: 'What you share', caption: 'By gym and category' },
    deleteData: { title: 'Delete my account', caption: 'What is deleted and what is kept' },
    plan: { title: 'Your plan' },
    payments: { title: 'Your payments' },
    gymPlans: {
      title: 'Gym plans',
      caption: 'What your gym offers and what you pay for',
    },
  },
  planCaption: {
    paidWith: (store) => `Pro · paid through ${store}`,
    byGym: 'Pro · included by your gym',
    free: 'Free · no cost',
  },
  paymentsCaption: {
    fromGym: 'No payments: your plan comes from your gym',
    withStore: (store) => `Your Allfit Pro charges through ${store}`,
    plain: 'Your Allfit Pro charges',
  },
  planCard: { free: 'Free plan' },
  teaser: {
    label: 'Allfit Pro. Your full history, your progress and AI. Compare Free and Pro',
    title: 'Take your progress further',
    body: 'All your history, your measurements and AI',
    go: 'See Pro',
  },
  signOut: 'Sign out',
  version: (version) => `Version ${version} · Allfit Space`,
  unsynced: {
    title: 'You have an unfinished workout',
    unsent: (sets) => {
      if (sets === 0)
        return "You made changes that haven't been sent. If you sign out now, they are lost."
      return sets === 1
        ? "You have 1 set that hasn't been sent. If you sign out now, it is lost."
        : `You have ${sets} sets that haven't been sent. If you sign out now, they are lost.`
    },
    saved: 'What you logged is already saved. You can pick it up when you sign back in.',
    back: 'Back to the workout',
    signOutAnyway: 'Sign out anyway',
  },
}
