/**
 * What Allfit Studio tells AI assistants about itself, served at `/llms.txt`:
 * the facts in English, the summary in both languages and where to read more.
 *
 * Every statement is already public on the landing, on Allfit Space's or in the
 * legal documents: when one of them changes, change it here too. The company
 * as a whole is described at www.allfit.one/llms.txt.
 */

import { dictionaryFor } from '@/content'

import { legalUrl } from './legal'
import type { Locale } from './locale'
import { alternates, PARENT_SITE_URL, SITE_NAME } from './site'

const SPACE_SITE_URL = 'https://space.allfit.one'

export function llmsText(): string {
  const { modules } = dictionaryFor('en')
  const summary = (locale: Locale) => dictionaryFor(locale).meta.description
  const landing = (locale: Locale) => alternates(locale).canonical

  return `# ${SITE_NAME}

> ${summary('en')}

> ${summary('es')}

${SITE_NAME} is the web software of Allfit One for personal trainers, studios and gyms. Their clients train in Allfit Space, the Allfit One app.

## What it manages

${Object.values(modules.items)
  .map(({ name, description }) => `- ${name}: ${description}`)
  .join('\n')}

## How it works

- The trainer or gym invites a client. The relationship starts when the person accepts the invitation in Allfit Space.
- The trainer builds templates, assigns a program and adjusts it. Every version is kept.
- Every session the client logs appears next to what was planned.

## Who controls the data

- Accepting an invitation shares nothing on its own. The person chooses what the organization sees, category by category: training, progress, nutrition or health context.
- The person can withdraw a category whenever they want.
- Each team member sees only the people assigned to them, and only what those people share. Being an owner or an administrator grants no access on its own.
- If the relationship ends, the organization stops seeing the person and receives nothing new. What was shared up to that day is frozen: it opens only through an audited case, and the person can withdraw it.

## Payments

- Every payment goes through the business's own payment gateway. Allfit One does not receive or handle that money.
- The clients of a business on a paid Allfit Studio plan have Allfit Pro, the optional subscription of Allfit Space, included.

## Pages in English

- [${SITE_NAME}](${landing('en')})
- [Allfit Space](${SPACE_SITE_URL}/en)
- [Allfit One: information for AI](${PARENT_SITE_URL}/en/ai-information)
- [Terms and conditions](${legalUrl('en', 'terms')})
- [Privacy policy](${legalUrl('en', 'privacy')})

## Páginas en español

- [${SITE_NAME}](${landing('es')})
- [Allfit Space](${SPACE_SITE_URL}/es)
- [Allfit One: información para IA](${PARENT_SITE_URL}/es/ai-information)
- [Términos y condiciones](${legalUrl('es', 'terms')})
- [Política de privacidad](${legalUrl('es', 'privacy')})
`
}
