/**
 * The email the team receives when a visitor writes from the contact page (`OP-CT-001`).
 *
 * It is a letter from the visitor, not a notice of ours: the message comes first, as it was
 * written, and a reply goes to whoever wrote it. So it has none of the layout our own emails
 * share, which the reply would quote back to them.
 */

import { escapeHtml, type EmailLanguage } from './email-shell.js'

const LANGUAGE_NAMES = { es: 'español', en: 'inglés' } as const

export function renderContactMessageEmail(message: {
  name: string
  email: string
  body: string
  language: EmailLanguage
}): { subject: string; text: string; html: string; replyTo: string } {
  const signature = `${message.name} · ${message.email}`
  const origin = `Enviado desde el formulario de contacto de www.allfit.one, en ${LANGUAGE_NAMES[message.language]}. Autorizó el tratamiento de sus datos.`
  return {
    subject: `Contacto: ${message.name}`,
    text: [message.body, signature, origin].join('\n\n'),
    html: [
      '<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;">',
      `<p style="margin:0 0 24px;white-space:pre-line;">${escapeHtml(message.body)}</p>`,
      `<p style="margin:0 0 24px;"><strong>${escapeHtml(signature)}</strong></p>`,
      `<p style="margin:0;font-size:13px;color:#536A73;">${escapeHtml(origin)}</p>`,
      '</div>',
    ].join('\n'),
    replyTo: message.email,
  }
}
