import { describe, expect, test } from 'bun:test'

import {
  ceilingRows,
  modelName,
  monthName,
  roleName,
  spendMessage,
  spendTiles,
  type AssistantSpend,
} from './assistant-spend'

const spend: AssistantSpend = {
  generated_at: '2026-12-27T15:00:00.000Z',
  day: '2026-12-27',
  month_starts_on: '2026-12-01',
  previous_month_starts_on: '2026-11-01',
  total: { month_requests: 1412, today_usd: 0.0021, month_usd: 10.864, previous_month_usd: 0 },
  lines: [],
  ceilings: [
    { role: 'signal-response', today_usd: 0.0021, usd_a_day: 5 },
    { role: 'weekly-summary', today_usd: 0, usd_a_day: null },
  ],
}

describe('what Spot spends (HU-BO-041)', () => {
  test('T-BO-UNIT-SPEND-01 a model reads by its commercial name, and an unknown one by its id', () => {
    expect(modelName('bedrock/us.anthropic.claude-sonnet-4-6')).toBe('Claude Sonnet 4.6')
    expect(modelName('bedrock/us.anthropic.claude-haiku-4-5-20251001-v1:0')).toBe(
      'Claude Haiku 4.5',
    )
    expect(modelName('bedrock/us.anthropic.claude-opus-5')).toBe('Claude Opus 5')
    expect(modelName('bedrock/us.anthropic.claude-sonnet-4-20250514-v1:0')).toBe('Claude Sonnet 4')
    expect(modelName('google/gemini-3.5-flash-lite')).toBe('gemini-3.5-flash-lite')
  })

  test('T-BO-UNIT-SPEND-02 a role reads as the feature it is, and a new one is not hidden', () => {
    expect(roleName('meal-suggestion')).toBe('Sugerencia de comida')
    expect(roleName('food-recognition')).toBe('Comida por foto')
    expect(roleName('chat')).toBe('chat')
  })

  test('T-BO-UNIT-SPEND-03 a month is a date: no time zone moves it', () => {
    expect(monthName('2026-12-01')).toBe('Diciembre')
    expect(monthName('2027-01-01')).toBe('Enero')
  })

  test('T-BO-UNIT-SPEND-04 the three amounts, and less than a cent never reads as free', () => {
    expect(spendTiles(spend).map(({ label, value }) => [label, value])).toEqual([
      ['Diciembre, hasta hoy', 'USD\u00a010,86'],
      ['Hoy', 'Menos de USD\u00a00,01'],
      ['Noviembre', 'USD\u00a00,00'],
    ])
    expect(spendTiles(spend)[0]?.note).toBe('1.412 peticiones a un modelo.')
    const once = { ...spend, total: { ...spend.total, month_requests: 1 } }
    expect(spendTiles(once)[0]?.note).toBe('Una petición a un modelo.')
  })

  test('T-BO-UNIT-SPEND-05 a ceiling says what was spent of it, and what has none says so', () => {
    expect(ceilingRows(spend).map(({ label, detail }) => `${label}: ${detail}`)).toEqual([
      'Propuestas y avisos: Hasta USD\u00a05,00. Hoy: menos de USD\u00a00,01.',
      'Resumen semanal: Sin tope. Hoy: USD\u00a00,00.',
    ])
  })

  test('T-BO-UNIT-SPEND-07 the ceiling nearest to be reached today is read first', () => {
    const busy = {
      ...spend,
      ceilings: [
        { role: 'meal-suggestion', today_usd: 0.05, usd_a_day: 5 },
        { role: 'signal-response', today_usd: 0.41, usd_a_day: 5 },
      ],
    }
    expect(ceilingRows(busy).map(({ role }) => role)).toEqual([
      'signal-response',
      'meal-suggestion',
    ])
  })

  test('T-BO-UNIT-SPEND-06 a failure is said in words', () => {
    expect(spendMessage('forbidden')).toContain('«Ver métricas de plataforma»')
    expect(spendMessage('anything')).toBe('No se pudo leer el gasto.')
  })
})
