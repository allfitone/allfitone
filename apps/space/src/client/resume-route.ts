/**
 * Where to go once a credential has just been accepted.
 *
 * Sign-in and email verification both hardcoded `/onboarding/age`, so every login
 * put the person back on the adult declaration no matter how far they had got — the
 * one step that cannot even be changed. The opening screen had the right answer all
 * along; this is that answer, in one place, so a third entry point cannot get it
 * wrong again.
 *
 * An unreadable answer goes to the opening, which asks again and says when there is no
 * connection. It used to land on the adult declaration, which asked a person who finished
 * long ago for her age and could never save it (TECH-430).
 */

import {
  resolveOnboardingRoute,
  type OnboardingProgress,
  type OnboardingRoute,
} from './onboarding-steps'

export const OPENING_ROUTE = '/'

export async function routeAfterAuthentication(
  read: () => Promise<OnboardingProgress>,
): Promise<OnboardingRoute | typeof OPENING_ROUTE> {
  try {
    return resolveOnboardingRoute(await read())
  } catch {
    return OPENING_ROUTE
  }
}
