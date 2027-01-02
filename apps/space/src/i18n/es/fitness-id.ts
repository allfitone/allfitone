/** «Mi Fitness ID» (HU-SP-137) and «Quién lo ha abierto» (HU-SP-138). */
import { plural } from '../plural'

/** «y» becomes «e» before the sound «i»: «entrenamiento e historial previo». */
const and = (last: string) => (/^h?[ií](?![ae])/i.test(last) ? 'e' : 'y')
const list = (names: readonly string[]): string => {
  const last = names.at(-1) ?? ''
  if (names.length < 2) return last
  return `${names.slice(0, -1).join(', ')} ${and(last)} ${last}`
}
const inSentence = (text: string) => text.charAt(0).toLowerCase() + text.slice(1)
const asSentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

export const fitnessId = {
  title: 'Mi Fitness ID',
  months: [
    'enero',
    'febrero',
    'marzo',
    'abril',
    'mayo',
    'junio',
    'julio',
    'agosto',
    'septiembre',
    'octubre',
    'noviembre',
    'diciembre',
  ],
  /** «Tus comidas y tus fotos»: the first keeps its capital, the rest read inside it. */
  list: (names: readonly string[]) =>
    list(names.map((name, index) => (index === 0 ? name : inSentence(name)))),
  loading: 'Cargando tu Fitness ID…',

  card: {
    label: 'Fitness ID',
    founding: (number: string) => `Founding Member ${number}`,
    since: (month: string, year: number) => `Entrena desde ${month} de ${String(year)}`,
    startsToday: 'Empieza hoy',
    /** The card as a screen reader says it. */
    spoken: (name: string, line: string | undefined) =>
      line ? `Fitness ID de ${name}. ${line}` : `Fitness ID de ${name}`,
    failed: 'No pudimos cargar tu Fitness ID. Inténtalo otra vez.',
  },

  edit: {
    open: 'Editar mi Fitness ID',
    title: '¿Qué quieres cambiar?',
    name: { title: 'Nombre y apellido', caption: 'Como aparece en tu tarjeta' },
    username: { title: 'Nombre de usuario', caption: 'El que va con la @' },
    fitness: { title: 'Perfil fitness', caption: 'Objetivo, cómo entrenas y con qué' },
  },

  facts: {
    goal: 'Objetivo',
    target: 'Tu meta',
    rhythm: 'Ritmo',
    sessions: 'Sesiones',
    training: 'Entrenando',
    failed: 'No pudimos cargar todo tu entrenamiento. Inténtalo otra vez.',
  },
  perWeek: (figure: string) => `${figure} por semana`,
  span: {
    days: (count: number) => plural(count, 'día', 'días'),
    weeks: (count: number) => plural(count, 'semana', 'semanas'),
    months: (count: number) => plural(count, 'mes', 'meses'),
    years: (count: number) => plural(count, 'año', 'años'),
  },

  start: { first: 'Registrar mi primera sesión', bring: 'Traer mi historial' },

  marks: {
    title: 'Tus marcas',
    all: (count: number) => `Ver las ${String(count)}`,
    allSpoken: (count: number) => `Ver tus ${String(count)} marcas`,
    started: (load: string) => `Empezaste en ${load}`,
    /** One row as a screen reader says it. */
    spoken: (name: string, best: string, started: string, gained: string | undefined) =>
      gained ? `${name}, ${best}. ${started}, ${gained}` : `${name}, ${best}. ${started}`,
    intro: 'El mejor peso de cada ejercicio, del más alto al más bajo.',
    failed: 'No pudimos cargar tus marcas. Inténtalo otra vez.',
    none: 'Cuando registres un ejercicio con peso, aparece aquí.',
  },

  history: {
    title: 'Tu historial',
    all: 'Todas tus sesiones',
    imported: (count: number) =>
      count === 1 ? '1 traída de otras apps' : `${String(count)} traídas de otras apps`,
    byMonth: 'Mes a mes',
  },

  when: {
    today: 'hoy',
    yesterday: 'ayer',
    on: (day: number, month: string) => `el ${String(day)} de ${month}`,
  },

  who: {
    title: 'Quién lo ve',
    failed: 'No pudimos cargar quién lo ve. Inténtalo otra vez.',
    /** Each category in two words, to be listed on one line. */
    scopes: {
      relationship_training: 'entrenamiento',
      prior_training_history: 'historial previo',
      body_progress: 'progreso corporal',
      health_context: 'limitaciones',
      nutrition_intake: 'comidas',
      nutrition_guidance: 'metas de nutrición',
      nutrition_media: 'fotos de comidas',
    },
    shares: (names: readonly string[]) =>
      asSentence(
        names.length > 3
          ? `${names.slice(0, 2).join(', ')} y ${String(names.length - 2)} más`
          : list(names),
      ),
    sharesNothing: 'No les compartes nada',
    kept: 'Ya no ven nada nuevo',
    takeBack: 'Quitar lo ya compartido',
    takeBackCaption: 'Dejan de conservar tu historial',
    onlyYou: 'Solo tú',
    onlyYouCaption: 'Si un gimnasio te invita, tú eliges qué le muestras',
    opened: (name: string, when: string) => `${name} lo abrió ${when}`,
    openedCaption: 'Ver quién lo ha abierto',
    log: 'Quién lo ha abierto',
    logCaption: 'Cada lectura, con nombre y hora',
  },

  access: {
    title: 'Quién lo ha abierto',
    intro:
      'Cada vez que alguien abre algo tuyo, queda aquí con su nombre. Guardamos los últimos 24 meses.',
    loading: 'Cargando quién ha abierto tus datos…',
    failed: 'No pudimos cargar quién lo ha abierto. Inténtalo otra vez.',
    moreFailed: 'No pudimos cargar más. Inténtalo otra vez.',
    none: 'Nadie ha abierto tus datos',
    today: 'Hoy',
    yesterday: 'Ayer',
    ofYear: (date: string, year: number) => `${date} de ${String(year)}`,
    account: 'Datos de tu cuenta',
    someoneOf: (gym: string) => `Alguien de ${gym}`,
    team: 'Equipo de Allfit One',
    byTeam: (what: string) => `Equipo de Allfit One: ${inSentence(what)}`,
    tried: (what: string) => `Intentó abrir ${inSentence(what)}`,
    read: (what: string) => `Leyó ${inSentence(what)}`,
    purposes: {
      assistant_for_person: (_gym: string | undefined) => 'Para ayudarte a ti',
      assistant_for_professional: (gym: string | undefined) =>
        gym ? `Para ayudar a tu coach de ${gym}` : 'Para ayudar a tu coach',
    },
    canOpen: 'Quién puede abrirlo',
    since: (day: number, month: string, year: number) =>
      `Desde el ${String(day)} de ${month} de ${String(year)}`,
  },
}
