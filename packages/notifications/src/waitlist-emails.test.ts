import { describe, expect, test } from 'bun:test'

import {
  renderWaitlistConfirmationEmail,
  renderWaitlistFoundingEmail,
  renderWaitlistListedEmail,
} from './index.js'

// What a reader sees: the shell keeps names together with non-breaking spaces.
const readable = (html: string) => html.replaceAll('&nbsp;', ' ')

const BASE = {
  name: 'Laura',
  placePageUrl: 'https://space.allfit.one/es/waitlist/place#token=private-token',
  leaveUrl: 'https://space.allfit.one/es/waitlist/leave#token=private-token',
  brandAssetUrl: 'https://studio.allfit.one/email/allfit-one-lockup-on-light.png',
}

const CONFIRMATION = {
  ...BASE,
  confirmationUrl: 'https://space.allfit.one/es/waitlist/confirm?token=confirm-token',
  expiresAt: new Date('2026-11-16T15:00:00.000Z'),
}

// The dark panel is the only table the shell draws with a 16px radius.
const DARK_PANEL = 'border-radius:16px;border-collapse:separate;'

describe('waitlist confirmation email', () => {
  test('asks for the one click, in Spanish, and for nothing else', () => {
    const { subject, text, html } = renderWaitlistConfirmationEmail({
      ...CONFIRMATION,
      language: 'es',
    })

    expect(subject).toBe('Confirma tu correo para la lista de Allfit Space')
    expect(readable(html)).toContain('<html lang="es">')
    expect(readable(html)).toContain('Confirma tu correo, Laura')
    expect(readable(html)).toContain('SPACE')
    expect(readable(html)).toContain(
      'href="https://space.allfit.one/es/waitlist/confirm?token=confirm-token"',
    )
    expect(readable(html)).toContain('El enlace vence el 16 de noviembre de 2026.')
    expect(readable(html)).toContain('las primeras 100 personas en confirmar son Founding Members')
    expect(readable(html)).toContain('Te escribimos a este correo cuando abra Allfit Space.')
    expect(readable(html)).toContain('¿No te uniste tú?')
    expect(readable(html)).not.toContain('¿No esperabas esta invitación?')
    // No fact to show, so no dark panel under the action.
    expect(html).not.toContain(DARK_PANEL)

    expect(text).toContain(`Confirmar mi correo: ${CONFIRMATION.confirmationUrl}`)
    expect(text).toContain('El enlace vence el 16 de noviembre de 2026.')
  })

  test('speaks English to someone who joined in English', () => {
    const { subject, html } = renderWaitlistConfirmationEmail({
      ...CONFIRMATION,
      language: 'en',
    })

    expect(subject).toBe('Confirm your email for the Allfit Space waitlist')
    expect(readable(html)).toContain('<html lang="en">')
    expect(readable(html)).toContain('Confirm my email')
    expect(readable(html)).toContain('The link expires on 16 November 2026.')
    expect(readable(html)).toContain('We’ll email you here when Allfit Space opens.')
    expect(readable(html)).not.toContain('Confirmar')
    expect(readable(html)).not.toContain('VÁLIDA')
  })

  test('dates the expiry in Bogotá, so a link that dies at night is not shown lasting a day longer', () => {
    // 03:00 UTC on the 17th is 22:00 on the 16th in Bogotá.
    const { html } = renderWaitlistConfirmationEmail({
      ...CONFIRMATION,
      expiresAt: new Date('2026-11-17T03:00:00.000Z'),
      language: 'es',
    })

    expect(readable(html)).toContain('El enlace vence el 16 de noviembre de 2026.')
  })

  test('loads nothing from outside the logo origin', () => {
    const { html } = renderWaitlistConfirmationEmail({ ...CONFIRMATION, language: 'es' })
    const origins = new Set(
      [...html.matchAll(/(?:src="|url\(')(https?:\/\/[^/"']+)/g)].map((match) => match[1]),
    )

    expect([...origins]).toEqual(['https://studio.allfit.one'])
  })
})

describe('waitlist «already on the list» email', () => {
  test('says the place did not change, and opens the person’s place on the list', () => {
    const { subject, text, html } = renderWaitlistListedEmail({ ...BASE, language: 'es' })

    expect(subject).toBe('Ya estás en la lista de espera de Allfit Space')
    expect(readable(html)).toContain('Ya estás en la lista, Laura')
    expect(readable(html)).toContain('ya estaba en la lista de espera de Allfit Space')
    expect(readable(html)).toContain('Tu lugar sigue igual.')
    expect(readable(html)).toContain(`href="${BASE.placePageUrl}"`)
    expect(readable(html)).toContain('Ver mi lugar en la lista')
    expect(readable(html)).toContain('¿No pediste este correo?')
    expect(readable(html)).not.toContain('Confirmar mi correo')
    expect(html).not.toContain(DARK_PANEL)
    expect(text).toContain(`no lo compartas): ${BASE.placePageUrl}`)
  })

  test('never offers the private page as something to share', () => {
    const { html } = renderWaitlistListedEmail({ ...BASE, language: 'es' })

    // It is a link to open, once, and the copy says it is theirs alone.
    expect(html.split(BASE.placePageUrl).length - 1).toBe(1)
    expect(readable(html)).toContain(
      'Es solo tuya: no reenvíes este correo ni compartas ese enlace.',
    )
  })

  test('speaks English to someone who joined in English', () => {
    const { subject, html } = renderWaitlistListedEmail({ ...BASE, language: 'en' })

    expect(subject).toBe('You’re already on the Allfit Space waitlist')
    expect(readable(html)).toContain('<html lang="en">')
    expect(readable(html)).toContain('See my place on the list')
    expect(readable(html)).toContain('Didn’t ask for this?')
  })
})

describe('waitlist Founding Member email', () => {
  test('says the number, that it is reserved and how to activate it', () => {
    const { subject, text, html } = renderWaitlistFoundingEmail({
      ...BASE,
      foundingNumber: 37,
      language: 'es',
    })

    expect(subject).toBe('Eres Founding Member #037 de Allfit Space')
    expect(readable(html)).toContain('<html lang="es">')
    expect(readable(html)).toContain('Eres Founding Member, Laura')
    expect(readable(html)).toContain('TU NÚMERO')
    expect(readable(html)).toContain('#037')
    expect(readable(html)).toContain('queda reservado para ti')
    expect(readable(html)).toContain(
      'crea tu cuenta en Allfit Space con este mismo correo durante la beta cerrada o en los 7 días siguientes al lanzamiento',
    )
    expect(html).toContain(DARK_PANEL)
    expect(readable(html)).toContain(`href="${BASE.placePageUrl}"`)
    expect(readable(html)).toContain('Ver mi lugar en la lista')
    expect(readable(html)).toContain(`href="${BASE.leaveUrl}"`)
    expect(readable(html)).not.toContain('Confirmar mi correo')

    expect(text).toContain('Tu número: #037')
    expect(text).toContain(`no lo compartas): ${BASE.placePageUrl}`)
    expect(text).toContain(`Salir de la lista de espera y borrar tus datos: ${BASE.leaveUrl}`)
  })

  test('writes every number with three digits', () => {
    const first = renderWaitlistFoundingEmail({ ...BASE, foundingNumber: 1, language: 'es' })
    const last = renderWaitlistFoundingEmail({ ...BASE, foundingNumber: 100, language: 'es' })

    expect(first.subject).toBe('Eres Founding Member #001 de Allfit Space')
    expect(last.subject).toBe('Eres Founding Member #100 de Allfit Space')
  })

  test('speaks English to someone who joined in English', () => {
    const { subject, text, html } = renderWaitlistFoundingEmail({
      ...BASE,
      foundingNumber: 37,
      language: 'en',
    })

    expect(subject).toBe('You’re Founding Member #037 of Allfit Space')
    expect(readable(html)).toContain('<html lang="en">')
    expect(readable(html)).toContain('You’re a Founding Member, Laura')
    expect(readable(html)).toContain('YOUR NUMBER')
    expect(readable(html)).toContain(
      'with this same email during the closed beta or within 7 days of launch',
    )
    expect(text).toContain('Your number: #037')
  })

  test('escapes the name a person typed', () => {
    const { html } = renderWaitlistFoundingEmail({
      ...BASE,
      name: '<b>Laura</b>',
      foundingNumber: 37,
      language: 'es',
    })

    expect(html).not.toContain('<b>Laura</b>')
    expect(html).toContain('&lt;b&gt;Laura&lt;/b&gt;')
  })
})

describe('the list has no referrals', () => {
  // The owner dropped them in December 2026. What the first hundred get stayed.
  const emails = (language: 'es' | 'en') => [
    renderWaitlistConfirmationEmail({ ...CONFIRMATION, language }),
    renderWaitlistListedEmail({ ...BASE, language }),
    renderWaitlistFoundingEmail({ ...BASE, foundingNumber: 37, language }),
  ]

  test.each(['es', 'en'] as const)(
    'no %s email offers a code, a link to share, a count or a reward',
    (language) => {
      for (const { subject, text, html } of emails(language)) {
        for (const part of [subject, text, readable(html)]) {
          expect(part).not.toMatch(
            /referid|referral|invit|[?&]ref=|c[oó]digo|\bcode\b|Registrados|Signed up|Activos|Active:|nivel|level|premio|reward|Allfit Pro|merch/i,
          )
        }
      }
    },
  )

  test.each(['es', 'en'] as const)(
    'no %s email offers a direct channel with the team',
    (language) => {
      for (const { text, html } of emails(language)) {
        for (const part of [text, readable(html)]) {
          expect(part).not.toMatch(/canal|channel|equipo|\bteam\b/i)
        }
      }
    },
  )
})

describe('waitlist emails keep names whole', () => {
  test('so a narrow screen never splits Allfit from Space', () => {
    const { html } = renderWaitlistListedEmail({ ...BASE, language: 'en' })

    expect(html).toContain('the Allfit&nbsp;Space waitlist')
    expect(html).not.toContain('Allfit Space waitlist, so')
  })
})

describe('waitlist emails escape what a person typed', () => {
  test('in the name and every link', () => {
    const { html } = renderWaitlistConfirmationEmail({
      ...CONFIRMATION,
      name: '<b>Ana & "Co"</b>',
      confirmationUrl: 'https://space.allfit.one/es/waitlist/confirm?token=a&next="b"',
      leaveUrl: 'https://space.allfit.one/es/waitlist/leave?x="y"',
      language: 'es',
    })

    expect(readable(html)).not.toContain('<b>Ana')
    expect(readable(html)).toContain('&lt;b&gt;Ana &amp; &quot;Co&quot;&lt;/b&gt;')
    expect(readable(html)).toContain('token=a&amp;next=&quot;b&quot;')
    expect(readable(html)).toContain('leave?x=&quot;y&quot;')
  })
})

describe('an email with private links says they are personal', () => {
  test.each([
    ['es', 'no reenvíes este correo', 'no lo reenvíes ni los compartas'],
    ['en', 'don’t forward this email', 'don’t forward it or share them'],
  ] as const)('in %s, in the HTML and in the plain text', (language, listedHtml, warning) => {
    const listed = renderWaitlistListedEmail({ ...BASE, language })
    const founding = renderWaitlistFoundingEmail({ ...BASE, foundingNumber: 37, language })

    expect(readable(listed.html)).toContain(listedHtml)
    expect(listed.text).toContain(warning)
    expect(readable(founding.html)).toContain(warning)
    expect(founding.text).toContain(warning)
  })
})

describe('the way out of the waitlist', () => {
  test.each([
    ['confirmation', () => renderWaitlistConfirmationEmail({ ...CONFIRMATION, language: 'es' })],
    ['already on the list', () => renderWaitlistListedEmail({ ...BASE, language: 'es' })],
  ] as const)(
    'the %s email links to leaving, once, and says what leaving does',
    (_name, render) => {
      const { text, html } = render()

      expect(readable(html)).toContain(`<a href="${BASE.leaveUrl}"`)
      expect(html.split(BASE.leaveUrl).length - 1).toBe(1)
      expect(readable(html)).toContain('salir de la lista de espera</a> cuando quieras')
      expect(readable(html)).toContain('al salir borramos tus datos.')
      expect(text).toContain(`Salir de la lista de espera y borrar tus datos: ${BASE.leaveUrl}`)
    },
  )

  test('says it in English to someone who joined in English', () => {
    const { text, html } = renderWaitlistListedEmail({ ...BASE, language: 'en' })

    expect(readable(html)).toContain('leave the waitlist</a> whenever you like')
    expect(text).toContain(`Leave the waitlist and delete your data: ${BASE.leaveUrl}`)
  })
})
