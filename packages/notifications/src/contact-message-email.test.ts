import { expect, test } from 'bun:test'

import { renderContactMessageEmail } from './contact-message-email.js'

const MESSAGE = {
  name: 'Ana <b>Ruiz</b>',
  email: 'ana@example.com',
  body: 'Hola:\nTengo un gimnasio & quiero <script>verlo</script>.',
  language: 'es',
} as const

test('the team reads the message as it was written, and a reply goes to who wrote it', () => {
  const email = renderContactMessageEmail(MESSAGE)

  expect(email.subject).toBe('Contacto: Ana <b>Ruiz</b>')
  expect(email.replyTo).toBe('ana@example.com')
  expect(email.text).toStartWith(`${MESSAGE.body}\n\nAna <b>Ruiz</b> · ana@example.com\n\n`)
  expect(email.text).toContain('en español')
  expect(renderContactMessageEmail({ ...MESSAGE, language: 'en' }).text).toContain('en inglés')
})

test('nothing a visitor writes is markup in the email', () => {
  const { html } = renderContactMessageEmail(MESSAGE)

  expect(html).not.toContain('<script>')
  expect(html).not.toContain('<b>')
  expect(html).toContain('gimnasio &amp; quiero &lt;script&gt;')
  // The lines survive without turning into markup of their own.
  expect(html).toContain('white-space:pre-line')
})
