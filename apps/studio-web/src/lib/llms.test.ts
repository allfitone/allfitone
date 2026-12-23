import { describe, expect, test } from 'bun:test'

import { dictionaryFor } from '@/content'

import { llmsText } from './llms'

describe('llmsText', () => {
  test('opens with the name and the summary in both languages', () => {
    const { description: en } = dictionaryFor('en').meta
    const { description: es } = dictionaryFor('es').meta
    expect(llmsText()).toStartWith(`# Allfit Studio\n\n> ${en}\n\n> ${es}\n`)
  })

  test('names the company in full and no internal product', () => {
    expect(llmsText()).not.toMatch(/Allfit(?! (One|Space|Studio|Pro)\b)/)
  })

  test('leaves no value unresolved', () => {
    expect(llmsText()).not.toMatch(/undefined|\[object/)
  })
})
