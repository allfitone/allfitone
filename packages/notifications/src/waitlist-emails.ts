/**
 * The Allfit Space waitlist emails (epic TECH-290).
 *
 * - **Confirmation** (TECH-293, HU-SP-116). The person confirms their address, and
 *   their place counts from then. The one click it asks for comes first.
 * - **Already on the list** (TECH-292, criterion 4). Somebody joined with an address
 *   that was already on the list. The form shows nothing about the person behind it,
 *   so the answer goes here instead, to the inbox only they read, with the way to
 *   their place on the list. An address that never confirmed should get the
 *   confirmation email again rather than this one.
 * - **Founding Member** (TECH-298, HU-SP-118). The person holds one of the hundred
 *   numbers. It says which, that it is reserved, and what activates it. The same email
 *   goes to whoever inherits a number, so it never says they were among the first.
 *
 * All carry the way out (TECH-323): a link to leave the list, which deletes the sign-up.
 *
 * The list had referrals until the owner dropped them in December 2026: a code, a link
 * to share, a count and levels that earned months of Allfit Pro. None of that is said
 * here any more. What a Founding Member gets (the number, the early access, the founder
 * price) is not part of that and stays as it was.
 *
 * The page of the person's place holds a bearer token, and so does the way out: whoever
 * gets a forwarded email can delete the sign-up. So every email with the place on the
 * list says its links are theirs alone, in the HTML and in the plain text.
 *
 * `name` is the one the person gave when they first joined. The «already on the list»
 * email must not take it from the repeated sign-up, or anybody could put their own words
 * into a stranger's inbox by typing that stranger's address.
 *
 * These are the first emails in two languages: the one the person joined in.
 */

import { EMAIL_COLOR, type EmailLanguage, escapeHtml, invitationEmailHtml } from './email-shell.js'

/** What every waitlist email needs to address a person and take them to their pages. */
export interface WaitlistRecipient {
  language: EmailLanguage
  /** The name given when they first joined. */
  name: string
  brandAssetUrl: string
  /** The page of their place on the list. Its token is a bearer credential. */
  placePageUrl: string
  /** The page that leaves the list. It carries the same private token. */
  leaveUrl: string
}

const WORDS = {
  es: {
    placePage: 'Ver mi lugar en la lista',
    leave: (link: (label: string) => string) =>
      `Puedes ${link('salir de la lista de espera')} cuando quieras: al salir borramos tus datos.`,
    leaveText: 'Salir de la lista de espera y borrar tus datos',
    personal: 'Los enlaces de este correo son solo tuyos: no lo reenvíes ni los compartas.',
    confirmation: {
      subject: 'Confirma tu correo para la lista de Allfit Space',
      preheader: 'Tu lugar en la lista de espera cuenta desde que confirmas.',
      heading: (name: string) => `Confirma tu correo, ${name}`,
      lead: 'Así guardamos tu lugar en la lista de espera de Allfit Space. Tu lugar cuenta desde que confirmas, y las primeras 100 personas en confirmar son Founding Members.',
      action: 'Confirmar mi correo',
      expires: (date: string) => `El enlace vence el ${date}.`,
      note: 'Te escribimos a este correo cuando abra Allfit Space.',
      footerQuestion: '¿No te uniste tú?',
      footer: 'Ignora este correo: sin confirmar, esta dirección no cuenta en la lista de espera.',
    },
    listed: {
      subject: 'Ya estás en la lista de espera de Allfit Space',
      preheader: 'Esta dirección ya estaba en la lista. Tu lugar sigue igual.',
      heading: (name: string) => `Ya estás en la lista, ${name}`,
      lead: 'Esta dirección ya estaba en la lista de espera de Allfit Space, así que no la inscribimos otra vez. Tu lugar sigue igual.',
      note: 'Ese botón abre tu página en la lista. Es solo tuya: no reenvíes este correo ni compartas ese enlace.',
      footerQuestion: '¿No pediste este correo?',
      footer: 'No tienes que hacer nada. Alguien escribió esta dirección en la lista de espera.',
    },
    founding: {
      subject: (number: string) => `Eres Founding Member ${number} de Allfit Space`,
      preheader: 'Tu número queda reservado. Adentro está cómo activarlo.',
      heading: (name: string) => `Eres Founding Member, ${name}`,
      lead: (number: string) =>
        `Tienes uno de los 100 lugares de Founding Member de la lista de espera de Allfit Space. Tu número es el ${number} y queda reservado para ti.`,
      numberLabel: 'TU NÚMERO',
      numberText: 'Tu número',
      note: 'Para activarlo, crea tu cuenta en Allfit Space con este mismo correo durante la beta cerrada o en los 7 días siguientes al lanzamiento. Te escribimos a este correo cuando puedas crearla.',
      footerQuestion: '¿Por qué recibes este correo?',
      footer: 'Porque confirmaste este correo en la lista de espera de Allfit Space.',
    },
    text: {
      placePage: 'Ver mi lugar en la lista (solo para ti, no lo compartas)',
    },
  },
  en: {
    placePage: 'See my place on the list',
    leave: (link: (label: string) => string) =>
      `You can ${link('leave the waitlist')} whenever you like: leaving deletes your data.`,
    leaveText: 'Leave the waitlist and delete your data',
    personal: 'The links in this email are yours alone: don’t forward it or share them.',
    confirmation: {
      subject: 'Confirm your email for the Allfit Space waitlist',
      preheader: 'Your place on the waitlist counts once you confirm.',
      heading: (name: string) => `Confirm your email, ${name}`,
      lead: 'That keeps your place on the Allfit Space waitlist. Your place counts from the moment you confirm, and the first 100 people to confirm are Founding Members.',
      action: 'Confirm my email',
      expires: (date: string) => `The link expires on ${date}.`,
      note: 'We’ll email you here when Allfit Space opens.',
      footerQuestion: 'Didn’t sign up?',
      footer: 'Ignore this email: without confirming, this address doesn’t count on the waitlist.',
    },
    listed: {
      subject: 'You’re already on the Allfit Space waitlist',
      preheader: 'This address was already on the list. Your place stays the same.',
      heading: (name: string) => `You’re already on the list, ${name}`,
      lead: 'This address was already on the Allfit Space waitlist, so we didn’t add it again. Your place stays the same.',
      note: 'That button opens your page on the list. It’s yours alone: don’t forward this email or share that link.',
      footerQuestion: 'Didn’t ask for this?',
      footer: 'You don’t need to do anything. Someone entered this address on the waitlist.',
    },
    founding: {
      subject: (number: string) => `You’re Founding Member ${number} of Allfit Space`,
      preheader: 'Your number is reserved. How to activate it is inside.',
      heading: (name: string) => `You’re a Founding Member, ${name}`,
      lead: (number: string) =>
        `You hold one of the 100 Founding Member places on the Allfit Space waitlist. Your number is ${number}, and it’s reserved for you.`,
      numberLabel: 'YOUR NUMBER',
      numberText: 'Your number',
      note: 'To activate it, create your Allfit Space account with this same email during the closed beta or within 7 days of launch. We’ll email you here when you can create it.',
      footerQuestion: 'Why are you getting this email?',
      footer: 'Because you confirmed this email on the Allfit Space waitlist.',
    },
    text: {
      placePage: 'See my place on the list (just for you, don’t share it)',
    },
  },
} as const

/**
 * The confirmation email (TECH-293). `expiresAt` is when the confirmation link stops
 * working; it is printed as a Bogotá date, where the list is, so a link that dies late
 * at night is not shown as lasting into the next day.
 *
 * It asks for the one click and nothing else: no fact to show, so no dark panel.
 */
export function renderWaitlistConfirmationEmail(
  input: WaitlistRecipient & { confirmationUrl: string; expiresAt: Date },
): { subject: string; text: string; html: string } {
  const words = WORDS[input.language]
  const copy = words.confirmation
  const name = escapeHtml(input.name)
  const expires = copy.expires(formatExpiry(input.expiresAt, input.language))
  return {
    subject: copy.subject,
    text: [
      `${copy.heading(input.name)}.`,
      copy.lead,
      `${copy.action}: ${input.confirmationUrl}\n${expires}`,
      copy.note,
      `${copy.footerQuestion} ${copy.footer}`,
      `${words.leaveText}: ${input.leaveUrl}`,
    ].join('\n\n'),
    html: invitationEmailHtml({
      language: input.language,
      product: 'Space',
      title: copy.subject,
      preheader: copy.preheader,
      heading: copy.heading(name),
      lead: copy.lead,
      actionFirst: true,
      actionLabel: copy.action,
      actionUrl: escapeHtml(input.confirmationUrl),
      actionNote: expires,
      brandAssetUrl: input.brandAssetUrl,
      note: copy.note,
      footerQuestion: copy.footerQuestion,
      footer: `${copy.footer} ${leaveSentence(input)}`,
    }),
  }
}

/**
 * The email that answers a repeated sign-up (TECH-292, criterion 4): the address was
 * already on the list, and its one action opens the person's place on it.
 */
export function renderWaitlistListedEmail(input: WaitlistRecipient): {
  subject: string
  text: string
  html: string
} {
  const words = WORDS[input.language]
  const copy = words.listed
  const name = escapeHtml(input.name)
  return {
    subject: copy.subject,
    text: [
      `${copy.heading(input.name)}.`,
      copy.lead,
      words.personal,
      `${words.text.placePage}: ${input.placePageUrl}`,
      `${copy.footerQuestion} ${copy.footer}`,
      `${words.leaveText}: ${input.leaveUrl}`,
    ].join('\n\n'),
    html: invitationEmailHtml({
      language: input.language,
      product: 'Space',
      title: copy.subject,
      preheader: copy.preheader,
      heading: copy.heading(name),
      lead: copy.lead,
      actionLabel: words.placePage,
      actionUrl: escapeHtml(input.placePageUrl),
      brandAssetUrl: input.brandAssetUrl,
      note: copy.note,
      footerQuestion: copy.footerQuestion,
      footer: `${copy.footer} ${leaveSentence(input)}`,
    }),
  }
}

/** «Eres Founding Member» (TECH-298): the number is the one fact, in the dark panel. */
export function renderWaitlistFoundingEmail(
  input: WaitlistRecipient & { foundingNumber: number },
): { subject: string; text: string; html: string } {
  const words = WORDS[input.language]
  const copy = words.founding
  const name = escapeHtml(input.name)
  const number = foundingNumberLabel(input.foundingNumber)
  return {
    subject: copy.subject(number),
    text: [
      `${copy.heading(input.name)}.`,
      copy.lead(number),
      `${copy.numberText}: ${number}`,
      copy.note,
      words.personal,
      `${words.text.placePage}: ${input.placePageUrl}`,
      `${copy.footerQuestion} ${copy.footer}`,
      `${words.leaveText}: ${input.leaveUrl}`,
    ].join('\n\n'),
    html: invitationEmailHtml({
      language: input.language,
      product: 'Space',
      title: copy.subject(number),
      preheader: copy.preheader,
      heading: copy.heading(name),
      lead: copy.lead(number),
      detailLabel: copy.numberLabel,
      detailValue: number,
      actionLabel: words.placePage,
      actionUrl: escapeHtml(input.placePageUrl),
      brandAssetUrl: input.brandAssetUrl,
      note: `${copy.note} ${words.personal}`,
      footerQuestion: copy.footerQuestion,
      footer: `${copy.footer} ${leaveSentence(input)}`,
    }),
  }
}

/** «#037»: three digits, as the badge writes it. */
export function foundingNumberLabel(value: number): string {
  return `#${String(value).padStart(3, '0')}`
}

/** The way out, as the last sentence of the footer. */
function leaveSentence(input: WaitlistRecipient): string {
  return WORDS[input.language].leave(
    (label) =>
      `<a href="${escapeHtml(input.leaveUrl)}" target="_blank" style="color:${EMAIL_COLOR.textSecondary};text-decoration:underline;">${label}</a>`,
  )
}

function formatExpiry(expiresAt: Date, language: EmailLanguage): string {
  return new Intl.DateTimeFormat(language === 'es' ? 'es-CO' : 'en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'America/Bogota',
  }).format(expiresAt)
}
