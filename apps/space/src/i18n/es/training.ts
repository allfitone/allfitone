/**
 * Training: Hoy, the Entrenamiento tab, Allfit's programmes and their detail, the
 * programme and routine editors, the exercise catalogue and the tab bar.
 *
 * Names of programmes, routines, exercises and muscles are data and never appear here.
 */

import { plural } from '../plural'

export const training = {
  expired: 'Tu sesión venció. Vuelve a entrar para continuar.',
  tabs: {
    today: 'Inicio',
    train: 'Entrenamiento',
    food: 'Comida',
    progress: 'Progreso',
    profile: 'Perfil',
  },
  header: { close: 'Cerrar', rename: 'Cambiar el nombre' },
  week: {
    today: 'HOY',
    days: ['LUNES', 'MARTES', 'MIÉRCOLES', 'JUEVES', 'VIERNES', 'SÁBADO', 'DOMINGO'],
    start: {
      open: 'Continuar',
      paused: 'En pausa',
      missed: 'No realizada',
      done: 'Repetir',
      start: 'Empezar',
    },
    held: {
      organization_suspension: {
        paused:
          'Esta sesión está en pausa porque tu gimnasio está suspendido. Puedes seguir entrenando por tu cuenta.',
        missed: 'No realizada: tu gimnasio estaba suspendido ese día.',
      },
      subscription_suspension: {
        paused:
          'Esta sesión está en pausa porque tu gimnasio pausó tu plan por un pago pendiente. Puedes seguir entrenando por tu cuenta.',
        missed: 'No realizada: tu plan estaba en pausa ese día.',
      },
    },
    lastTime: {
      label: 'LA ÚLTIMA VEZ',
      yesterday: 'LA ÚLTIMA VEZ, AYER',
      ago: (days: number) => `LA ÚLTIMA VEZ, HACE ${String(days)} DÍAS`,
      /** Where the figures would go when it was never trained. */
      none: 'Sin sesiones registradas',
      tonnage: { t: 'TONELADAS', kg: 'KILOS', lb: 'LIBRAS' },
      minutes: (count: number): string => (count === 1 ? 'MINUTO' : 'MINUTOS'),
      sets: (count: number): string => (count === 1 ? 'SERIE' : 'SERIES'),
    },
  },
  library: {
    yours: 'Tuyo',
    allfits: 'De Allfit One',
    from: (gym: string) => `De ${gym}`,
    noEnd: 'sin fecha de fin',
    weeks: (count: number) => plural(count, 'semana', 'semanas'),
    dayCount: (count: number) => plural(count, 'día', 'días'),
    week: (week: number) => `semana ${String(week)}`,
    weekOf: (week: number, weeks: number) => `semana ${String(week)} de ${String(weeks)}`,
    noProgram: 'Sin programa',
    /** «En A», «En A, B y C». */
    inPrograms: (head: readonly string[], last: string) =>
      head.length === 0 ? `En ${last}` : `En ${head.join(', ')} y ${last}`,
    exercises: (count: number) => (count === 1 ? '1 ejercicio' : `${String(count)} ejercicios`),
    sets: (count: number) => (count === 1 ? '1 serie' : `${String(count)} series`),
    empty: {
      all: 'No hay rutinas aún',
      'in-program': 'No hay rutinas en programas aún',
      standalone: 'No hay rutinas sueltas',
    },
    discard: {
      loose: 'Se va de tu biblioteca. Lo ya entrenado se conserva.',
      inOne: (program: string) =>
        `Se va de tu biblioteca y de ${program}, que se republica sin ella.`,
      inMany: (count: number) =>
        `Se va de tu biblioteca y de ${String(count)} programas, que se republican sin ella.`,
    },
    removal: {
      kept: 'Lo que ya entrenaste se conserva.',
      leaves: 'Se va de tu biblioteca y de tu agenda.',
      /** One she does not follow: nothing leaves the schedule, and no routine goes with it. */
      saved: 'Se va de tu biblioteca. Sus rutinas se quedan.',
      goingOne: (routine: string) => `Se elimina también «${routine}».`,
      goingMany: (count: number) => `Se eliminan también sus ${String(count)} rutinas.`,
      stayingOne: (routine: string) => `«${routine}» se queda, porque está en otro programa.`,
      stayingMany: (count: number) =>
        `${String(count)} se quedan, porque están en otros programas.`,
    },
  },
  catalogue: {
    levels: {
      starting: 'empezando',
      some_practice: 'con práctica',
      experienced: 'con experiencia',
    },
    days: (count: number) => plural(count, 'día', 'días'),
    weeks: (count: number) => plural(count, 'semana', 'semanas'),
    weeksShort: (count: number) => `${String(count)} sem`,
    endless: 'Sin fin',
    noEndDate: 'Sin fecha de fin',
    sets: (count: number) => plural(count, 'serie', 'series'),
    reps: (count: number) => `${String(count)} rep`,
    /** «5 ej», what a day card writes before its minutes. */
    exercisesShort: (count: number) => `${String(count)} ej`,
    suggested: 'Sugerido para ti',
    suggestedBadge: 'SUGERIDO PARA TI',
    withPro: 'Con Pro',
    see: 'Ver programa',
    seeNamed: (name: string) => `Ver ${name}`,
  },
  nutrition: {
    title: 'NUTRICIÓN DEL PROGRAMA',
    sized: 'Ajustada a tu peso',
    perDay: 'kcal al día',
    goals: {
      build_muscle: 'ganar músculo',
      lose_weight: 'perder grasa',
      get_fit: 'ponerte en forma',
      maintain: 'mantenerte',
      run_a_race: 'preparar una carrera',
    },
    /** «Para ganar músculo con 5 días por semana»; `goal` is one of `goals`. */
    purpose: (goal: string, days: number) =>
      `Para ${goal} con ${days === 1 ? '1 día' : `${String(days)} días`} por semana`,
    macros: { protein: 'Proteína', carbohydrates: 'Carbos', fat: 'Grasa' },
  },
  program: {
    failure: {
      read: 'No pudimos cargar este programa. Inténtalo otra vez.',
      gone: 'Este programa ya no está disponible.',
      choose: 'No pudimos guardar tu programa. Inténtalo otra vez.',
    },
    eyebrow: 'PROGRAMA DE ALLFIT ONE',
    /** The same heading for a programme a gym gave her, and for her own. */
    eyebrowFrom: (name: string) => `PROGRAMA DE ${name.toUpperCase()}`,
    eyebrowOwn: 'TU PROGRAMA',
    endless: 'Sin fin',
    weeks: 'Semanas',
    daysPerWeek: 'Días por semana',
    minutesPerSession: 'Min por sesión',
    days: 'LOS DÍAS',
    exercisesTotal: (count: number) => `${plural(count, 'ejercicio', 'ejercicios')} en total`,
    exercisesCaps: (count: number) =>
      `${String(count)} ${count === 1 ? 'EJERCICIO' : 'EJERCICIOS'}`,
    setsByReps: 'SERIES × REPS',
    exercise: 'Ejercicio',
    loading: 'Cargando el programa…',
    adopt: 'Usar también su meta de nutrición',
    adoptNote: 'Reemplaza tu meta actual; la anterior queda en el historial',
    take: 'Tomar este programa',
    takeNote: 'Se añade a tu agenda y lo empiezas desde Entrenamiento.',
    /** The programme the person is already on: nothing to take, only to follow. */
    goTrain: 'Ir a Entrenamiento',
    takenNote: 'Ya estás en este programa. Lo encuentras en Entrenamiento.',
    /** Her own programme once it is over: the same footer offers to start it again. */
    repeat: 'Repetir este programa',
    repeatNote: 'Ya lo terminaste. Empieza otra vez desde la semana 1.',
  },
  /** Taking a programme while another of her own is in progress. */
  change: {
    title: '¿Lo cambias?',
    leaves: 'Sale',
    enters: 'Entra',
    /** «7 de 24 sesiones»; a programme without an end has no total to count against. */
    progress: (done: number, planned: number | null) =>
      planned === null
        ? plural(done, 'sesión hecha', 'sesiones hechas')
        : `${String(done)} de ${String(planned)} sesiones`,
    kept: 'Lo que ya entrenaste se queda en tu historial.',
    confirm: 'Cambiar de programa',
    both: 'Llevar los dos',
  },
  programs: {
    title: 'Programas de Allfit One',
    subtitle: 'Planes armados por el equipo. Primero los que mejor encajan contigo.',
    /** The row that leads to the same catalogue from Entrenamiento. */
    rowCaption: 'Planes armados por el equipo',
    readFailed: 'No pudimos cargar los programas. Inténtalo otra vez.',
    loading: 'Cargando programas…',
    createMine: 'Crear el mío',
    createMineCaption: 'Arma tu propio programa, día por día',
  },
  today: {
    hello: (name: string) => (name ? `Hola, ${name}` : 'Hola'),
    /** «Martes 25 de noviembre»; `weekday` counts from Sunday and `month` from zero. */
    date: (weekday: number, day: number, month: number) =>
      `${
        ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'][weekday] ?? ''
      } ${String(day)} de ${
        [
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
        ][month] ?? ''
      }`,
    /** The two parts of Inicio: what today holds, and the seven days around it. */
    dayHeading: 'Hoy',
    weekHeading: 'Tu semana',
    notices: 'Tus avisos',
    failure: {
      read: 'No pudimos cargar tu día. Inténtalo otra vez.',
      week: 'No pudimos cargar tu semana. Inténtalo otra vez.',
      start: 'No pudimos empezar la sesión. Inténtalo otra vez.',
      discard: 'No pudimos descartar el entrenamiento. Inténtalo otra vez.',
    },
    freeWeek: 'Semana libre',
    freeWeekNote: 'Tu programa no pide nada esta semana.',
    /** The programme is over: what Inicio and Entrenamiento say, and what follows. */
    finished: {
      line: (title: string) => `Terminaste ${title}`,
      lineNext: 'Repítelo o elige otro',
      badge: 'Programa terminado',
      /** Every session done, or how many of them. */
      all: (count: number) =>
        count === 1 ? 'Completaste la sesión' : `Completaste las ${String(count)} sesiones`,
      some: (done: number, planned: number) => `${String(done)} de ${String(planned)} sesiones`,
      chooseAnother: 'Elegir otro',
      repeat: 'Repetir',
      repeatNamed: (title: string) => `Repetir ${title}`,
      /** Beside its name in «Tus otros programas». */
      caption: 'Terminado',
    },
    chooseProgram: 'Elige tu programa',
    chooseFits: 'Los que encajan con lo que nos contaste',
    seeLess: 'Ver menos',
    seeAll: 'Ver todos',
    seeSuggested: 'Ver solo los sugeridos',
    seeAllPrograms: 'Ver todos los programas de Allfit One',
    catalogueExpanded: 'El catálogo completo, los que mejor encajan contigo primero.',
    catalogueFolded: 'Estos encajan con lo que nos contaste.',
    signIn: 'Iniciar sesión',
    loading: 'Cargando tu día…',
    free: 'Entrenamiento libre',
    freeOffer: 'Registras sobre la marcha',
    freeWaiting: 'Tienes uno en curso: tócalo para volver',
    history: 'Historial',
    seeEverything: 'Ver todo',
    seeHistory: 'Ver todo el historial',
    noHistory: 'Todavía no has terminado ninguna sesión. La primera aparece aquí.',
    discardTitle: '¿Descartar este entrenamiento?',
    discard: 'Descartar entrenamiento',
    discardBody:
      'Lo que registraste queda en tu historial, pero esta sesión no cuenta y el día vuelve a quedar pendiente.',
    keepTraining: 'Seguir entrenando',
    resume: (title: string) => `Volver a ${title}, en curso`,
    inProgress: 'EN CURSO',
    elapsed: (time: string) => `Llevas ${time}`,
    since: (day: string) => `Desde el ${day}`,
    routineOf: (position: number, count: number) =>
      `Rutina ${String(position)} de ${String(count)}`,
    thisWeek: 'Esta semana',
    of: (done: number, planned: number) => `${String(done)} de ${String(planned)}`,
    training: 'Entrenando',
    sets: (count: number): string => (count === 1 ? 'Serie' : 'Series'),
    lifted: 'Levantado',
    /** «2 sesiones»: a week the plan asks nothing of is counted, not measured against it. */
    sessions: (count: number): string => (count === 1 ? '1 sesión' : `${String(count)} sesiones`),
    /**
     * «viernes 1», or «lunes 18 de enero» when the weekday alone would not say which;
     * `weekday` counts from Sunday and `month` from zero.
     */
    dayAhead: (weekday: number, day: number, month: number | null): string =>
      `${
        ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'][weekday] ?? ''
      } ${String(day)}${
        month === null
          ? ''
          : ` de ${
              [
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
              ][month] ?? ''
            }`
      }`,
    startsOn: (day: string) => `Empieza el ${day}`,
    firstSession: (title: string) => `Primera sesión: ${title}`,
    seeProgram: 'Ver el programa',
    doneToday: 'Hecha hoy',
    seeSummary: 'Ver resumen',
    /** Around the routine's name, which the screen draws stronger: «Sigue Glúteo B, el viernes 1». */
    next: (day: string) => ({ before: 'Sigue ', after: `, el ${day}` }),
    restToday: 'Hoy descansas',
    tomorrow: 'Mañana',
    food: {
      /** What the figure is when there is no goal to measure it against. */
      today: 'Hoy',
      log: 'Registrar una comida',
      open: (figure: string, line: string) => `Comida: ${figure} kcal. ${line}`,
    },
    /** Read before the assistant's note, which opens what it knows of her. */
    openNote: 'Abrir lo que Spot anotó',
  },
  train: {
    title: 'Entrenamiento',
    loadingRoutines: 'Cargando tus rutinas…',
    failure: {
      read: 'No pudimos cargar tu biblioteca. Inténtalo otra vez.',
      start: 'No pudimos empezar la sesión. Inténtalo otra vez.',
      order: 'No pudimos cambiar de programa. Inténtalo otra vez.',
      remove: 'No pudimos eliminar el programa. Inténtalo otra vez.',
      duplicateProgram: 'No pudimos duplicar el programa. Inténtalo otra vez.',
      duplicateRoutine: 'No pudimos duplicar la rutina. Inténtalo otra vez.',
    },
    create: 'Crear',
    createProgram: 'Crear un programa',
    createRoutine: 'Crear una rutina',
    segments: { programs: 'Programas', routines: 'Rutinas' },
    segmentsLabel: 'Qué parte de tu biblioteca ver',
    filters: { all: 'Todas', 'in-program': 'En programa', standalone: 'Sueltas' },
    otherPrograms: 'Tus otros programas',
    savedPrograms: 'Programas guardados',
    savedNote: 'No los estás siguiendo. Toca uno para retomarlo.',
    openSaved: (title: string) => `Abrir ${title}`,
    savedDraft: 'Borrador',
    trainProgram: (title: string) => `Entrenar ${title}`,
    more: (title: string) => `Más opciones de ${title}`,
    newRoutine: 'Crear rutina',
    newRoutineCaption: 'Elige ejercicios, series y repeticiones',
    edit: 'Editar',
    duplicate: 'Duplicar',
    remove: 'Eliminar',
    removeTitle: (title: string) => `¿Eliminar «${title}»?`,
    menu: {
      editRoutine: 'Editar rutina',
      editRoutineDetail: 'Cambia ejercicios, series o descansos',
      duplicateRoutine: 'Duplicar rutina',
      duplicateDetail: 'Una copia tuya para cambiarla',
      duplicatePro: 'Disponible con Pro',
      removeRoutine: 'Eliminar rutina',
      removeRoutineDetail: 'Sale de tu biblioteca',
      editProgram: 'Editar programa',
      editProgramDetail: 'Cambia semanas, días y rutinas',
      duplicateProgram: 'Duplicar programa',
      removeProgram: 'Eliminar programa',
      removeProgramDetail: 'Sale de tu biblioteca y de tu agenda',
      removeSavedDetail: 'Sale de tu biblioteca',
    },
    current: 'En curso',
    done: 'Hecha',
  },
  save: {
    expired: 'Tu sesión venció. Vuelve a entrar para continuar.',
    offline: 'No pudimos guardar. Revisa tu conexión.',
    stale: 'Se guardó desde otro sitio. Ciérralo y vuelve a abrirlo.',
    refused: 'El servidor rechazó el guardado. Es un fallo nuestro, no tuyo.',
    gone: 'Esto ya no existe. Puede que se haya descartado desde otro sitio.',
    programmeLimit: 'Tu plan no deja seguir otro programa. Este quedó guardado como borrador.',
    discardFailed: 'No pudimos descartar la rutina. Inténtalo otra vez.',
    lastRoutineOf: (program: string) =>
      `«${program}» no puede quedarse sin rutinas. Añádele otra antes de descartar esta.`,
    lastRoutine: 'Un programa no puede quedarse sin rutinas. Añade otra al que sólo tiene esta.',
  },
  issues: {
    unnamed: { title: 'La rutina no tiene nombre', hint: 'Ponle uno arriba' },
    tooLong: { title: 'El nombre es demasiado largo', hint: 'Acórtalo un poco' },
    noExercises: { title: 'La rutina no tiene ejercicios', hint: 'Añade al menos uno' },
    noSets: (exercise: string) => `«${exercise}» no tiene ninguna serie`,
    noSetsHint: 'Añádele al menos una',
    emptySet: (exercise: string) => `«${exercise}» tiene una serie vacía`,
    emptySetHint: 'Ponle repeticiones',
    tooHeavy: (exercise: string) => `«${exercise}» pasa del peso máximo`,
    tooHeavyHint: (most: number, unit: string) => `El máximo es ${most} ${unit}`,
  },
  sets: {
    kinds: {
      normal: 'Normal',
      warmup: 'Calentamiento',
      to_failure: 'Al fallo',
      drop: 'Descendente',
    },
    details: {
      normal: 'Serie de trabajo, la que cuenta para el volumen',
      warmup: 'Carga ligera, no suma al volumen',
      to_failure: 'Hasta no poder más. Sin número de repeticiones',
      drop: 'Bajas peso y sigues sin descansar',
    },
    none: 'Sin series',
    toFailure: (count: number) => `${plural(count, 'serie', 'series')} · al fallo`,
    varies: (count: number) => `${plural(count, 'serie', 'series')} · varía`,
    restUnset: 'Sin descanso definido',
    noRest: 'Sin descanso',
    /** A chip's «none», which is a choice, unlike «not set». */
    restNone: 'Ninguno',
  },
  load: {
    noEnd: 'Sin fecha de fin',
    weeks: (count: number) => (count === 1 ? '1 semana' : `${String(count)} semanas`),
    noDays: 'sin días puestos todavía',
    daysPerWeek: (count: number) =>
      count === 1 ? '1 día por semana' : `${String(count)} días por semana`,
    sessions: (count: number) => (count === 1 ? '1 sesión' : `${String(count)} sesiones`),
  },
  exercises: {
    seeResults: (count: number) =>
      count === 1 ? 'Ver 1 ejercicio' : `Ver ${String(count)} ejercicios`,
    any: 'cualquiera',
    groups: (count: number) => (count === 1 ? '1 grupo' : `${String(count)} grupos`),
    kinds: (count: number) => (count === 1 ? '1 tipo' : `${String(count)} tipos`),
    count: (count: number) => (count === 1 ? '1 ejercicio' : `${String(count)} ejercicios`),
    filtered: 'filtrado',
    add: 'Añadir',
    addCount: (count: number) =>
      count === 1 ? 'Añadir 1 ejercicio' : `Añadir ${String(count)} ejercicios`,
    addShort: (count: number) => `Añadir ${String(count)}`,
    regions: { upper: 'TREN SUPERIOR', lower: 'TREN INFERIOR', general: 'GENERAL' },
    searchFailed: 'No pudimos buscar en el catálogo. Inténtalo otra vez.',
    replaceTitle: 'Reemplazar ejercicio',
    addTitle: 'Añadir ejercicio',
    replaceHint: 'Toca el que lo sustituye',
    pickHint: 'Toca los que quieras',
    chosen: (count: number) => `${String(count)} ${count === 1 ? 'elegido' : 'elegidos'}`,
    search: 'Buscar ejercicio',
    searchPlaceholder: 'Busca por nombre',
    equipment: 'Equipamiento',
    muscles: 'Musculatura',
    removeFilter: (name: string) => `Quitar ${name}`,
    clearAll: 'Quitar todos',
    clearAllLabel: 'Quitar todos los filtros',
    nothingFiltered: 'Nada con esos filtros. Quita alguno para ver más.',
    allTaken: 'Tu rutina ya tiene todos los ejercicios del catálogo.',
    loading: 'Cargando el catálogo…',
    onlyGlobal: 'Solo el catálogo global de Allfit One.',
    details: (name: string) => `Ver el detalle de ${name}`,
    musclesHint: 'Toca en la figura o en la lista',
    muscleCount: (count: number) => `${String(count)} ${count === 1 ? 'músculo' : 'músculos'}`,
    remove: 'Quitar',
    front: 'FRENTE',
    back: 'ESPALDA',
    onlyInList: 'Cardio y Cuerpo completo no son músculos y no están en la figura: van solo aquí.',
    equipmentHint: 'Con qué vas a entrenar',
    withWhat: 'CON QUÉ',
    equipmentNote: 'Dice con qué es compatible un ejercicio, no qué hay en tu gimnasio.',
  },
  movement: {
    readFailed: 'No pudimos abrir este ejercicio. Inténtalo otra vez.',
    how: 'CÓMO SE HACE',
    variants: 'VARIANTES',
    eyebrow: 'MOVIMIENTO DEL CATÁLOGO',
    aliases: (aliases: string) => `También: ${aliases}`,
    loading: 'Cargando el ejercicio…',
    demoOf: (name: string) => `Ejecución de ${name}`,
    stopDemo: 'Detener la demostración',
    playDemo: 'Reproducir la demostración',
    works: 'QUÉ TRABAJA',
    sections: 'Secciones del ejercicio',
    add: 'Añadir a la rutina',
  },
  routine: {
    suggestions: ['Empuje', 'Tirón', 'Pierna', 'Full body'],
    loadFailed: 'No pudimos abrir el borrador. Revisa tu conexión.',
    limit: 'Tu plan llegó a su límite de rutinas propias. Lo que escribiste sigue aquí.',
    exercise: 'Ejercicio',
    sheets: {
      leaving: '¿Guardas esta rutina?',
      discarding: '¿Descartar cambios?',
      'set-kind': 'Tipo de serie',
      rest: 'Descanso entre series',
      superset: 'Superserie',
      menu: 'Ejercicio',
    },
    status: {
      saving: 'Guardando…',
      unsaved: 'Sin guardar',
      published: 'Publicada',
      changed: 'Con cambios sin guardar',
      draftSaved: 'Borrador guardado',
      notYet: 'Aún sin guardar',
    },
    newRoutine: 'Nueva rutina',
    done: 'Listo',
    missing: (count: number) =>
      count === 1 ? 'Falta una cosa para guardar' : `Faltan ${String(count)} cosas para guardar`,
    nameLabel: 'Ponle un nombre',
    namePlaceholder: 'Empuje, Pierna, Día 1…',
    exercises: 'Ejercicios',
    sets: 'Series',
    empty: {
      title: 'Todavía no hay ejercicios',
      body: 'Busca en el catálogo y añade el primero. Luego le pones series, peso y descanso.',
      editing: 'Los cambios se aplican al guardar. Necesita conexión.',
      writing: 'Se guarda como borrador según escribes. Necesita conexión.',
    },
    open: (exercise: string) => `Abrir ${exercise}`,
    close: (exercise: string) => `Cerrar ${exercise}`,
    superset: (letter: string) => `Superserie ${letter}`,
    searchAndAdd: 'Buscar y añadir ejercicio',
    addExercise: 'Añadir ejercicio',
    discarding: {
      body: 'Lo que cambiaste aquí no se ha aplicado todavía. Si lo descartas, la rutina se queda como estaba.',
      discard: 'Descartar cambios',
      keep: 'Seguir editando',
    },
    leaving: {
      body: 'Se está guardando como borrador según escribes. Puedes dejarla para después o tirarla.',
      save: 'Guardar borrador',
      discard: 'Descartar rutina',
    },
    /** Asked once the edited routine is saved, about the programmes that hold it. */
    programs: {
      title: (programs: number): string =>
        programs === 1 ? '¿Usarla también en tu programa?' : '¿Usarla también en tus programas?',
      body: (programs: readonly string[]) =>
        programs.length === 1
          ? `«${programs[0] ?? ''}» sigue con la rutina como estaba. Lo que ya entrenaste no cambia.`
          : `${String(programs.length)} programas siguen con la rutina como estaba. Lo que ya entrenaste no cambia.`,
      adopt: 'Usar los cambios',
      keep: 'Dejarlo como está',
      failed: 'La rutina está guardada, pero no pudimos cambiar el programa. Inténtalo otra vez.',
    },
    supersetNote:
      'Se hacen seguidos, sin descanso entre medias. El que elijas queda al lado de este.',
    menu: {
      replace: 'Reemplazar ejercicio',
      replaceDetail: 'Buscar otro y conservar las series',
      unchain: 'Quitar de la superserie',
      unchainDetail: 'Deja de encadenarse con su vecino',
      chain: 'Hacer superserie',
      chainAlone: 'Necesitas otro ejercicio en la rutina',
      chainDetail: 'Encadenarlo con otro ejercicio',
    },
    table: {
      kind: 'Tipo',
      reps: 'Reps',
      unit: (unit: string, other: string) => `Peso en ${unit}. Cambiar a ${other}`,
      kindOf: (order: number, kind: string) => `Tipo de la serie ${String(order)}: ${kind}`,
      repsOf: (order: number) => `Repeticiones de la serie ${String(order)}`,
      repsUnit: 'reps',
      /** What a set to failure shows where its reps would be. */
      max: 'máx',
      loadOf: (order: number, unit: string) => `Peso de la serie ${String(order)} en ${unit}`,
      removeSet: (order: number) => `Quitar la serie ${String(order)}`,
      addSet: 'Añadir serie',
      addSetLabel: 'Añadir una serie',
      more: 'Más opciones',
    },
    handle: {
      order: (exercise: string) => `Orden de ${exercise}`,
      of: (position: number, count: number) => `${String(position)} de ${String(count)}`,
      hint: 'Con el ejercicio cerrado, mantén pulsado y arrastra para moverlo',
      down: 'Bajarlo un lugar',
      up: 'Subirlo un lugar',
    },
  },
  card: {
    noExercisesYet: 'Todavía sin ejercicios',
    unnamed: 'Sin nombre',
    preview: (name: string) => `Previsualización: así se verá ${name} en Entrenamiento`,
    setsByMuscle: 'SERIES POR MÚSCULO',
    seeDetail: 'Ver el detalle',
    backToCover: 'Volver a la portada',
    seeRoutine: 'Ver rutina',
    session: 'SESIÓN',
  },
  sheets: {
    thatDay: 'ese día',
    question: '¿Qué toca este día?',
    first: {
      line: 'Todavía está libre. Una rutina es la sesión que se repite: sus ejercicios, sus series y sus pesos.',
      create: 'Crear una rutina',
      createCaption: 'Eliges ejercicios, series y pesos',
      later: 'Cuando tengas una, podrás ponerla en cualquier día del programa.',
    },
    search: 'Buscar rutina',
    figures: (exercises: number, sets: number) =>
      `${plural(exercises, 'ejercicio', 'ejercicios')} · ${plural(sets, 'serie', 'series')}`,
    noMatch: 'Ninguna de tus rutinas se llama así.',
    /** `day` as a sentence writes it: «lunes». */
    leaveFree: (day: string | undefined) =>
      day === undefined ? 'Dejar el día libre' : `Dejar el ${day} libre`,
    rest: 'Día de descanso',
    drafts: 'Tienes rutinas en borrador. Publícalas para poder ponerlas en un día.',
    createNew: 'Crear una rutina nueva',
  },
  editor: {
    days: [
      { letter: 'L', name: 'lunes' },
      { letter: 'M', name: 'martes' },
      { letter: 'X', name: 'miércoles' },
      { letter: 'J', name: 'jueves' },
      { letter: 'V', name: 'viernes' },
      { letter: 'S', name: 'sábado' },
      { letter: 'D', name: 'domingo' },
    ],
    readFailed: 'No pudimos cargar tus rutinas. Inténtalo otra vez.',
    openFailed: 'No pudimos abrir este programa. Inténtalo otra vez.',
    notMine: 'Este programa no se puede editar aquí.',
    /** What a programme is; it names Entrenar because that is a tab somebody can open. */
    whatItIs:
      'Un programa es tu semana de entrenamiento, repetida. Eliges qué rutina toca cada día y, si quieres, cuántas semanas dura; al publicarlo, esas rutinas te aparecen en Entrenar, semana a semana.',
    status: {
      saving: 'Guardando…',
      unsaved: 'Sin guardar',
      published: 'Publicado',
      changed: 'Con cambios sin guardar',
      draft: 'Programa propio · borrador',
      notYet: 'Aún sin guardar',
    },
    newProgram: 'Programa nuevo',
    namePlaceholder: 'Fuerza inicial, Mi plan…',
    baseWeek: 'La semana base',
    dayFilled: (day: string, routine: string) => `${day}: ${routine}. Cambiar`,
    dayFree: (day: string) => `${day}: libre. Poner una rutina`,
    free: 'Libre',
    included: 'Rutinas que incluye',
    noneIncluded: 'Todavía no hay ninguna rutina en la semana.',
    save: 'Guardar programa',
    /** Before she builds it: what saving will do when her plan has no place left. */
    planFull: (limit: number, leaving: string) =>
      `Tu plan permite ${limit === 1 ? 'un programa' : `${String(limit)} programas`} a la vez. Al guardar este, sale ${leaving}.`,
    keepTitle: '¿Guardas este programa?',
    whatOn: (day: string) => `Qué toca el ${day}`,
    whatOnThatDay: 'Qué toca ese día',
    leaving:
      'Se está guardando como borrador según lo armas. Puedes dejarlo para después o tirarlo.',
    discardProgram: 'Descartar programa',
    discarding:
      'Lo que cambiaste aquí no se ha aplicado todavía. Si lo descartas, el programa se queda como estaba.',
    duration: {
      title: 'Duración del programa',
      removeEnd: 'Quitar la fecha de fin. Se repetirá hasta que la cambies',
      less: (now: string) => `Quitar una semana. Ahora ${now}`,
      addEnd: 'Ponerle una fecha de fin, de una semana',
      more: (now: string) => `Añadir una semana. Ahora ${now}`,
    },
  },
}
