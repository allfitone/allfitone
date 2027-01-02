/**
 * Las frases de la biblioteca, que son donde vive el sentido de esta pantalla.
 *
 * La que importa es `whereUsed`: es el dato que el cliente no podía deducir y que la
 * base ahora responde, y decirlo mal —«En » sin nombre, o callar que una rutina está en
 * dos programas— es peor que no decirlo, porque el resto de la fila parece fiable.
 */

import { describe, expect, test } from 'bun:test'

import {
  discardWarning,
  emptyReason,
  filteredRoutines,
  finishedFigures,
  programCaption,
  removalWarning,
  routineCounts,
  routineFigures,
  routineOfVersion,
  routinesLostWith,
  routinesNamed,
  savedApart,
  shelfOf,
  showsOlderVersion,
  whereUsed,
  type RoutineFilter,
} from './library'
import { textFor } from '../i18n'
import type { MyRoutine } from './content'
import type { MyProgram, SavedProgram } from './programs'

const es = textFor('es').training.library
const en = textFor('en').training.library

function routine(overrides: Partial<MyRoutine> = {}): MyRoutine {
  return {
    template_id: 't1',
    title: 'Empuje',
    discipline_code: 'strength',
    status: 'published',
    template_version_id: 'v1',
    versions: ['v1'],
    cover: null,
    cover_url: null,
    muscles: [],
    muscle_sets: [],
    programs: [],
    exercise_count: 3,
    set_count: 13,
    has_unpublished_changes: false,
    ...overrides,
  }
}

function saved(overrides: Partial<SavedProgram> = {}): SavedProgram {
  return {
    program_id: 'p1',
    program_version_id: 'pv1',
    title: 'Torso y pierna',
    weeks: 8,
    days_per_week: 4,
    editable: true,
    cover_url: null,
    ...overrides,
  }
}

function program(overrides: Partial<MyProgram> = {}): MyProgram {
  return {
    assignment_id: 'a1',
    program_version_id: 'pv1',
    program_id: 'p1',
    editable: true,
    title: 'Torso y pierna',
    weeks: 12,
    days_per_week: 2,
    starts_on: '2026-09-14',
    cover_url: null,
    routine_cover: null,
    sessions_done: 3,
    sessions_planned: 24,
    managed_by: null,
    finished: false,
    ...overrides,
  }
}

describe('what she did of a programme that is over', () => {
  test.each([
    ['every session is an achievement', 24, 12, '12 semanas · Completaste las 24 sesiones'],
    ['some of them is a figure', 22, 12, '12 semanas · 22 de 24 sesiones'],
    ['none is left out', 0, 12, '12 semanas'],
    ['without a number of weeks', 22, null, '22 de 24 sesiones'],
  ])('T-SPC-UNIT-1072 %s', (_case, done, weeks, said) => {
    const over = program({ sessions_done: done, sessions_planned: 24, weeks, finished: true })
    expect(finishedFigures(over, textFor('es').training)).toBe(said)
  })
})

describe('whereUsed', () => {
  test('names the one programme a routine is in', () => {
    expect(
      whereUsed(routine({ programs: [{ program_id: 'p1', title: 'Fuerza básica' }] }), es),
    ).toEqual({ text: 'En Fuerza básica', loose: false })
  })

  test('joins two with «y», because two is not a list', () => {
    const both = routine({
      programs: [
        { program_id: 'p1', title: 'Fuerza básica' },
        { program_id: 'p2', title: 'Torso y pierna' },
      ],
    })
    expect(whereUsed(both, es).text).toBe('En Fuerza básica y Torso y pierna')
  })

  test('and three enumerate with commas and a final «y»', () => {
    const three = routine({
      programs: [
        { program_id: 'p1', title: 'A' },
        { program_id: 'p2', title: 'B' },
        { program_id: 'p3', title: 'C' },
      ],
    })
    expect(whereUsed(three, es).text).toBe('En A, B y C')
  })

  test('says so out loud when a routine is in none, rather than leaving a hole', () => {
    expect(whereUsed(routine(), es)).toEqual({ text: 'Sin programa', loose: true })
  })
})

describe('savedApart', () => {
  test('T-SPC-UNIT-1077 a programme is followed or saved, never both while one list is old', () => {
    const draft = saved({ program_id: 'p2', program_version_id: null })
    expect(savedApart([saved(), draft], [program()])).toEqual([draft])
    expect(savedApart([saved(), draft], [])).toEqual([saved(), draft])
  })
})

describe('programCaption', () => {
  test('a programme of your own says it is yours', () => {
    expect(programCaption(program(), es)).toBe('Tuyo · 12 semanas · 2 días')
  })

  test('one taken from Allfit says where it came from, because it cannot be edited', () => {
    expect(programCaption(program({ editable: false, weeks: 8, days_per_week: 3 }), es)).toBe(
      'De Allfit One · 8 semanas · 3 días',
    )
  })

  test('T-SPC-UNIT-993 one a gym gave her names the gym, not Allfit One', () => {
    const given = program({ editable: false, managed_by: 'Allfit Gym', weeks: 8, days_per_week: 3 })
    expect(programCaption(given, es)).toBe('De Allfit Gym · 8 semanas · 3 días')
    expect(programCaption(given, en)).toBe('By Allfit Gym · 8 weeks · 3 days')
  })

  test('the one in progress adds which week it is on', () => {
    expect(programCaption(program({ editable: false, weeks: 8, days_per_week: 3 }), es, 1)).toBe(
      'De Allfit One · 8 semanas · 3 días · semana 1 de 8',
    )
  })

  test('one with no end date says so instead of counting weeks', () => {
    expect(programCaption(program({ weeks: null, days_per_week: 3 }), es)).toBe(
      'Tuyo · sin fecha de fin · 3 días',
    )
  })

  test('and tells you which week you are on without inventing a last one', () => {
    // «semana 3 de null» es lo que salía, y un programa que no termina no tiene contra
    // qué medirse: la semana sola es toda la verdad que hay.
    expect(programCaption(program({ weeks: null, days_per_week: 3 }), es, 3)).toBe(
      'Tuyo · sin fecha de fin · 3 días · semana 3',
    )
  })
})

describe('routineFigures', () => {
  test('counts in plural', () => {
    expect(routineFigures(routine(), es)).toBe('3 ejercicios · 13 series')
  })

  test('and in singular, because «1 ejercicios» is how a screen admits nobody read it', () => {
    expect(routineFigures(routine({ exercise_count: 1, set_count: 1 }), es)).toBe(
      '1 ejercicio · 1 serie',
    )
  })

  test('says nothing about series when there are none, rather than «· 0 series»', () => {
    // Una sesión de carrera no tiene series, y el cero parece un error en vez de un dato.
    expect(routineFigures(routine({ set_count: 0 }), es)).toBe('3 ejercicios')
  })
})

describe('filteredRoutines', () => {
  const loose = routine({ template_id: 'loose' })
  const used = routine({ template_id: 'used', programs: [{ program_id: 'p1', title: 'F' }] })
  const all = [loose, used]

  test.each([
    ['all', ['loose', 'used']],
    ['in-program', ['used']],
    ['standalone', ['loose']],
  ] as Array<[RoutineFilter, string[]]>)('%s', (filter, expected) => {
    expect(filteredRoutines(all, filter).map((one) => one.template_id)).toEqual(expected)
  })

  test('counts every tab from the whole list, never from the open one', () => {
    expect(routineCounts(all)).toEqual({ all: 2, 'in-program': 1, standalone: 1 })
  })
})

describe('emptyReason', () => {
  test('names what is missing, plainly', () => {
    expect(emptyReason('all', es)).toBe('No hay rutinas aún')
    expect(emptyReason('in-program', es)).toBe('No hay rutinas en programas aún')
  })

  test('and drops the «aún» where nothing is pending', () => {
    // No tener rutinas sueltas no es algo por hacer: es que todas están colocadas.
    expect(emptyReason('standalone', es)).toBe('No hay rutinas sueltas')
  })
})

describe('discardWarning', () => {
  test('says the programme republishes, because that is a change nobody is looking at', () => {
    const used = routine({ programs: [{ program_id: 'p1', title: 'Fuerza básica' }] })
    expect(discardWarning(used, es)).toBe(
      'Se va de tu biblioteca y de Fuerza básica, que se republica sin ella.',
    )
  })

  test('counts them when there are several, instead of listing a paragraph', () => {
    const used = routine({
      programs: [
        { program_id: 'p1', title: 'A' },
        { program_id: 'p2', title: 'B' },
      ],
    })
    expect(discardWarning(used, es)).toContain('2 programas')
  })

  test('and one in no programme only promises what it can', () => {
    expect(discardWarning(routine(), es)).toContain('Lo ya entrenado se conserva')
  })
})

describe('routineOfVersion', () => {
  const push = routine({
    template_id: 'push',
    template_version_id: 'v6',
    versions: ['v6', 'v5', 'v4'],
  })

  test('finds the routine a week composed, even after it was republished', () => {
    // El defecto que esto arregla: la semana guarda v5, la rutina ya va por v6, y buscar
    // por «última versión» la perdía — el día se veía vacío en un programa donde está.
    expect(routineOfVersion([push], 'v5')?.template_id).toBe('push')
  })

  test('and still finds it by its newest', () => {
    expect(routineOfVersion([push], 'v6')?.template_id).toBe('push')
  })

  test('an empty day resolves to nothing rather than to the first routine', () => {
    expect(routineOfVersion([push], null)).toBeUndefined()
  })

  test('and a version of something else is nothing, not a near miss', () => {
    expect(routineOfVersion([push], 'v9')).toBeUndefined()
  })

  test('says when the day is holding a version that is no longer the newest', () => {
    expect(showsOlderVersion(push, 'v5')).toBe(true)
    expect(showsOlderVersion(push, 'v6')).toBe(false)
  })
})

describe('eliminar un programa', () => {
  const inside = (title: string, programs: { program_id: string; title: string }[]) =>
    routine({ template_id: title, title, programs })

  const mine = program({ program_id: 'p1', title: 'Torso y pierna' })
  const here = { program_id: 'p1', title: 'Torso y pierna' }
  const elsewhere = { program_id: 'p2', title: 'Fuerza' }

  test('se lleva las rutinas que sólo están en él', () => {
    const { going, staying } = routinesLostWith(mine, [
      inside('Empujar', [here]),
      inside('Tirar', [here]),
    ])

    expect(going.map((one) => one.title)).toEqual(['Empujar', 'Tirar'])
    expect(staying).toEqual([])
  })

  test('y deja la que está en otro programa, que se rompería sin ella', () => {
    const { going, staying } = routinesLostWith(mine, [
      inside('Empujar', [here]),
      inside('Tirar', [here, elsewhere]),
    ])

    expect(going.map((one) => one.title)).toEqual(['Empujar'])
    expect(staying.map((one) => one.title)).toEqual(['Tirar'])
  })

  test('las rutinas de otro programa no entran en la cuenta', () => {
    expect(routinesLostWith(mine, [inside('Sentadilla', [elsewhere])]).going).toEqual([])
  })

  test('sin rutinas propias dice lo que se va y lo que se queda', () => {
    expect(removalWarning(mine, [], es)).toBe(
      'Se va de tu biblioteca y de tu agenda. Lo que ya entrenaste se conserva.',
    )
  })

  test('T-SPC-UNIT-1076 one she does not follow takes nothing from her schedule, and no routine', () => {
    expect(removalWarning(saved(), [inside('Empujar', [here])], es)).toBe(
      'Se va de tu biblioteca. Sus rutinas se quedan. Lo que ya entrenaste se conserva.',
    )
  })

  test('con una la nombra, porque una rutina con nombre no es una cifra', () => {
    expect(removalWarning(mine, [inside('Empujar', [here])], es)).toBe(
      'Se va de tu biblioteca y de tu agenda. Se elimina también «Empujar». Lo que ya entrenaste se conserva.',
    )
  })

  test('con varias las cuenta', () => {
    expect(removalWarning(mine, [inside('Empujar', [here]), inside('Tirar', [here])], es)).toBe(
      'Se va de tu biblioteca y de tu agenda. Se eliminan también sus 2 rutinas. Lo que ya entrenaste se conserva.',
    )
  })

  test('y dice cuál se queda y por qué', () => {
    // Callarlo dejaría a alguien contando rutinas después de borrar, que es cuando ya
    // no se puede preguntar.
    expect(
      removalWarning(mine, [inside('Empujar', [here]), inside('Tirar', [here, elsewhere])], es),
    ).toBe(
      'Se va de tu biblioteca y de tu agenda. Se elimina también «Empujar». «Tirar» se queda, porque está en otro programa. Lo que ya entrenaste se conserva.',
    )
  })

  test('lo entrenado se conserva, se diga lo que se diga de las rutinas', () => {
    for (const held of [[], [inside('Empujar', [here])], [inside('Tirar', [here, elsewhere])]]) {
      expect(removalWarning(mine, held, es)).toContain('Lo que ya entrenaste se conserva.')
    }
  })
})

describe('buscar una rutina por su nombre', () => {
  const held = [
    routine({ template_id: 't1', title: 'Tirón' }),
    routine({ template_id: 't2', title: 'Empuje' }),
    routine({ template_id: 't3', title: 'Pierna y core' }),
  ]

  test('sin nada tecleado están todas, porque buscar estrecha lo que ya hay', () => {
    expect(routinesNamed(held, '')).toEqual(held)
    expect(routinesNamed(held, '   ')).toEqual(held)
  })

  test('encuentra por un trozo del nombre, esté donde esté', () => {
    expect(routinesNamed(held, 'core').map((one) => one.title)).toEqual(['Pierna y core'])
  })

  test('sin tilde encuentra lo que la lleva, que es como se teclea en un móvil', () => {
    expect(routinesNamed(held, 'tiron').map((one) => one.title)).toEqual(['Tirón'])
    expect(routinesNamed(held, 'TIRÓN').map((one) => one.title)).toEqual(['Tirón'])
  })

  test('y no inventa resultados cuando no hay ninguno', () => {
    expect(routinesNamed(held, 'natación')).toEqual([])
  })
})

describe('the library in English (TECH-44)', () => {
  test('T-SP-LIB-05 captions, figures and where a routine is used read naturally', () => {
    expect(programCaption(program({ editable: false, weeks: 8, days_per_week: 3 }), en, 1)).toBe(
      'By Allfit One · 8 weeks · 3 days · week 1 of 8',
    )
    expect(routineFigures(routine({ exercise_count: 1, set_count: 1 }), en)).toBe(
      '1 exercise · 1 set',
    )
    const three = routine({
      programs: [
        { program_id: 'a', title: 'A' },
        { program_id: 'b', title: 'B' },
        { program_id: 'c', title: 'C' },
      ],
    })
    expect(whereUsed(three, en).text).toBe('In A, B and C')
    expect(emptyReason('standalone', en)).toBe('No standalone routines')
  })
})

describe('What the tab keeps on its shelf', () => {
  const TODAY = '2026-12-26'
  const gym = program({ assignment_id: 'gym', starts_on: '2026-12-28', managed_by: 'Allfit Gym' })
  const own = program({ assignment_id: 'own', starts_on: '2026-11-02' })

  test('T-SPC-UNIT-994 a programme that starts on Monday is the current one, with its day', () => {
    const shelf = shelfOf([gym, own], 'gym', TODAY)
    expect(shelf.current).toBe(gym)
    expect(shelf.startsOn).toBe('2026-12-28')
    expect(shelf.others).toEqual([own])
  })

  test('T-SPC-UNIT-995 once it starts there is no day to announce', () => {
    expect(shelfOf([gym], 'gym', '2026-12-28').startsOn).toBeNull()
    expect(shelfOf([own], 'own', TODAY).startsOn).toBeNull()
  })

  test('T-SPC-UNIT-996 every programme is on the shelf once, whatever the week says', () => {
    // The same version given twice: matched by version, the second one was in neither part.
    const twice = program({ assignment_id: 'again', starts_on: '2026-12-28' })
    for (const week of ['gym', 'own', 'again', 'gone', undefined]) {
      const shelf = shelfOf([gym, own, twice], week, TODAY)
      const kept = [...(shelf.current ? [shelf.current] : []), ...shelf.others]
      expect(kept.map((one) => one.assignment_id).sort()).toEqual(['again', 'gym', 'own'])
    }
  })
})
