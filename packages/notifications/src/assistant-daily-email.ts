/**
 * The email that tells a professional the assistant left something for them in Studio
 * (ADR-057, decision 11; HU-STUDIO-091, criterion 5; TECH-416).
 *
 * At most one a day reaches each professional in each gym. It says that there is a
 * proposal or an alert, in which gym, and how many things wait, and nothing of what they
 * are: no client, no exercise, no figure of anybody's training. What the assistant found
 * is read in Studio, where the professional is signed in and PostgreSQL decides what they
 * may see.
 *
 * It carries a link, unlike what a person is sent about her own data: the link opens
 * Studio's home of that gym, which asks for the session before it shows anything.
 *
 * It does not say where the email is turned off. The switch exists in the API
 * (`OP-ITL-026`) and Studio has no screen for it yet; the sentence comes with that screen.
 *
 * The assistant's commercial name appears here, in copy, and nowhere else in this file.
 */

import { type EmailLanguage, escapeHtml, invitationEmailHtml } from './email-shell.js'

const WORDS = {
  es: {
    proposal: {
      subject: (gym: string) => `Spot dejó una propuesta para ti en ${gym}`,
      opening: (gym: string) =>
        `Spot revisó el entrenamiento de tus clientes en ${gym} y dejó una propuesta lista para que la revises.`,
      unchanged: 'Nada cambia en el plan de tu cliente hasta que la confirmes.',
    },
    alert: {
      subject: (gym: string) => `Spot dejó un aviso para ti en ${gym}`,
      opening: (gym: string) =>
        `Spot revisó el entrenamiento de tus clientes en ${gym} y dejó un aviso para ti.`,
      unchanged: 'Es solo un aviso: no cambia nada en el plan de tu cliente.',
    },
    one: 'Es lo único que tienes por revisar.',
    several: (waiting: number) =>
      `En total tienes ${waiting} por revisar, entre propuestas y avisos.`,
    action: 'Abrir Allfit Studio',
    frequency: 'Recibes como máximo un correo como este al día por gimnasio.',
    detailLabel: 'GIMNASIO',
  },
  en: {
    proposal: {
      subject: (gym: string) => `Spot left a proposal for you at ${gym}`,
      opening: (gym: string) =>
        `Spot reviewed your clients’ training at ${gym} and left a proposal ready for you to review.`,
      unchanged: 'Nothing changes in your client’s plan until you confirm it.',
    },
    alert: {
      subject: (gym: string) => `Spot left a note for you at ${gym}`,
      opening: (gym: string) =>
        `Spot reviewed your clients’ training at ${gym} and left a note for you.`,
      unchanged: 'It’s only a note: nothing changes in your client’s plan.',
    },
    one: 'It’s the only thing you have to review.',
    several: (waiting: number) =>
      `In all you have ${waiting} to review, between proposals and notes.`,
    action: 'Open Allfit Studio',
    frequency: 'You get at most one email like this a day per gym.',
    detailLabel: 'GYM',
  },
} as const

export function renderAssistantDailyEmail(input: {
  /** What opened the email: the first proposal or alert of the professional's day. */
  first: 'proposal' | 'alert'
  /** Everything that waits for them in this gym, this one included. */
  waiting: number
  organizationName: string
  /** Studio's home of that gym. */
  studioUrl: string
  brandAssetUrl: string
  /** Theirs when they chose one; Spanish otherwise. */
  locale?: EmailLanguage
}): { subject: string; text: string; html: string } {
  const locale = input.locale ?? 'es'
  const words = WORDS[locale]
  const opened = words[input.first]
  const waits = input.waiting > 1 ? words.several(input.waiting) : words.one
  const organization = escapeHtml(input.organizationName)
  return {
    subject: opened.subject(input.organizationName),
    text: [
      `${opened.opening(input.organizationName)} ${waits}`,
      opened.unchanged,
      `${words.action}: ${input.studioUrl}`,
      words.frequency,
    ].join('\n\n'),
    html: invitationEmailHtml({
      language: locale,
      product: 'Studio',
      title: opened.subject(organization),
      preheader: escapeHtml(`${waits} ${opened.unchanged}`),
      heading: opened.subject(organization),
      lead: `${opened.opening(organization)} ${escapeHtml(waits)}`,
      detailLabel: words.detailLabel,
      detailValue: organization,
      actionLabel: words.action,
      actionUrl: escapeHtml(input.studioUrl),
      brandAssetUrl: input.brandAssetUrl,
      note: `${escapeHtml(opened.unchanged)} ${escapeHtml(words.frequency)}`,
    }),
  }
}
