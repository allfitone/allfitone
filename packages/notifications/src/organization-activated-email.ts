/**
 * Telling whoever created an organization in Studio that Allfit One activated it
 * (OP-ORG-026): from now on it takes clients.
 *
 * It answers the promise Studio makes on the first day, «we will write to you when you
 * can take clients». When an invitation was left ready it also says that it went, without
 * naming the person: the address belongs to somebody else.
 *
 * It leads to Studio's home of that organization, which asks for the session first.
 */

import { type EmailLanguage, escapeHtml, invitationEmailHtml } from './email-shell.js'

const WORDS = {
  es: {
    subject: (org: string) => `${org} ya puede recibir clientes`,
    active: 'Allfit One activó tu espacio.',
    invited: 'La invitación que dejaste lista ya salió para tu primer cliente.',
    invite: 'Ya puedes invitar a tus clientes: con su correo basta.',
    next: 'Cuando alguien acepte, lo verás en Clientes y podrás asignarle un programa.',
    action: 'Abrir Allfit Studio',
    detailLabel: 'TU ESPACIO',
  },
  en: {
    subject: (org: string) => `${org} can now take clients`,
    active: 'Allfit One activated your space.',
    invited: 'The invitation you left ready is on its way to your first client.',
    invite: 'You can invite your clients now: their email address is enough.',
    next: 'When somebody accepts, you’ll see them in Clients and can assign them a program.',
    action: 'Open Allfit Studio',
    detailLabel: 'YOUR SPACE',
  },
} as const

export function renderOrganizationActivatedEmail(input: {
  organizationName: string
  /** Whether activating sent the client invitation that waited. */
  clientInvited: boolean
  /** Studio's home of that organization. */
  studioUrl: string
  brandAssetUrl: string
  /** Theirs when they chose one; Spanish otherwise. */
  locale?: EmailLanguage
}): { subject: string; text: string; html: string } {
  const locale = input.locale ?? 'es'
  const words = WORDS[locale]
  const lead = `${words.active} ${input.clientInvited ? words.invited : words.invite}`
  const organization = escapeHtml(input.organizationName)
  return {
    subject: words.subject(input.organizationName),
    text: [lead, words.next, `${words.action}: ${input.studioUrl}`].join('\n\n'),
    html: invitationEmailHtml({
      language: locale,
      product: 'Studio',
      title: words.subject(organization),
      preheader: escapeHtml(lead),
      heading: words.subject(organization),
      lead: escapeHtml(lead),
      detailLabel: words.detailLabel,
      detailValue: organization,
      actionLabel: words.action,
      actionUrl: escapeHtml(input.studioUrl),
      brandAssetUrl: input.brandAssetUrl,
      note: escapeHtml(words.next),
    }),
  }
}
