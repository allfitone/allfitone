import { describe, expect, test } from 'bun:test'

import {
  cardAccessLabel,
  categoryName,
  categorySummary,
  clientCardPath,
  clientDoors,
  clientBodyProgressPath,
  clientExecutionsPath,
  clientHealthContextPath,
  clientNutritionGoalsPath,
  clientNutritionPath,
  clientProgramsPath,
  clientTrainingProfilePath,
  doorsBySection,
  lossReasonSentence,
  sectionsState,
  withdrawalsNewestFirst,
} from './client-card'
import type { ClientCardSection, ClientCardWithdrawal, InformationCategory } from './studio-api'

function category(
  code: string,
  displayName: string,
  summary: string | null = null,
): InformationCategory {
  return {
    scope_code: code,
    display_name: displayName,
    summary,
    description: `Qué abarca ${displayName} y dónde para.`,
    default_purpose: 'Acompañar su entrenamiento.',
  } as InformationCategory
}

const CATALOG = [
  category('relationship_training', 'Entrenamiento', 'Las sesiones que le asignas.'),
  category('body_progress', 'Progreso corporal'),
] as const

function withdrawal(code: string, at: string): ClientCardWithdrawal {
  return { scope_code: code, withdrawn_at: at } as ClientCardWithdrawal
}

describe('what a category is called', () => {
  test('the catalogue names it, because that wording carries no version', () => {
    expect(categoryName('relationship_training', CATALOG)).toBe('Entrenamiento')
  })

  /*
   * The code is a last resort nobody should meet: reaching it means the
   * catalogue answered without one of its own seven codes. Showing it is how
   * that becomes visible instead of being hidden behind a second vocabulary
   * written into the client.
   */
  test('without the catalogue, the code stands in rather than a guess', () => {
    expect(categoryName('relationship_training', undefined)).toBe('relationship_training')
    expect(categoryName('health_context', CATALOG)).toBe('health_context')
  })

  test('the one-line summary is optional, and absent is not empty text', () => {
    expect(categorySummary('relationship_training', CATALOG)).toBe('Las sesiones que le asignas.')
    expect(categorySummary('body_progress', CATALOG)).toBeNull()
    expect(categorySummary('relationship_training', undefined)).toBeNull()
  })
})

describe('what the access level says to the coach', () => {
  test('contribute is more than looking, and says so', () => {
    expect(cardAccessLabel('contribute')).toBe('Puedes leer y registrar')
  })

  test('read is only looking', () => {
    expect(cardAccessLabel('read')).toBe('Solo puedes leer')
  })

  /*
   * The relationship screen says the same thing to an administrator about the
   * organization. If these ever read the same, one of the two screens is
   * speaking to the wrong person.
   */
  test('it is said in the second person, not about the organization', () => {
    expect(cardAccessLabel('read')).toContain('Solo puedes')
  })
})

describe('the categories she withdrew', () => {
  test('newest first: the last thing to disappear is what needs explaining', () => {
    const ordered = withdrawalsNewestFirst([
      withdrawal('body_progress', '2026-03-01T10:00:00.000Z'),
      withdrawal('relationship_training', '2026-05-20T08:30:00.000Z'),
      withdrawal('health_context', '2026-04-11T19:00:00.000Z'),
    ])
    expect(ordered.map((entry) => entry.scope_code)).toEqual([
      'relationship_training',
      'health_context',
      'body_progress',
    ])
  })

  test('the answer from the server is left as it arrived', () => {
    const original = [
      withdrawal('body_progress', '2026-03-01T10:00:00.000Z'),
      withdrawal('relationship_training', '2026-05-20T08:30:00.000Z'),
    ]
    withdrawalsNewestFirst(original)
    expect(original[0]?.scope_code).toBe('body_progress')
  })

  test('nothing withdrawn is an empty list, not a missing one', () => {
    expect(withdrawalsNewestFirst([])).toEqual([])
  })
})

/*
 * `HU-STUDIO-084` asks for these three to be told apart: being taken off a
 * client is not the same as the client leaving the gym.
 */
describe('why the caller stopped attending her', () => {
  test('the three reasons read differently', () => {
    const sentences = new Set([
      lossReasonSentence('relationship_ended'),
      lossReasonSentence('assignment_ended'),
      lossReasonSentence('substitution_ended'),
    ])
    expect(sentences.size).toBe(3)
  })

  test('losing the assignment says the link with the gym goes on', () => {
    expect(lossReasonSentence('assignment_ended')).toContain('sigue')
  })

  test('a cover running out names the cover, not the person', () => {
    expect(lossReasonSentence('substitution_ended')).toContain('suplencia')
  })
})

describe('what the panel of categories is showing', () => {
  const section = {
    scope_code: 'relationship_training',
    scope_version: 1,
    access_level: 'read',
    granted_at: '2026-01-01T00:00:00.000Z',
    reads: ['getAuthorizedClientTrainingProfile'],
  } as ClientCardSection

  /*
   * The order matters: nothing shared is answered before anything about the
   * catalogue, so a person who authorized nothing is told at once instead of
   * sitting under a skeleton waiting for names nobody will use.
   */
  test('nothing shared is said at once, even while the names are still coming', () => {
    expect(sectionsState([], undefined, true)).toEqual({ kind: 'none' })
  })

  test('with the names in hand it is ready, and carries them', () => {
    expect(sectionsState([section], CATALOG, false)).toEqual({
      kind: 'ready',
      catalog: CATALOG,
    })
  })

  test('categories without their names yet is waiting, not empty', () => {
    expect(sectionsState([section], undefined, true)).toEqual({ kind: 'naming' })
  })

  test('names that failed to arrive is its own state, because it can be retried', () => {
    expect(sectionsState([section], undefined, false)).toEqual({ kind: 'unnamed' })
  })
})

/*
 * The doors are driven by the card's own `reads`, so a category that gains or
 * loses an operation in the contract changes the screen without anybody editing
 * it.
 */
describe('the doors on each category', () => {
  const reader = { organizationId: '019a0000-org', personId: '019a0000-person' }

  function sectionFor(scope: string, reads: string[]): ClientCardSection {
    return {
      scope_code: scope,
      scope_version: 1,
      access_level: 'read',
      granted_at: '2026-01-01T00:00:00.000Z',
      reads,
    } as ClientCardSection
  }

  test('a category gets one door per read this app can serve', () => {
    const doors = doorsBySection(
      [
        sectionFor('relationship_training', [
          'getAuthorizedClientTrainingProfile',
          'listAuthorizedClientExecutions',
          'getAuthorizedClientProgress',
          'listRelationshipAssignments',
        ]),
      ],
      reader,
    )
    expect(doors.get('relationship_training')?.map((door) => door.label)).toEqual([
      'Ver el perfil',
      'Ver las sesiones',
      'Ver el progreso',
      'Ver sus programas',
      'Ver lo que dejó Spot',
    ])
  })

  /*
   * What the assistant leaves a coach is computed from her training with us and
   * from nothing else, so its door is drawn on that category and on no other.
   */
  test('what the assistant left is a door on her training with us, and only there', () => {
    const shared = doorsBySection([sectionFor('relationship_training', [])], reader)
    const withheld = doorsBySection(
      [sectionFor('health_context', ['listAuthorizedClientHealthContext'])],
      reader,
    )

    expect(shared.get('relationship_training')).toEqual([
      {
        read: 'assistant',
        label: 'Ver lo que dejó Spot',
        href: '/organizations/019a0000-org/clients/people/019a0000-person/assistant',
      },
    ])
    expect([...withheld.values()].flat().some((door) => door.read === 'assistant')).toBe(false)
  })

  /*
   * A meal photo is read one by one inside the meals screen; it is not a place
   * to go. Its category is drawn on the card with no button, never with one
   * that leads nowhere.
   */
  test('a read that is not a screen is no door, rather than one that leads nowhere', () => {
    const doors = doorsBySection(
      [sectionFor('nutrition_media', ['getAuthorizedClientNutritionMealPhoto'])],
      reader,
    )
    expect(doors.has('nutrition_media')).toBe(false)
  })

  test('her health context opens its own screen, beside the card', () => {
    const doors = doorsBySection(
      [sectionFor('health_context', ['listAuthorizedClientHealthContext'])],
      reader,
    )
    expect(doors.get('health_context')).toEqual([
      {
        read: 'listAuthorizedClientHealthContext',
        label: 'Ver el contexto de salud',
        href: '/organizations/019a0000-org/clients/people/019a0000-person/health-context',
      },
    ])
    expect(clientHealthContextPath('019a0000-org', '019a0000-person')).toBe(
      '/organizations/019a0000-org/clients/people/019a0000-person/health-context',
    )
  })

  /*
   * Her measurements and her photos are two reads of one category, shown on one
   * screen. One door, never a second one for the photos.
   */
  test('her body progress is one door for its two reads', () => {
    const doors = doorsBySection(
      [
        sectionFor('body_progress', [
          'listAuthorizedClientBodyProgress',
          'listAuthorizedClientBodyPhotos',
        ]),
      ],
      reader,
    )
    expect(doors.get('body_progress')).toEqual([
      {
        read: 'listAuthorizedClientBodyProgress',
        label: 'Ver el progreso corporal',
        href: '/organizations/019a0000-org/clients/people/019a0000-person/body-progress',
      },
    ])
    expect(clientBodyProgressPath('019a0000-org', '019a0000-person')).toBe(
      '/organizations/019a0000-org/clients/people/019a0000-person/body-progress',
    )
  })

  /*
   * Her meals and her daily totals are two reads of one category, shown on one
   * screen. One door, never a second one for the totals.
   */
  test('what she eats is one door for its two reads', () => {
    const doors = doorsBySection(
      [
        sectionFor('nutrition_intake', [
          'listAuthorizedClientNutritionMeals',
          'listAuthorizedClientNutritionDailySummaries',
        ]),
      ],
      reader,
    )
    expect(doors.get('nutrition_intake')).toEqual([
      {
        read: 'listAuthorizedClientNutritionMeals',
        label: 'Ver sus comidas',
        href: '/organizations/019a0000-org/clients/people/019a0000-person/nutrition',
      },
    ])
    expect(clientNutritionPath('019a0000-org', '019a0000-person')).toBe(
      '/organizations/019a0000-org/clients/people/019a0000-person/nutrition',
    )
  })

  test('her nutrition goals are a door apart from her meals', () => {
    const doors = doorsBySection(
      [sectionFor('nutrition_guidance', ['listAuthorizedClientNutritionGoalVersions'])],
      reader,
    )
    expect(doors.get('nutrition_guidance')).toEqual([
      {
        read: 'listAuthorizedClientNutritionGoalVersions',
        label: 'Ver sus objetivos',
        href: '/organizations/019a0000-org/clients/people/019a0000-person/nutrition-goals',
      },
    ])
    expect(clientNutritionGoalsPath('019a0000-org', '019a0000-person')).toBe(
      '/organizations/019a0000-org/clients/people/019a0000-person/nutrition-goals',
    )
  })

  /*
   * The sessions screen mixes what she trained with us and what she trained
   * alone, so both categories name its operation. Two buttons to one screen
   * would make a reader look for the difference between them.
   */
  test('a destination two categories share is offered once, on the first of them', () => {
    const doors = doorsBySection(
      [
        sectionFor('relationship_training', [
          'getAuthorizedClientTrainingProfile',
          'listAuthorizedClientExecutions',
        ]),
        sectionFor('prior_training_history', ['listAuthorizedClientExecutions']),
      ],
      reader,
    )
    expect(doors.get('relationship_training')?.map((door) => door.label)).toEqual([
      'Ver el perfil',
      'Ver las sesiones',
      'Ver lo que dejó Spot',
    ])
    expect(doors.has('prior_training_history')).toBe(false)
  })

  test('each door points at a child of the card path', () => {
    expect(clientTrainingProfilePath('019a0000-org', '019a0000-person')).toBe(
      '/organizations/019a0000-org/clients/people/019a0000-person/profile',
    )
    expect(clientExecutionsPath('019a0000-org', '019a0000-person')).toBe(
      '/organizations/019a0000-org/clients/people/019a0000-person/executions',
    )
    /*
     * Even this one, whose operation is keyed by the relationship: the screen
     * reads the card for that id, so the four doors stay siblings.
     */
    expect(clientProgramsPath('019a0000-org', '019a0000-person')).toBe(
      '/organizations/019a0000-org/clients/people/019a0000-person/programs',
    )
  })
})

describe('where a card lives', () => {
  test('keyed by the person, because that is what the operation reads', () => {
    expect(clientCardPath('019a0000-org', '019a0000-person')).toBe(
      '/organizations/019a0000-org/clients/people/019a0000-person',
    )
  })
})

/*
 * The strip that replaced «Volver a su ficha» and «Volver a clientes» on each
 * of the ten screens a relationship opens. Same source as the doors above —
 * the card's own `reads` — flattened, deduplicated and with the card first.
 */
describe('the strip of screens a relationship opens', () => {
  const reader = { organizationId: '019a0000-org', personId: '019a0000-person' }
  const card = `/organizations/${reader.organizationId}/clients/people/${reader.personId}`

  function sharing(scope: string, reads: string[]): ClientCardSection {
    return {
      scope_code: scope,
      scope_version: 1,
      access_level: 'read',
      granted_at: '2026-01-01T00:00:00.000Z',
      reads,
    } as ClientCardSection
  }

  const training = sharing('relationship_training', [
    'getAuthorizedClientTrainingProfile',
    'listAuthorizedClientExecutions',
    'getAuthorizedClientProgress',
    'listRelationshipAssignments',
  ])

  /* The card is a door like the others, and the first: a reader standing in
     her sessions needs the way back in the same strip as the way sideways. */
  test('a relationship that shares nothing still opens its own card', () => {
    const doors = clientDoors([], reader)

    expect(doors.map((door) => door.label)).toEqual(['Ficha'])
    expect(doors[0]?.href).toBe(card)
  })

  /* The point of it: what she authorized, never a fixed list. A fixed one
     would turn her screen into an inventory of what she withheld. */
  test('names only the screens the categories she shared open', () => {
    const doors = clientDoors(
      [sharing('health_context', ['listAuthorizedClientHealthContext'])],
      reader,
    )

    expect(doors.map((door) => door.label)).toEqual(['Ficha', 'Salud'])
    expect(doors[1]?.href).toBe(`${card}/health-context`)
  })

  /* Her sessions belong to both what she trains with us and what she trained
     before, and two buttons to one screen make a reader look for the
     difference between them. */
  test('offers a screen once when two categories name the same read', () => {
    const doors = clientDoors(
      [
        training,
        sharing('prior_training_history', [
          'listAuthorizedClientExecutions',
          'getAuthorizedClientProgress',
        ]),
      ],
      reader,
    )

    expect(doors.map((door) => door.label)).toEqual([
      'Ficha',
      'Perfil',
      'Sesiones',
      'Progreso',
      'Programas',
      'Spot',
    ])
  })

  test('what the assistant left is the last door, and is marked when the reader stands in it', () => {
    const doors = clientDoors([training], { ...reader, segment: 'assistant' })
    const last = doors[doors.length - 1]

    expect(last).toEqual({ label: 'Spot', href: `${card}/assistant`, here: true })
    expect(doors.filter((door) => door.here)).toHaveLength(1)
  })

  test('marks the door the reader is standing in, and only that one', () => {
    const doors = clientDoors([training], { ...reader, segment: 'executions' })

    expect(doors.filter((door) => door.here).map((door) => door.label)).toEqual(['Sesiones'])
  })

  test('standing on the card marks the card', () => {
    const doors = clientDoors([training], reader)

    expect(doors.filter((door) => door.here).map((door) => door.label)).toEqual(['Ficha'])
  })

  /* «Corporal» and not «Progreso corporal»: the pair is what tells them
     apart, and both are in the strip whenever she shares both. */
  test('tells her progress from her body progress', () => {
    const labels = clientDoors(
      [training, sharing('body_progress', ['listAuthorizedClientBodyProgress'])],
      reader,
    ).map((door) => door.label)

    expect(labels).toContain('Progreso')
    expect(labels).toContain('Corporal')
  })
})
