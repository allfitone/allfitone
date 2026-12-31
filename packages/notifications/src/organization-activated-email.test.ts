import { describe, expect, test } from 'bun:test'

import { renderOrganizationActivatedEmail } from './index.js'

const INPUT = {
  organizationName: 'Olivia Entrena',
  clientInvited: true,
  studioUrl: 'https://studio.allfit.one/organizations/01b50000-0000-7000-8000-000000000001',
  brandAssetUrl: 'https://studio.allfit.one/email/allfit-one-lockup-on-light.png',
}

describe('the email that says an organization may take clients (OP-ORG-026)', () => {
  test('T-NOT-ACTIVATED-UNIT-01 says it, says the invitation went and leads to Studio', () => {
    const { subject, text, html } = renderOrganizationActivatedEmail(INPUT)

    expect(subject).toBe('Olivia Entrena ya puede recibir clientes')
    expect(text).toContain('La invitación que dejaste lista ya salió para tu primer cliente.')
    expect(text).toContain(`Abrir Allfit Studio: ${INPUT.studioUrl}`)
    expect(html).toContain('<html lang="es">')
    expect(html).toContain(`href="${INPUT.studioUrl}"`)
  })

  test('T-NOT-ACTIVATED-UNIT-02 claims no invitation when none went', () => {
    const { text, html } = renderOrganizationActivatedEmail({ ...INPUT, clientInvited: false })

    expect(text).toContain('Ya puedes invitar a tus clientes')
    expect(`${text}${html}`).not.toContain('ya salió')
  })

  test('T-NOT-ACTIVATED-UNIT-03 speaks English to whoever chose it, and escapes the name', () => {
    const { subject, html } = renderOrganizationActivatedEmail({
      ...INPUT,
      organizationName: '<North & "South">',
      locale: 'en',
    })

    expect(subject).toBe('<North & "South"> can now take clients')
    expect(html).toContain('<html lang="en">')
    expect(html).not.toContain('<North')
  })
})
