import { describe, expect, test } from 'bun:test'

import { renderAssistantNoticeEmail } from './index.js'

// What a reader sees: the shell keeps names together with non-breaking spaces.
const readable = (html: string) => html.replaceAll('&nbsp;', ' ')

const BRAND = 'https://space.allfit.one/email/allfit-one-lockup-on-light.png'
const KINDS = ['assistant_proposal', 'assistant_alert'] as const
const LOCALES = ['es', 'en'] as const

// Everything a reader is shown: the subject, the plain text and the page without its markup.
function shown(rendered: { subject: string; text: string; html: string }): string {
  const body = rendered.html.slice(rendered.html.indexOf('<body'))
  const visible = readable(body.replace(/<[^>]*>/g, ' ').replace(/&[#a-z0-9]+;/gi, ' '))
  return `${rendered.subject}\n${rendered.text}\n${visible}`
}

describe('the email of what the assistant left (TECH-354, ADR-057 decision 11)', () => {
  test('T-NOT-ASSISTANT-UNIT-01 a proposal says that nothing changes unless she accepts it', () => {
    const rendered = renderAssistantNoticeEmail({
      kind: 'assistant_proposal',
      brandAssetUrl: BRAND,
    })

    expect(rendered.subject).toBe('Spot tiene una propuesta para tu rutina')
    expect(rendered.text).toContain('Nada cambia a menos que la aceptes')
    expect(rendered.text).toContain('en la app de Allfit Space')
    expect(readable(rendered.html)).toContain('<html lang="es">')
    expect(readable(rendered.html)).toContain('Nada cambia a menos que la aceptes')
    expect(readable(rendered.html)).toContain('LA PROPONE')
  })

  test('T-NOT-ASSISTANT-UNIT-02 an alert says it is only a notice and where to read it', () => {
    const rendered = renderAssistantNoticeEmail({ kind: 'assistant_alert', brandAssetUrl: BRAND })

    expect(rendered.subject).toBe('Spot tiene un aviso sobre tu entrenamiento')
    expect(rendered.text).toContain('no cambia nada en tu rutina')
    expect(rendered.text).toContain('en la app de Allfit Space')
    expect(readable(rendered.html)).toContain('AVISO DE')
  })

  test('T-NOT-ASSISTANT-UNIT-03 both speak English when she chose it', () => {
    const proposal = renderAssistantNoticeEmail({
      kind: 'assistant_proposal',
      brandAssetUrl: BRAND,
      locale: 'en',
    })
    const alert = renderAssistantNoticeEmail({
      kind: 'assistant_alert',
      brandAssetUrl: BRAND,
      locale: 'en',
    })

    expect(proposal.subject).toBe('Spot has a proposal for your routine')
    expect(proposal.text).toContain('Nothing changes unless you accept it')
    expect(alert.subject).toBe('Spot has a note about your training')
    expect(readable(alert.html)).toContain('<html lang="en">')
    for (const rendered of [proposal, alert]) {
      expect(`${rendered.subject} ${rendered.text}`).not.toMatch(
        /\b(tu|que|rutina|aviso)\b|ñ|á|é|ó/i,
      )
    }
  })

  test('T-NOT-ASSISTANT-UNIT-04 none carries a figure, a link or the name of anything she trains', () => {
    for (const kind of KINDS) {
      for (const locale of LOCALES) {
        const rendered = renderAssistantNoticeEmail({ kind, brandAssetUrl: BRAND, locale })
        expect(shown(rendered)).not.toMatch(/\d/)
        expect(rendered.text).not.toMatch(/https?:/)
        expect(rendered.html).not.toContain('afo-action')
      }
    }
  })
})
