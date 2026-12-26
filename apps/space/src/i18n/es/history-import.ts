/**
 * «Importar historial» (ADR-044): bringing years of training from another app.
 *
 * A count comes twice, as the number that decides the plural and as the figure already
 * written for the language («7.590»). The other app is a proper name and arrives as
 * data, except in the steps, which are instructions for that one app.
 */
const KEEPS =
  'Lo que entrenaste en Allfit Space no cambia. Puedes volver a importar el mismo archivo cuando quieras.'

export const historyImport = {
  /** The row on Perfil. */
  entry: { title: 'Importar historial', caption: 'Trae tus entrenamientos de Hevy' },
  title: 'Importar historial',
  /** What the three-part bar says aloud: file, importing, done. */
  stage: (current: number) => `Paso ${String(current)} de 3`,
  intro: 'Trae tus entrenamientos de Hevy y sigue tu progreso sin empezar de cero.',
  steps: [
    { title: 'Abre Hevy y entra a Ajustes', caption: 'Desde tu perfil' },
    {
      title: 'Exportar datos → «Export Workouts»',
      caption: 'Hevy prepara un archivo con todas tus series',
    },
    {
      title: 'Elige Allfit Space en el menú',
      caption: 'Tu historial llega aquí, listo para importar',
    },
  ],
  file: {
    ask: '¿Ya tienes el archivo?',
    choose: 'Elegir archivo .csv',
    another: 'Elegir otro archivo',
    reading: 'Leyendo tus sesiones…',
    unnamed: 'Tu archivo',
    /** «De Hevy · 908 KB». */
    origin: (source: string, size: string) => `De ${source} · ${size}`,
    kilobytes: (figure: string) => `${figure} KB`,
    megabytes: (figure: string) => `${figure} MB`,
  },
  /** Why a file was not read, and what to do about it. */
  refusal: {
    unknownFormat: {
      title: 'Este archivo no es de Hevy',
      body: 'Elige el que sale de «Export Workouts». El de medidas no trae entrenamientos.',
    },
    empty: {
      title: 'El archivo está vacío',
      body: 'Expórtalo otra vez desde Hevy con «Export Workouts».',
    },
    tooLarge: {
      title: 'El archivo es demasiado grande',
      body: 'Pesa más de lo que leemos de una vez.',
    },
    malformed: {
      title: 'El archivo está dañado',
      body: 'Expórtalo otra vez desde Hevy.',
      bodyAt: (row: number) => `Falla en la fila ${String(row)}. Expórtalo otra vez desde Hevy.`,
    },
    date: {
      title: 'No pudimos leer una fecha',
      body: 'Expórtalo otra vez desde Hevy.',
      bodyAt: (row: number) => `Está en la fila ${String(row)}. Expórtalo otra vez desde Hevy.`,
    },
    unreadable: {
      title: 'No pudimos leer este archivo',
      body: 'Expórtalo otra vez desde Hevy.',
    },
    notOpened: { title: 'No pudimos abrir el archivo', body: 'Elígelo de nuevo.' },
    notSent: {
      title: 'No pudimos subir el archivo',
      body: 'Revisa tu conexión e inténtalo de nuevo.',
    },
  },
  summary: {
    sessions: (count: number, figure: string) =>
      count === 1 ? `${figure} sesión` : `${figure} sesiones`,
    sets: (count: number, figure: string) => (count === 1 ? `${figure} serie` : `${figure} series`),
    /** «357 sesiones · 7.590 series». */
    counts: (sessions: string, sets: string) => `${sessions} · ${sets}`,
    oneDay: (day: string) => `El ${day}`,
    range: (first: string, last: string) => `Del ${first} al ${last}`,
    allHere: 'Todo esto ya está en tu historial',
    someHere: (count: number, figure: string) =>
      count === 1
        ? '1 ya está en tu historial y no se duplica'
        : `${figure} ya están en tu historial y no se duplican`,
    recognised: (count: number, figure: string) =>
      count === 1 ? '1 ejercicio reconocido' : `${figure} ejercicios reconocidos`,
    recognisedCaption: (count: number): string =>
      count === 1 ? 'Cuenta para tus récords desde hoy' : 'Cuentan para tus récords desde hoy',
    byName: (_count: number, figure: string, source: string) =>
      `${figure} con su nombre de ${source}`,
    byNameCaption: (count: number): string =>
      count === 1 ? 'Lo revisas después, cuando quieras' : 'Los revisas después, cuando quieras',
    confirm: 'Importar',
    confirmCount: (count: number, figure: string) =>
      count === 1 ? 'Importar 1 sesión' : `Importar ${figure} sesiones`,
    undoable: 'Puedes deshacerla cuando quieras.',
  },
  /** What was left out, one line per kind. */
  issues: {
    unsupportedSet: (count: number, figure: string) =>
      count === 1
        ? '1 serie de distancia o tiempo no se importa'
        : `${figure} series de distancia o tiempo no se importan`,
    invalidNumber: (count: number, figure: string) =>
      count === 1
        ? '1 fila tenía un número que no pudimos leer'
        : `${figure} filas tenían números que no pudimos leer`,
    endedBeforeStart: (count: number, figure: string) =>
      count === 1
        ? '1 sesión terminaba antes de empezar; se toma su inicio'
        : `${figure} sesiones terminaban antes de empezar; se toma su inicio`,
    emptySession: (count: number, figure: string) =>
      count === 1
        ? '1 sesión sin ejercicios no se importa'
        : `${figure} sesiones sin ejercicios no se importan`,
    refusedSession: (count: number, figure: string) =>
      count === 1
        ? '1 sesión no se pudo guardar y quedó fuera'
        : `${figure} sesiones no se pudieron guardar y quedaron fuera`,
  },
  progress: {
    title: (source: string) => `Importando de ${source}`,
    /** The «DE 357» beside the big number. */
    of: (total: string) => `de ${total}`,
    caption: 'sesiones en tu historial',
    /** The whole figure, read aloud in one phrase. */
    spoken: (done: string, total: string) => `${done} de ${total} sesiones en tu historial`,
    keepUsing:
      'Puedes seguir usando Allfit Space. Si se corta la conexión, la importación continúa sola al volver.',
    cut: {
      title: 'Se cortó la conexión',
      body: 'Lo que ya entró está guardado. Continúa sola cuando vuelva, sin duplicar nada.',
    },
    stopped: {
      title: 'La importación se detuvo',
      body: 'Lo que ya entró está guardado. Al continuar, nada se duplica.',
    },
    continueNow: 'Continuar ahora',
  },
  done: {
    headline: 'Tu historial\nya está aquí',
    /**
     * «357 sesiones de Hevy, desde enero de 2023. Tus récords y tu racha ya las cuentan.»
     * `since.month` is the long name from `monthsLong`.
     */
    body: (
      count: number,
      figure: string,
      source: string,
      since: { readonly month: string; readonly year: number } | null,
    ) => {
      const brought = count === 1 ? `1 sesión de ${source}` : `${figure} sesiones de ${source}`
      const from = since ? `, desde ${since.month} de ${String(since.year)}` : ''
      const counted = count === 1 ? 'ya la cuentan' : 'ya las cuentan'
      return `${brought}${from}. Tus récords y tu racha ${counted}.`
    },
    nothingNewTitle: 'No entró nada nuevo',
    nothingNew: 'Lo que traía este archivo ya estaba en tu historial o no se pudo guardar.',
    marks: 'Tus mejores marcas',
    /** «130 kg × 7 · feb 2024»; `month` is the short name from `common.months`. */
    mark: (load: string, reps: number, month: string, year: number) =>
      `${load} × ${String(reps)} · ${month} ${String(year)}`,
    toReview: (count: number, figure: string) =>
      count === 1 ? '1 ejercicio por revisar' : `${figure} ejercicios por revisar`,
    toReviewCaption: (count: number, source: string) =>
      count === 1 ? `Entró con su nombre de ${source}` : `Entraron con su nombre de ${source}`,
    seeHistory: 'Ver mi historial',
    undo: 'Deshacer importación',
  },
  monthsLong: [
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
  undo: {
    title: '¿Deshacer la importación?',
    committed: (count: number, figure: string) =>
      `${
        count === 1
          ? 'Su sesión sale de tu historial, y tus récords y tu racha dejan de contarla.'
          : `Sus ${figure} sesiones salen de tu historial, y tus récords y tu racha dejan de contarlas.`
      } ${KEEPS}`,
    halfway: (count: number, figure: string) =>
      `${
        count === 1
          ? 'La sesión que ya entró sale de tu historial y el resto no se importa.'
          : `Las ${figure} sesiones que ya entraron salen de tu historial y el resto no se importa.`
      } ${KEEPS}`,
    confirm: 'Deshacer importación',
    keep: 'Mantenerla',
    failed: 'No pudimos deshacer la importación. Inténtalo de nuevo.',
  },
  undone: {
    title: 'Importación deshecha',
    body: 'Sus sesiones ya no están en tu historial. Puedes volver a importar el mismo archivo cuando quieras.',
    again: 'Importar de nuevo',
  },
  expired: {
    title: 'Se quedó sin confirmar',
    body: 'Pasaron siete días desde que elegiste el archivo. Elígelo otra vez para importarlo.',
    again: 'Elegir archivo',
  },
  unreadable: 'No pudimos cargar esta importación. Revisa tu conexión.',
  /** The earlier ones, under the file. */
  earlier: 'Tus importaciones',
  /** «Hevy · 3 nov 2026». */
  importTitle: (source: string, date: string) => `${source} · ${date}`,
  anotherApp: 'Otra app',
  status: {
    staged: 'Lista para importar',
    committing: (imported: string, pending: string) =>
      `A medias: ${imported} importadas, faltan ${pending}`,
    committed: (count: number, figure: string) =>
      count === 1 ? '1 sesión importada' : `${figure} sesiones importadas`,
    undone: 'Deshecha: sus sesiones ya no están en tu historial',
    expired: 'Se quedó sin confirmar',
  },
  names: {
    title: (source: string) => `Ejercicios de ${source}`,
    titleMixed: 'Ejercicios importados',
    intro: (source: string) =>
      `Entraron con el nombre que tenían en ${source}. Dinos cuál es cada uno y sus series cuentan para tus récords.`,
    introMixed:
      'Entraron con el nombre que tenían en la otra app. Dinos cuál es cada uno y sus series cuentan para tus récords.',
    count: (count: number, figure: string) =>
      count === 1 ? '1 ejercicio' : `${figure} ejercicios · los que más entrenas primero`,
    /** «351 series en 100 sesiones». */
    trained: (sets: string, sessions: string) => `${sets} en ${sessions}`,
    choose: 'Elegir',
    change: 'Cambiar',
    chooseLabel: (name: string) => `Elegir qué ejercicio es ${name}`,
    changeLabel: (name: string) => `Cambiar qué ejercicio es ${name}`,
    none: {
      title: 'Todo reconocido',
      body: 'Cada ejercicio que importaste ya cuenta para tus récords.',
    },
    loadFailed: 'No pudimos cargar tus ejercicios. Revisa tu conexión.',
    assignFailed: 'No pudimos guardarlo. Inténtalo otra vez.',
    /** The picker's heading while it answers for one of these names. */
    pickTitle: 'Elegir ejercicio',
    pickHint: (name: string) => `¿Cuál es «${name}»?`,
  },
  /** A session's line in its detail: «Legs I · De Hevy». */
  broughtFrom: (title: string, source: string) => `${title} · De ${source}`,
  /** The same line for an app this version cannot name. */
  broughtFromElsewhere: (title: string) => `${title} · De otra app`,
}
