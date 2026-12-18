import { describe, expect, test } from 'bun:test'

import { createLocaleStore, deviceLocale, intlLocale, isLocale, localeFromTag, textFor } from '.'

describe('which language the app speaks (TECH-44)', () => {
  test('T-SPC-UNIT-344 only an English phone gets English; anything else gets Spanish', () => {
    expect(localeFromTag('en')).toBe('en')
    expect(localeFromTag('en-US')).toBe('en')
    expect(localeFromTag('EN_gb')).toBe('en')
    expect(localeFromTag('es-CO')).toBe('es')
    expect(localeFromTag('fr-FR')).toBe('es')
    expect(localeFromTag('pt-BR')).toBe('es')
    expect(localeFromTag('')).toBe('es')
    expect(localeFromTag(undefined)).toBe('es')
    expect(localeFromTag(null)).toBe('es')
  })

  test('T-SPC-UNIT-345 the device language is read through Intl, and a throwing Intl is Spanish', () => {
    expect(deviceLocale(() => 'en-AU')).toBe('en')
    expect(deviceLocale(() => 'es-MX')).toBe('es')
    expect(
      deviceLocale(() => {
        throw new RangeError('no ICU data')
      }),
    ).toBe('es')
  })

  test('T-SPC-UNIT-346 a stored preference is accepted only when it names a locale', () => {
    expect(isLocale('en')).toBe(true)
    expect(isLocale('es')).toBe(true)
    expect(isLocale('fr')).toBe(false)
    expect(isLocale(null)).toBe(false)
  })

  test('T-SPC-UNIT-347 each locale formats numbers through its one Intl tag', () => {
    expect(intlLocale('es')).toBe('es-CO')
    expect(intlLocale('en')).toBe('en-US')
    expect((1234.5).toLocaleString(intlLocale('es'))).toBe('1.234,5')
    expect((1234.5).toLocaleString(intlLocale('en'))).toBe('1,234.5')
  })
})

describe('the locale held in memory', () => {
  test('T-SPC-UNIT-348 it follows the phone, read once, until something overrides it', () => {
    let reads = 0
    const store = createLocaleStore(() => {
      reads += 1
      return 'en'
    })
    expect(store.get()).toBe('en')
    expect(store.get()).toBe('en')
    expect(reads).toBe(1)
    store.set('es')
    expect(store.get()).toBe('es')
    store.set(null)
    expect(store.get()).toBe('en')
  })

  test('T-SPC-UNIT-349 listeners hear a change of language, and only a change', () => {
    const store = createLocaleStore(() => 'es')
    let heard = 0
    const stop = store.subscribe(() => {
      heard += 1
    })
    store.set('es')
    expect(heard).toBe(0)
    store.set('en')
    expect(heard).toBe(1)
    store.set(null)
    expect(heard).toBe(2)
    stop()
    store.set('en')
    expect(heard).toBe(2)
  })
})

/** Every leaf path of a dictionary, with whether it is a string, a function or a list. */
function shape(node: unknown, path = ''): string[] {
  if (typeof node === 'string') return [`${path}:string`]
  if (typeof node === 'function') return [`${path}:function/${String(node.length)}`]
  if (Array.isArray(node)) return [`${path}:list/${String(node.length)}`]
  if (node && typeof node === 'object')
    return Object.entries(node).flatMap(([key, value]) => shape(value, `${path}.${key}`))
  return [`${path}:${typeof node}`]
}

describe('the dictionaries', () => {
  const es = textFor('es')
  const en = textFor('en')

  test('T-SPC-UNIT-350 English has exactly the entries Spanish has, of the same kind', () => {
    expect(shape(en)).toEqual(shape(es))
  })

  test('T-SPC-UNIT-351 no entry is left empty in either language', () => {
    const blank = (node: unknown): boolean =>
      typeof node === 'string'
        ? node.trim() === ''
        : node !== null && typeof node === 'object'
          ? Object.values(node).some(blank)
          : false
    expect(blank(es)).toBe(false)
    expect(blank(en)).toBe(false)
  })

  test('T-SPC-UNIT-352 interpolations put the value where each language wants it', () => {
    expect(es.profile.version('1.4.0')).toBe('Versión 1.4.0 · Allfit Space')
    expect(en.profile.version('1.4.0')).toBe('Version 1.4.0 · Allfit Space')
    expect(es.pro.includedBy('Bodytech Chicó')).toBe('Incluido por Bodytech Chicó')
    expect(en.pro.includedBy('Bodytech Chicó')).toBe('Included by Bodytech Chicó')
  })

  test('T-SPC-UNIT-787 a count of one reads in the singular, in both languages (TECH-377)', () => {
    const one: readonly (readonly [string, string])[] = [
      [es.nutrition.food.workoutLine('1m', 1), '1m · 1 serie'],
      [es.progress.screen.setsAmount(1, 'less'), '1 serie menos'],
      [es.progress.screen.muscleSets('Pecho', 1), 'Pecho: 1 serie'],
      [es.progress.screen.plannedOf(1), 'De 1 planeada'],
      [es.progress.poster.setsCount(1), '1 SERIE'],
      [es.progress.photo.timer(1), 'Temporizador de 1 segundo'],
      [
        es.session.scoreboard.summary('2:00', '0 kilos', 1, 1),
        'Sesión en curso, 2:00. 0 kilos. 1 de 1 serie',
      ],
      [
        en.session.scoreboard.summary('2:00', '0 kilograms', 1, 1),
        'Session in progress, 2:00. 0 kilograms. 1 of 1 set',
      ],
      [es.session.rest.left(1), 'Queda 1 segundo de descanso'],
      [es.session.finished.reps(1), '1 rep'],
      [es.session.history.longestStreak(1), 'Racha más larga · 1 día'],
      [es.session.cards.setsAlone(1), '1 serie'],
      [es.session.cards.muscleSets(1), '1 SERIE'],
      [es.session.cards.setsAndExercises(1, '1 ejercicio'), '1 SERIE · 1 ejercicio'],
      [es.training.library.weeks(1), '1 semana'],
      [es.training.library.dayCount(1), '1 día'],
      [es.training.catalogue.days(1), '1 día'],
      [es.training.catalogue.weeks(1), '1 semana'],
      [es.training.catalogue.sets(1), '1 serie'],
      [es.training.program.exercisesTotal(1), '1 ejercicio en total'],
      [es.training.sets.toFailure(1), '1 serie · al fallo'],
      [es.training.sets.varies(1), '1 serie · varía'],
      [es.training.sheets.figures(1, 1), '1 ejercicio · 1 serie'],
      [es.nutrition.food.streak(1), 'Racha de 1 día'],
      [es.plans.plan.charges(1), '1 cobro'],
      [
        es.plans.upgrade.own_routines.body(1),
        'Con Gratis guardas hasta 1 rutina propia. Con Pro, las que quieras: las que ya tienes se quedan.',
      ],
      [es.plans.plan.chargesLast(1, '3 dic'), '1 cobro · el último el 3 dic'],
      [es.invitation.done.shared(1, 1), 'Compartes 1 de 1 categoría'],
      [es.sharing.caption.active('3 dic', 1, 1), 'Activa desde el 3 dic · 1 de 1 categoría'],
      [
        es.identity.code.sent('a@b.co', 1),
        'Te enviamos un código de 6 dígitos a a@b.co. Vence en 1 minuto.',
      ],
    ]
    for (const [said, meant] of one) expect(said).toBe(meant)
    // Many stays plural: the singular is a branch, not a new spelling for every count.
    expect(es.training.sheets.figures(2, 3)).toBe('2 ejercicios · 3 series')
  })

  test('T-SPC-UNIT-788 the renewal line reads whole without a period (TECH-377)', () => {
    expect(es.plans.compare.renewsUntil('cada mes', 'Google Play')).toBe(
      'Se renueva cada mes hasta que lo canceles en Google Play.',
    )
    expect(es.plans.compare.renewsUntil(undefined, 'Google Play')).toBe(
      'Se renueva hasta que lo canceles en Google Play.',
    )
    expect(en.plans.compare.renewsUntil(undefined, 'Google Play')).toBe(
      'Renews until you cancel it in Google Play.',
    )
  })
})
