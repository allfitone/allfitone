/**
 * The notice a rule writes (ADR-057, decision 5): what goes out when no model answered, its
 * draft was refused, or there was nothing to ask one. It tells and never proposes.
 *
 * It says only figures the signal was read with, each as a reference like a draft's, so one
 * screen paints both. `{m1}` is painted by the app from the movement of the signal: here it
 * may be one that a person named, because no model reads this.
 */

import { evidenceOf, type Context } from './context.js'
import { Ledger, type Counted, type Figure, type Figures, type Language } from './figures.js'

export interface Notice {
  readonly language: Language
  readonly message: string
  readonly figures: Figures
}

const NOUNS: Record<Language, Record<Exclude<Counted, 'effort'>, readonly [string, string]>> = {
  es: {
    sessions: ['sesión', 'sesiones'],
    weeks: ['semana', 'semanas'],
    days: ['día', 'días'],
    reps: ['repetición', 'repeticiones'],
    sets: ['serie', 'series'],
  },
  en: {
    sessions: ['session', 'sessions'],
    weeks: ['week', 'weeks'],
    days: ['day', 'days'],
    reps: ['repetition', 'repetitions'],
    sets: ['set', 'sets'],
  },
}
/** The nutrients with a name here; another is told without one. */
const NUTRIENTS: Record<string, readonly [es: string, en: string]> = {
  energy: ['energía', 'energy'],
  protein: ['proteína', 'protein'],
  carbohydrates: ['carbohidratos', 'carbohydrates'],
  fat: ['grasa', 'fat'],
  fiber: ['fibra', 'fiber'],
}

export function noticeByRule(context: Context): Notice {
  const { language, recipient } = context
  const ledger = new Ledger()
  const rows = evidenceOf(context)
  const read = Object.assign({}, ...rows.map((row) => row.figures)) as Partial<
    Record<string, Figure | null>
  >
  /** The reference to a figure, with its noun when it is a count. `has` goes before it. */
  const say = (name: string): string => {
    const figure = read[name]
    if (!figure) return ''
    const reference = `{${ledger.add(figure)}}`
    if (figure.kind !== 'count' || figure.of === 'effort') return reference
    return `${reference} ${NOUNS[language][figure.of][figure.value === 1 ? 0 : 1]}`
  }
  const nutrient = NUTRIENTS[rows[0]?.about.split(' ')[0] ?? '']?.[language === 'es' ? 0 : 1]
  const write = (language === 'es' ? SPANISH : ENGLISH)[recipient]
  const message = write[context.signal.kind]({ say, has: (name) => Boolean(read[name]), nutrient })
  return { language, message, figures: ledger.figures }
}

interface Said {
  say(name: string): string
  has(name: string): boolean
  nutrient: string | undefined
}
type Written = Record<Context['signal']['kind'], (said: Said) => string>

const SPANISH: Record<Context['recipient'], Written> = {
  professional: {
    'missed-sessions': ({ say, has }) =>
      has('missed')
        ? `{person} no hizo ${say('missed')} de su plan en las últimas semanas. Un mensaje tuyo puede ayudar a retomar el ritmo.`
        : has('days')
          ? `{person} lleva ${say('days')} sin entrenar. Un mensaje tuyo puede ayudar a retomar el ritmo.`
          : '{person} ha dejado sesiones sin hacer. Un mensaje tuyo puede ayudar a retomar el ritmo.',
    'stalled-progress': ({ say, has }) =>
      has('weeks_without_improving')
        ? `{person} lleva ${say('weeks_without_improving')} sin mejorar en {m1}. Vale la pena revisar lo que pide su plan.`
        : '{person} no mejora en {m1}. Vale la pena revisar lo que pide su plan.',
    'performance-drop': ({ say, has }) => {
      if (has('unfinished')) {
        return `{person} dejó ${say('unfinished')} sin terminar. Vale la pena preguntar cómo se siente.`
      }
      if (has('best_repetitions')) {
        return `{person} pasó de ${say('best_repetitions')} a ${say('latest_repetitions')} en {m1}, con la misma carga. Vale la pena revisarlo.`
      }
      return has('best_load')
        ? `{person} bajó en {m1}: de ${say('best_load')} a ${say('latest_load')}. Vale la pena revisarlo.`
        : '{person} bajó su rendimiento. Vale la pena revisarlo.'
    },
    progress: ({ say, has }) => {
      if (has('days_met')) {
        return `{person} cumplió su meta de nutrición ${say('days_met')}. Buen momento para reconocerlo.`
      }
      if (has('weeks')) {
        return `{person} lleva ${say('weeks')} cumpliendo todo su plan. Buen momento para reconocerlo.`
      }
      if (has('repetitions')) {
        return `{person} logró una nueva marca en {m1}: ${say('repetitions')} con ${say('new_best')}. Buen momento para reconocerlo.`
      }
      return has('new_best')
        ? `{person} logró una nueva marca en {m1}: ${say('new_best')}. Buen momento para reconocerlo.`
        : '{person} tuvo un avance. Buen momento para reconocerlo.'
    },
    'nutrition-gap': ({ say, has, nutrient }) =>
      has('average')
        ? `{person} se aleja de su meta${nutrient ? ` de ${nutrient}` : ' de nutrición'}: ${say('average')} al día en promedio, con una meta de ${say('goal')}.`
        : has('days')
          ? `{person} lleva ${say('days')} sin registrar lo que come.`
          : '{person} se aleja de su meta de nutrición.',
    'plan-ending': ({ say, has }) =>
      has('ends_on')
        ? `El plan de {person} termina el ${say('ends_on')} y no tiene otro después. Es momento de preparar el siguiente.`
        : 'El plan de {person} está por terminar y no tiene otro después. Es momento de preparar el siguiente.',
  },
  self: {
    'missed-sessions': ({ say, has }) =>
      has('days')
        ? `Llevas ${say('days')} sin entrenar. Tu próxima sesión te espera cuando quieras volver.`
        : 'Han quedado sesiones sin hacer. Tu próxima sesión te espera cuando quieras volver.',
    'stalled-progress': ({ say, has }) =>
      has('weeks_without_improving')
        ? `Llevas ${say('weeks_without_improving')} sin mejorar en {m1}. Es normal: revisa tu descanso y mantén el ritmo.`
        : 'No has mejorado últimamente en {m1}. Es normal: revisa tu descanso y mantén el ritmo.',
    'performance-drop': ({ say, has }) => {
      if (has('unfinished')) {
        return `Dejaste ${say('unfinished')} sin terminar. Si te falta energía, tómate la próxima con calma.`
      }
      if (has('best_repetitions')) {
        return `Pasaste de ${say('best_repetitions')} a ${say('latest_repetitions')} en {m1}, con la misma carga. Tómate la próxima sesión con calma.`
      }
      return has('best_load')
        ? `Bajaste en {m1}: de ${say('best_load')} a ${say('latest_load')}. Tómate la próxima sesión con calma.`
        : 'Tu rendimiento bajó. Tómate la próxima sesión con calma.'
    },
    progress: ({ say, has }) => {
      if (has('days_met')) {
        return `Cumpliste tu meta de nutrición ${say('days_met')}. Así se construye el avance.`
      }
      if (has('weeks')) {
        return `Llevas ${say('weeks')} cumpliendo todo tu plan. Así se construye el avance.`
      }
      if (has('repetitions')) {
        return `Nueva marca en {m1}: ${say('repetitions')} con ${say('new_best')}. Tu trabajo se nota.`
      }
      return has('new_best')
        ? `Nueva marca en {m1}: ${say('new_best')}. Tu trabajo se nota.`
        : 'Tuviste un avance. Tu trabajo se nota.'
    },
    'nutrition-gap': ({ say, has, nutrient }) =>
      has('average')
        ? `Tu consumo${nutrient ? ` de ${nutrient}` : ''} se aleja de tu meta: ${say('average')} al día en promedio, con una meta de ${say('goal')}.`
        : has('days')
          ? `Llevas ${say('days')} sin registrar lo que comes. Con una comida al día ya puedes retomarlo.`
          : 'Lo que comes se aleja de tu meta.',
    'plan-ending': ({ say, has }) =>
      has('ends_on')
        ? `Tu plan termina el ${say('ends_on')}. Elige el siguiente para no perder el ritmo.`
        : 'Tu plan está por terminar. Elige el siguiente para no perder el ritmo.',
  },
}

const ENGLISH: Record<Context['recipient'], Written> = {
  professional: {
    'missed-sessions': ({ say, has }) =>
      has('missed')
        ? `{person} missed ${say('missed')} of the plan in the latest weeks. A message from you can help to get the rhythm back.`
        : has('days')
          ? `{person} has gone ${say('days')} without training. A message from you can help to get the rhythm back.`
          : '{person} has been missing sessions. A message from you can help to get the rhythm back.',
    'stalled-progress': ({ say, has }) =>
      has('weeks_without_improving')
        ? `{person} has gone ${say('weeks_without_improving')} without improving in {m1}. The plan is worth a look.`
        : '{person} is not improving in {m1}. The plan is worth a look.',
    'performance-drop': ({ say, has }) => {
      if (has('unfinished')) {
        return `{person} left ${say('unfinished')} unfinished. It is worth asking how training feels.`
      }
      if (has('best_repetitions')) {
        return `{person} went from ${say('best_repetitions')} to ${say('latest_repetitions')} in {m1}, with the same load. It is worth a look.`
      }
      return has('best_load')
        ? `{person} went down in {m1}: from ${say('best_load')} to ${say('latest_load')}. It is worth a look.`
        : 'The performance of {person} went down. It is worth a look.'
    },
    progress: ({ say, has }) => {
      if (has('days_met')) {
        return `{person} met the nutrition goal on ${say('days_met')}. A good moment to recognize it.`
      }
      if (has('weeks')) {
        return `{person} has kept the whole plan for ${say('weeks')}. A good moment to recognize it.`
      }
      if (has('repetitions')) {
        return `{person} set a new best in {m1}: ${say('repetitions')} with ${say('new_best')}. A good moment to recognize it.`
      }
      return has('new_best')
        ? `{person} set a new best in {m1}: ${say('new_best')}. A good moment to recognize it.`
        : '{person} made progress. A good moment to recognize it.'
    },
    'nutrition-gap': ({ say, has, nutrient }) =>
      has('average')
        ? `{person} is away from the ${nutrient ?? 'nutrition'} goal: ${say('average')} a day on average, with a goal of ${say('goal')}.`
        : has('days')
          ? `{person} has gone ${say('days')} without logging any meal.`
          : '{person} is away from the nutrition goal.',
    'plan-ending': ({ say, has }) =>
      has('ends_on')
        ? `The plan of {person} ends on ${say('ends_on')} and nothing follows it. It is time to prepare the next.`
        : 'The plan of {person} is about to end and nothing follows it. It is time to prepare the next.',
  },
  self: {
    'missed-sessions': ({ say, has }) =>
      has('days')
        ? `It has been ${say('days')} since you trained. Your next session is there when you want to come back.`
        : 'Some sessions were left undone. Your next session is there when you want to come back.',
    'stalled-progress': ({ say, has }) =>
      has('weeks_without_improving')
        ? `You have gone ${say('weeks_without_improving')} without improving in {m1}. It is normal: look after your rest and keep the rhythm.`
        : 'You have not improved lately in {m1}. It is normal: look after your rest and keep the rhythm.',
    'performance-drop': ({ say, has }) => {
      if (has('unfinished')) {
        return `You left ${say('unfinished')} unfinished. If energy is short, take it easy in the next one.`
      }
      if (has('best_repetitions')) {
        return `You went from ${say('best_repetitions')} to ${say('latest_repetitions')} in {m1}, with the same load. Take it easy in the next session.`
      }
      return has('best_load')
        ? `You went down in {m1}: from ${say('best_load')} to ${say('latest_load')}. Take it easy in the next session.`
        : 'Your performance went down. Take it easy in the next session.'
    },
    progress: ({ say, has }) => {
      if (has('days_met')) {
        return `You met your nutrition goal on ${say('days_met')}. This is how progress is built.`
      }
      if (has('weeks')) {
        return `You have kept your whole plan for ${say('weeks')}. This is how progress is built.`
      }
      if (has('repetitions')) {
        return `New best in {m1}: ${say('repetitions')} with ${say('new_best')}. Your work is showing.`
      }
      return has('new_best')
        ? `New best in {m1}: ${say('new_best')}. Your work is showing.`
        : 'You made progress. Your work is showing.'
    },
    'nutrition-gap': ({ say, has, nutrient }) =>
      has('average')
        ? `Your ${nutrient ?? 'intake'} is away from your goal: ${say('average')} a day on average, with a goal of ${say('goal')}.`
        : has('days')
          ? `You have gone ${say('days')} without logging what you eat. With one meal a day you are back on track.`
          : 'What you eat is away from your goal.',
    'plan-ending': ({ say, has }) =>
      has('ends_on')
        ? `Your plan ends on ${say('ends_on')}. Choose the next one to keep the rhythm.`
        : 'Your plan is about to end. Choose the next one to keep the rhythm.',
  },
}
