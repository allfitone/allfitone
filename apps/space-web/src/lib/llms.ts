/**
 * What Allfit Space tells AI assistants about itself, served at `/llms.txt`:
 * the facts in English, the summary in both languages and where to read more.
 *
 * Every statement is already public on this site or in the legal documents:
 * when one of them changes, change it here too. The company as a whole is
 * described at www.allfit.one/llms.txt.
 */

import { dictionaryFor } from '@/content'

import { legalUrl } from './legal'
import type { Locale } from './locale'
import { alternates, CONTACT_EMAIL, PARENT_SITE_URL, SITE_NAME } from './site'
import { WAITLIST_PATH } from './waitlist'

const STUDIO_SITE_URL = 'https://studio.allfit.one'

export function llmsText(): string {
  const summary = (locale: Locale) => dictionaryFor(locale).meta.description
  const page = (locale: Locale, path = '') => alternates(locale, path).canonical

  return `# ${SITE_NAME}

> ${summary('en')}

> ${summary('es')}

${SITE_NAME} is the Allfit One app for people who train, on their own or with a professional. Trainers and gyms work with them from Allfit Studio.

## What it does

- Suggests a programme from the person's goal and experience: strength, hypertrophy, running or getting moving again.
- Logs every set and shows what the person lifted last time.
- Compares the day's calories and macros with the goal that comes with their programme.
- Shows the day's session and the progress of the week.
- Builds a card to share after a workout: a record, the muscles worked or a photo.

## Who controls the data

- Accepting a gym's invitation shares nothing on its own. The person chooses what each gym or coach sees, category by category.
- They can withdraw an access whenever they want.
- If they leave a gym, their programmes, sets and records stay in their account.

## Price

- ${SITE_NAME} is free.
- Allfit Pro is its optional subscription: unlimited programmes and all of the progress in detail.
- Allfit Pro is included for the clients of a gym or coach on a paid Allfit Studio plan, while they stay with them. The free plan of Allfit Studio does not include it.
- Deciding what to share and with whom is free on every plan.

## How to join

- ${SITE_NAME} has an open waitlist. The first 100 people to confirm their email become its Founding Members.
- Contact: ${CONTACT_EMAIL}

## Pages in English

- [${SITE_NAME}](${page('en')})
- [Waitlist](${page('en', WAITLIST_PATH)})
- [Allfit Studio](${STUDIO_SITE_URL}/en)
- [Allfit One: information for AI](${PARENT_SITE_URL}/en/ai-information)
- [Terms and conditions](${legalUrl('en', 'terms')})
- [Privacy policy](${legalUrl('en', 'privacy')})

## Páginas en español

- [${SITE_NAME}](${page('es')})
- [Lista de espera](${page('es', WAITLIST_PATH)})
- [Allfit Studio](${STUDIO_SITE_URL}/es)
- [Allfit One: información para IA](${PARENT_SITE_URL}/es/ai-information)
- [Términos y condiciones](${legalUrl('es', 'terms')})
- [Política de privacidad](${legalUrl('es', 'privacy')})
`
}
