import { describe, expect, test } from 'bun:test'

import { renderAssistantDailyEmail } from './index.js'

// What a reader sees: the shell keeps names together with non-breaking spaces.
const readable = (html: string) => html.replaceAll('&nbsp;', ' ')

const BRAND = 'https://studio.allfit.one/email/allfit-one-lockup-on-light.png'
const STUDIO = 'https://studio.allfit.one/organizations/019fa200-0000-7000-8000-000000000201'
const GYM = 'Allfit Gym'
const FIRSTS = ['proposal', 'alert'] as const
const LOCALES = ['es', 'en'] as const

// Every word a reader is shown: the subject, the plain text and the page without its markup.
// The address of the gym's home in Studio is where the link goes, and is left out.
function shown(rendered: { subject: string; text: string; html: string }): string {
  const body = rendered.html.slice(rendered.html.indexOf('<body'))
  const visible = readable(body.replace(/<[^>]*>/g, ' ').replace(/&[#a-z0-9]+;/gi, ' '))
  return `${rendered.subject}\n${rendered.text}\n${visible}`.replaceAll(STUDIO, '')
}

const email = (overrides: Partial<Parameters<typeof renderAssistantDailyEmail>[0]> = {}) =>
  renderAssistantDailyEmail({
    first: 'proposal',
    waiting: 1,
    organizationName: GYM,
    studioUrl: STUDIO,
    brandAssetUrl: BRAND,
    ...overrides,
  })

describe('the daily email of what the assistant left for a professional (TECH-416)', () => {
  test('T-NOT-ASSISTANT-UNIT-05 a proposal names the gym, says nothing changes until confirmed and leads to Studio', () => {
    const rendered = email()

    expect(rendered.subject).toBe('Spot dejó una propuesta para ti en Allfit Gym')
    expect(rendered.text).toContain('Nada cambia en el plan de tu cliente hasta que la confirmes')
    expect(rendered.text).toContain(`Abrir Allfit Studio: ${STUDIO}`)
    const html = readable(rendered.html)
    expect(html).toContain('<html lang="es">')
    expect(html).toContain('STUDIO')
    expect(html).toContain('GIMNASIO')
    expect(html).toContain(`href="${STUDIO}"`)
    expect(html).toContain('Abrir Allfit Studio')
  })

  test('T-NOT-ASSISTANT-UNIT-06 an alert says it is only a notice', () => {
    const rendered = email({ first: 'alert' })

    expect(rendered.subject).toBe('Spot dejó un aviso para ti en Allfit Gym')
    expect(rendered.text).toContain('Es solo un aviso: no cambia nada en el plan de tu cliente')
    expect(rendered.text).not.toContain('propuesta lista')
  })

  test('T-NOT-ASSISTANT-UNIT-07 it says how many things wait, and one is said without a number', () => {
    expect(email().text).toContain('Es lo único que tienes por revisar.')
    expect(shown(email())).not.toMatch(/\d/)

    const several = email({ waiting: 4 })
    expect(several.text).toContain('En total tienes 4 por revisar, entre propuestas y avisos.')
    expect(readable(several.html)).toContain('En total tienes 4 por revisar')
    // The count is the only figure anywhere in it.
    expect(
      shown(several)
        .match(/\d+/g)
        ?.every((figure) => figure === '4'),
    ).toBe(true)
  })

  test('T-NOT-ASSISTANT-UNIT-08 both speak English when the professional chose it', () => {
    const proposal = email({ locale: 'en', waiting: 3 })
    const alert = email({ locale: 'en', first: 'alert' })

    expect(proposal.subject).toBe('Spot left a proposal for you at Allfit Gym')
    expect(proposal.text).toContain('Nothing changes in your client’s plan until you confirm it')
    expect(proposal.text).toContain('In all you have 3 to review, between proposals and notes.')
    expect(proposal.text).toContain(`Open Allfit Studio: ${STUDIO}`)
    expect(alert.subject).toBe('Spot left a note for you at Allfit Gym')
    expect(alert.text).toContain('It’s the only thing you have to review.')
    expect(readable(alert.html)).toContain('<html lang="en">')
    expect(readable(alert.html)).toContain('GYM')
    for (const rendered of [proposal, alert]) {
      expect(`${rendered.subject} ${rendered.text}`).not.toMatch(
        /\b(tu|que|plan de|aviso|gimnasio)\b|ñ|á|é|ó/i,
      )
    }
  })

  test('T-NOT-ASSISTANT-UNIT-09 the name of a gym is written, never run', () => {
    const rendered = email({ organizationName: 'Box <b>&</b> "Fit"' })

    expect(rendered.subject).toBe('Spot dejó una propuesta para ti en Box <b>&</b> "Fit"')
    expect(rendered.html).not.toContain('<b>&</b>')
    expect(rendered.html).toContain('Box &lt;b&gt;&amp;&lt;/b&gt; &quot;Fit&quot;')
  })

  test('T-NOT-ASSISTANT-UNIT-10 none promises a switch, and each says how often it comes', () => {
    for (const first of FIRSTS) {
      for (const locale of LOCALES) {
        const rendered = email({ first, locale })
        // Where it is turned off is said when Studio has that screen.
        expect(shown(rendered)).not.toMatch(/apag|desactiv|turn (it )?off|unsubscribe|Mi cuenta/i)
        expect(rendered.text).toMatch(/al día por gimnasio|a day per gym/)
      }
    }
  })
})
