import { describe, expect, test } from 'bun:test'

import { textFor } from '../i18n'
import {
  broughtLine,
  commitProgress,
  countsLine,
  doneBody,
  duplicatesLine,
  fileSize,
  importButton,
  importStatusLine,
  importTitle,
  issueLines,
  markLine,
  nameKey,
  namesSource,
  nameTally,
  progressFigures,
  rangeLine,
  refusalFor,
  sourceName,
  toReviewLine,
  trainedLine,
  type HistoryImport,
  type HistoryImportExercise,
  type HistoryImportPreview,
  type ImportedName,
} from './history-import'

const es = textFor('es')
const en = textFor('en')
const words = es.historyImport

const exercise = (overrides: Partial<HistoryImportExercise>): HistoryImportExercise => ({
  external_name: 'squat (barbell)',
  source_name: 'Squat (Barbell)',
  session_count: 12,
  set_count: 48,
  resolution: 'catalogue',
  movement: { id: '019f1000-0000-7000-8000-000000000001', name: 'Sentadilla con barra' },
  ...overrides,
})

const PREVIEW: HistoryImportPreview = {
  new_sessions: 357,
  duplicate_sessions: 0,
  first_started_local: '2023-01-02T07:16',
  last_started_local: '2026-12-23T15:09',
  exercises: [],
}

const staged = (overrides: Partial<HistoryImport> = {}): HistoryImport => ({
  id: '019e4000-0000-7000-8000-000000000601',
  source: 'hevy_csv',
  status: 'staged',
  timezone: 'America/Bogota',
  session_count: 357,
  set_count: 7590,
  imported_count: 0,
  pending_count: null,
  issues: [],
  created_at: '2026-11-03T15:00:00+00:00',
  committed_at: null,
  undone_at: null,
  expires_at: '2026-11-10T15:00:00+00:00',
  preview: PREVIEW,
  highlights: [],
  first_session_on: null,
  ...overrides,
})

const committed = (overrides: Partial<HistoryImport> = {}): HistoryImport =>
  staged({
    status: 'committed',
    imported_count: 357,
    expires_at: null,
    preview: null,
    first_session_on: '2023-01-02',
    ...overrides,
  })

const committing = (imported: number, pending: number): HistoryImport =>
  staged({ status: 'committing', imported_count: imported, pending_count: pending, preview: null })

const name = (overrides: Partial<ImportedName> = {}): ImportedName => ({
  source: 'hevy_csv',
  external_name: 'face pull',
  source_name: 'Face Pull',
  session_count: 58,
  set_count: 182,
  ...overrides,
})

describe('what the file was', () => {
  test('T-SPC-UNIT-IMP-03 a source is named as its app, and nothing is named for training here', () => {
    expect(sourceName('hevy_csv')).toBe('Hevy')
    expect(sourceName(null)).toBeNull()
    expect(sourceName('something_else')).toBeNull()
    expect(broughtLine('Legs I', 'hevy_csv', words)).toBe('Legs I · De Hevy')
    expect(broughtLine('Legs I', 'something_else', words)).toBe('Legs I · De otra app')
  })

  test('T-SPC-UNIT-IMP-04 a refused file says what happened and what to do, with its row', () => {
    expect(refusalFor({ code: 'unknown_format', path: '/content/1' }, words)).toEqual({
      title: 'Este archivo no es de Hevy',
      body: 'Elige el que sale de «Export Workouts». El de medidas no trae entrenamientos.',
    })
    expect(refusalFor({ code: 'unreadable_date', path: '/content/37' }, words).body).toBe(
      'Está en la fila 37. Expórtalo otra vez desde Hevy.',
    )
    expect(refusalFor({ code: 'malformed_csv', path: '/content' }, words).body).toBe(
      'Expórtalo otra vez desde Hevy.',
    )
    expect(refusalFor({ code: 'too_large', path: '/content' }, words).title).toBe(
      'El archivo es demasiado grande',
    )
    expect(refusalFor({ code: 'not_a_code', path: '/content' }, words)).toEqual(
      words.refusal.unreadable,
    )
    expect(refusalFor(undefined, words)).toEqual(words.refusal.unreadable)
  })

  test('T-SPC-UNIT-IMP-09 its size reads as a file manager says it', () => {
    expect(fileSize(908_412, words, 'es')).toBe('908 KB')
    expect(fileSize(300, words, 'es')).toBe('1 KB')
    expect(fileSize(1_240_000, words, 'es')).toBe('1,2 MB')
    expect(fileSize(1_240_000, en.historyImport, 'en')).toBe('1.2 MB')
  })
})

describe('the summary before importing', () => {
  test('T-SPC-UNIT-IMP-05 counts and the range read in each language, thousands in its own way', () => {
    expect(countsLine(staged(), words, 'es')).toBe('357 sesiones · 7.590 series')
    expect(countsLine(staged(), en.historyImport, 'en')).toBe('357 sessions · 7,590 sets')
    expect(countsLine(staged({ session_count: 1, set_count: 1 }), words, 'es')).toBe(
      '1 sesión · 1 serie',
    )
    expect(rangeLine(staged().preview, words, es.common)).toBe('Del 2 ene 2023 al 23 dic 2026')
    expect(
      rangeLine(
        {
          new_sessions: 1,
          duplicate_sessions: 0,
          first_started_local: '2026-08-04T07:00',
          last_started_local: '2026-08-04T19:00',
          exercises: [],
        },
        words,
        es.common,
      ),
    ).toBe('El 4 ago 2026')
    expect(rangeLine(null, words, es.common)).toBeNull()
  })

  test('T-SPC-UNIT-IMP-06 what is already in the history is said, and never imported twice', () => {
    const some = { ...PREVIEW, new_sessions: 12, duplicate_sessions: 1345 }
    expect(duplicatesLine(some, words, 'es')).toBe(
      '1.345 ya están en tu historial y no se duplican',
    )
    expect(importButton(some, words, 'es')).toBe('Importar 12 sesiones')

    const all = { ...PREVIEW, new_sessions: 0, duplicate_sessions: 357 }
    expect(duplicatesLine(all, words, 'es')).toBe('Todo esto ya está en tu historial')
    expect(importButton(all, words, 'es')).toBeNull()

    expect(duplicatesLine(PREVIEW, words, 'es')).toBeNull()
    expect(importButton(PREVIEW, words, 'es')).toBe('Importar 357 sesiones')
    expect(importButton({ ...some, new_sessions: 1 }, words, 'es')).toBe('Importar 1 sesión')
  })

  test('T-SPC-UNIT-IMP-07 what was left out is counted by what was wrong', () => {
    expect(
      issueLines(
        [
          { row: 4, code: 'unsupported_set' },
          { row: 9, code: 'unsupported_set' },
          { row: 12, code: 'empty_session' },
          { row: null, code: 'refused_session', started_local: '2026-02-02T09:00' },
        ],
        words,
        'es',
      ),
    ).toEqual([
      '2 series de distancia o tiempo no se importan',
      '1 sesión sin ejercicios no se importa',
      '1 sesión no se pudo guardar y quedó fuera',
    ])
    expect(issueLines([], words, 'es')).toEqual([])
  })

  test('T-SPC-UNIT-IMP-08 a suggestion nobody confirmed counts with the names that stay', () => {
    expect(
      nameTally([
        exercise({ resolution: 'catalogue' }),
        exercise({ external_name: 'row', resolution: 'chosen' }),
        exercise({ external_name: 'curl', resolution: 'suggested' }),
        exercise({ external_name: 'odd', resolution: 'unmatched', movement: null }),
      ]),
    ).toEqual({ recognised: 2, byName: 2 })
    expect(nameTally([])).toEqual({ recognised: 0, byName: 0 })
  })
})

describe('an import in the list', () => {
  test('T-SPC-UNIT-IMP-11 each status says where it stands', () => {
    expect(importStatusLine(staged(), words, 'es')).toBe('Lista para importar')
    expect(importStatusLine(committed(), words, 'es')).toBe('357 sesiones importadas')
    expect(importStatusLine(committed({ imported_count: 1 }), words, 'es')).toBe(
      '1 sesión importada',
    )
    expect(importStatusLine(staged({ status: 'undone' }), words, 'es')).toContain('Deshecha')
    expect(importStatusLine(staged({ status: 'expired' }), words, 'es')).toBe(
      'Se quedó sin confirmar',
    )
    expect(importTitle(staged(), words, es.common)).toBe('Hevy · 3 nov 2026')
  })
})

describe('a long history, a part at a time', () => {
  test('T-SPC-UNIT-IMP-13 an import half way says how far it got', () => {
    const halfway = committing(1100, 1175)
    expect(commitProgress(staged({ ...halfway, session_count: 2350 }))).toBeCloseTo(0.5)
    expect(progressFigures(staged({ ...halfway, session_count: 2350 }), words, 'es')).toEqual({
      done: '1.175',
      of: 'de 2.350',
      spoken: '1.175 de 2.350 sesiones en tu historial',
    })
    expect(importStatusLine(halfway, words, 'es')).toBe('A medias: 1.100 importadas, faltan 1.175')
    // Before its first part comes back it has brought nothing, whatever the file holds.
    expect(commitProgress(staged())).toBe(0)
    expect(progressFigures(staged(), words, 'es').done).toBe('0')
    expect(commitProgress(committed())).toBe(1)
  })
})

describe('what she finds when it ends', () => {
  test('T-SPC-UNIT-IMP-10 it says how much came and since when, in whole sentences', () => {
    expect(doneBody(committed(), words, 'es')).toBe(
      '357 sesiones de Hevy, desde enero de 2023. Tus récords y tu racha ya las cuentan.',
    )
    expect(doneBody(committed(), en.historyImport, 'en')).toBe(
      '357 sessions from Hevy, since January 2023. Your records and your streak already count them.',
    )
    expect(doneBody(committed({ first_session_on: null }), words, 'es')).toBe(
      '357 sesiones de Hevy. Tus récords y tu racha ya las cuentan.',
    )
    expect(doneBody(committed({ imported_count: 1 }), words, 'es')).toBe(
      '1 sesión de Hevy, desde enero de 2023. Tus récords y tu racha ya la cuentan.',
    )
    expect(doneBody(committed({ imported_count: 0 }), words, 'es')).toBe(
      'Lo que traía este archivo ya estaba en tu historial o no se pudo guardar.',
    )
  })

  test('T-SPC-UNIT-IMP-16 a mark reads in her unit, with the month it was lifted', () => {
    const mark = {
      movement: { id: '019f1000-0000-7000-8000-000000000001', name: 'Sentadilla hack' },
      load_kg: 130,
      reps: 7,
      performed_on: '2024-02-14',
    }
    expect(markLine(mark, 'kg', words, es.common, 'es')).toBe('130 kg × 7 · feb 2024')
    expect(markLine(mark, 'lb', words, es.common, 'es')).toBe('286,6 lb × 7 · feb 2024')
    expect(markLine({ ...mark, load_kg: 82.5 }, 'kg', en.historyImport, en.common, 'en')).toBe(
      '82.5 kg × 7 · Feb 2024',
    )
  })

  test('T-SPC-UNIT-IMP-17 the names to review say how much she trained them', () => {
    expect(trainedLine(name(), words, 'es')).toBe('182 series en 58 sesiones')
    expect(trainedLine(name({ set_count: 1, session_count: 1 }), words, 'es')).toBe(
      '1 serie en 1 sesión',
    )
    expect(toReviewLine(35, words, 'es')).toBe('35 ejercicios por revisar')
    expect(toReviewLine(1, words, 'es')).toBe('1 ejercicio por revisar')
    expect(toReviewLine(0, words, 'es')).toBeNull()
    expect(namesSource([name(), name({ external_name: 'row' })])).toBe('Hevy')
    expect(namesSource([])).toBeNull()
    expect(nameKey(name())).toBe('hevy_csv:face pull')
  })
})
