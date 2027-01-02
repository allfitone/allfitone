/**
 * The assistant in Space: its consent (HU-SP-124, HU-SP-125) and the summary of a week
 * (HU-SP-126, HU-SP-127). «Spot» is the name it is sold under: it lives in these words
 * and in no technical name.
 *
 * **A consent version is a text.** The words of each are the ones the owner approved,
 * kept in `allfitone-docs/products/space/ASSISTANT_CONSENT_TEXT.md`. A word changed here
 * is another version there, with its migration: never an edit of one. `2026-12-25` is
 * `2026-12-23` naming «Privacidad», as her profile calls the group where she takes the
 * consent back. `2026-12-26` is that one saying an external AI instead of its vendor and
 * country, which the privacy policy names. The earlier ones stay: they are what whoever
 * accepted them was told.
 *
 * It speaks in the first person and to the data, as its voice is defined: «No pude
 * escribir tu resumen», not «Ocurrió un error».
 */

export interface ConsentWords {
  readonly title: string
  readonly intro: string
  readonly sections: readonly { readonly heading: string; readonly body: string }[]
}

const TEXTS: Readonly<Record<string, ConsentWords>> = {
  '2026-12-23': {
    title: 'Spot mira tu progreso para ayudarte',
    intro:
      'Spot es la inteligencia de Allfit One. Revisa tus registros por su cuenta y te avisa cuando ve algo útil: un récord, un ejercicio que se estancó o un cambio que te conviene.',
    sections: [
      {
        heading: 'Qué usa.',
        body: 'Tus entrenamientos, tus planes, tu nutrición, tus medidas, lo que contaste en tu perfil y las molestias que declaraste. También la foto de una comida, cuando pides reconocerla.',
      },
      {
        heading: 'A dónde va.',
        body: 'Lo necesario para cada tarea se envía a Claude, un modelo de Anthropic que funciona en Amazon Web Services, en Estados Unidos. No se guarda allá ni se usa para entrenar modelos.',
      },
      {
        heading: 'Qué no se envía.',
        body: 'Tu nombre, tu correo, tu teléfono, tu documento, tu dirección y tu foto de perfil.',
      },
      {
        heading: 'Si entrenas con un profesional.',
        body: 'Spot también le avisa sobre lo que tú ya compartes con él, y nada más. Él decide si cambia tu plan. Si no autorizas a Spot, tu profesional lo sabrá.',
      },
      {
        heading: 'Cuánto se guarda.',
        body: 'En Allfit One, los avisos y las notas de Spot duran 12 meses, y los datos con los que los escribió, 90 días. Tus resúmenes semanales se quedan hasta que los borres.',
      },
      {
        heading: 'Tú mandas.',
        body: 'Retiras esta autorización cuando quieras en «Mis datos». Spot deja de mirar tus registros, se borran sus notas y se cancelan sus propuestas pendientes. Lo que ya cambió en tu plan se queda. Sin autorizarlo, el resto de la app funciona igual.',
      },
    ],
  },
  '2026-12-25': {
    title: 'Spot mira tu progreso para ayudarte',
    intro:
      'Spot es la inteligencia de Allfit One. Revisa tus registros por su cuenta y te avisa cuando ve algo útil: un récord, un ejercicio que se estancó o un cambio que te conviene.',
    sections: [
      {
        heading: 'Qué usa.',
        body: 'Tus entrenamientos, tus planes, tu nutrición, tus medidas, lo que contaste en tu perfil y las molestias que declaraste. También la foto de una comida, cuando pides reconocerla.',
      },
      {
        heading: 'A dónde va.',
        body: 'Lo necesario para cada tarea se envía a Claude, un modelo de Anthropic que funciona en Amazon Web Services, en Estados Unidos. No se guarda allá ni se usa para entrenar modelos.',
      },
      {
        heading: 'Qué no se envía.',
        body: 'Tu nombre, tu correo, tu teléfono, tu documento, tu dirección y tu foto de perfil.',
      },
      {
        heading: 'Si entrenas con un profesional.',
        body: 'Spot también le avisa sobre lo que tú ya compartes con él, y nada más. Él decide si cambia tu plan. Si no autorizas a Spot, tu profesional lo sabrá.',
      },
      {
        heading: 'Cuánto se guarda.',
        body: 'En Allfit One, los avisos y las notas de Spot duran 12 meses, y los datos con los que los escribió, 90 días. Tus resúmenes semanales se quedan hasta que los borres.',
      },
      {
        heading: 'Tú mandas.',
        body: 'Retiras esta autorización cuando quieras en «Privacidad». Spot deja de mirar tus registros, se borran sus notas y se cancelan sus propuestas pendientes. Lo que ya cambió en tu plan se queda. Sin autorizarlo, el resto de la app funciona igual.',
      },
    ],
  },
  '2026-12-26': {
    title: 'Spot mira tu progreso para ayudarte',
    intro:
      'Spot es la inteligencia de Allfit One. Revisa tus registros por su cuenta y te avisa cuando ve algo útil: un récord, un ejercicio que se estancó o un cambio que te conviene.',
    sections: [
      {
        heading: 'Qué usa.',
        body: 'Tus entrenamientos, tus planes, tu nutrición, tus medidas, lo que contaste en tu perfil y las molestias que declaraste. También la foto de una comida, cuando pides reconocerla.',
      },
      {
        heading: 'A dónde va.',
        body: 'Lo necesario para cada tarea se envía a una inteligencia artificial externa. No lo guarda ni lo usa para entrenarse.',
      },
      {
        heading: 'Qué no se envía.',
        body: 'Tu nombre, tu correo, tu teléfono, tu documento, tu dirección y tu foto de perfil.',
      },
      {
        heading: 'Si entrenas con un profesional.',
        body: 'Spot también le avisa sobre lo que tú ya compartes con él, y nada más. Él decide si cambia tu plan. Si no autorizas a Spot, tu profesional lo sabrá.',
      },
      {
        heading: 'Cuánto se guarda.',
        body: 'En Allfit One, los avisos y las notas de Spot duran 12 meses, y los datos con los que los escribió, 90 días. Tus resúmenes semanales se quedan hasta que los borres.',
      },
      {
        heading: 'Tú mandas.',
        body: 'Retiras esta autorización cuando quieras en «Privacidad». Spot deja de mirar tus registros, se borran sus notas y se cancelan sus propuestas pendientes. Lo que ya cambió en tu plan se queda. Sin autorizarlo, el resto de la app funciona igual.',
      },
    ],
  },
}

export const assistant = {
  title: 'Spot',
  entry: { name: 'Spot', caption: 'Lo que mira de ti y lo que te deja' },
  unreadable: 'No pude leer esto. Revisa tu conexión e inténtalo otra vez.',
  invite: {
    read: 'Leer y autorizar',
    note: 'Sin autorizarlo, el resto de la app funciona igual.',
    withdrawn: (date: string) => `Retiraste tu autorización el ${date}.`,
    textChanged: 'El texto de la autorización cambió. Léelo para seguir con Spot.',
  },
  consent: {
    screen: 'Autorizar a Spot',
    accept: 'Autorizar a Spot',
    decline: 'Ahora no',
    failed: 'No pude guardar tu autorización. Inténtalo otra vez.',
    replaced: 'Este texto cambió mientras lo leías. Vuelve a abrirlo para leer el vigente.',
    texts: TEXTS,
  },
  authorization: {
    title: 'Tu autorización',
    row: (date: string) => `Autorizaste a Spot el ${date}`,
    badge: 'Autorizado',
    since: (date: string) => `Autorizaste a Spot el ${date}.`,
    version: (date: string) => `Con el texto del ${date}.`,
    scope: 'Vale para todo lo que hace Spot, aquí y con tu profesional.',
    words: 'Lo que autorizaste',
    withdraw: 'Retirar autorización',
    sheet: {
      title: '¿Retirar la autorización a Spot?',
      lines: [
        'Spot deja de mirar tus registros.',
        'Se borran sus notas y se cancelan sus propuestas pendientes.',
        'Lo que ya cambió en tu plan se queda.',
        'Tus resúmenes semanales se quedan hasta que los borres.',
        'Si entrenas con un profesional, lo sabrá.',
      ],
      confirm: 'Retirar autorización',
      keep: 'Conservarla',
    },
    failed: 'No pude retirar tu autorización. Inténtalo otra vez.',
  },
  week: {
    label: 'Tu semana',
    card: (range: string) => `Spot · ${range}`,
    rangeIn: (from: number, to: number, month: string) =>
      `${String(from)} – ${String(to)} ${month}`,
    rangeAcross: (from: number, fromMonth: string, to: number, toMonth: string) =>
      `${String(from)} ${fromMonth} – ${String(to)} ${toMonth}`,
    ask: {
      title: 'Te digo cómo te fue esta semana, con tus números.',
      body: 'Leo tu entrenamiento y tu nutrición de lunes a domingo.',
      action: 'Pedir el resumen de esta semana',
    },
    lastWeek: {
      name: (range: string) => `Semana pasada · ${range}`,
      caption: 'Todavía no me lo has pedido.',
      action: 'Pedir',
    },
    writing: {
      title: 'Estoy leyendo tu semana…',
      body: 'Tarda unos segundos. Si sales, lo encuentras aquí cuando esté listo.',
    },
    written: { read: 'Leer', again: 'Pedirlo otra vez' },
    locked: {
      badge: 'Pro',
      title: 'El resumen semanal viene con Allfit Pro.',
      body: 'Tus resúmenes anteriores siguen aquí.',
      action: 'Ver Allfit Pro',
    },
    ceiling: {
      title: 'Llegaste al límite de resúmenes de esta semana.',
      from: (day: string) => `Puedes pedir otro desde el ${day}.`,
      later: 'Puedes pedir otro la próxima semana.',
      day: (weekday: string, day: number, month: string) => `${weekday} ${String(day)} ${month}`,
    },
    nothing: {
      title: 'Esta semana no tiene nada registrado.',
      body: 'Registra una sesión o una comida y vuelve a pedírmelo.',
    },
    failed: {
      title: 'No pude escribir tu resumen.',
      body: 'No se guardó nada y este intento no cuenta. Inténtalo otra vez.',
      retry: 'Intentar otra vez',
    },
    stillWriting: {
      title: 'Sigo escribiendo tu resumen.',
      body: 'Está tardando más de lo normal. Lo encuentras aquí cuando esté listo.',
      check: 'Ver si ya está',
    },
  },
  earlier: {
    label: 'Resúmenes anteriores',
    generated: (date: string) => `Generado el ${date}`,
  },
  summary: {
    label: 'Spot · Resumen de tu semana',
    sections: {
      training: 'Entrenamiento',
      nutrition: 'Nutrición',
      changes: 'Frente a la semana anterior',
    },
    sources: {
      training: 'tu entrenamiento',
      nutrition: 'tu nutrición',
      nutrition_goal: 'tu meta de nutrición',
    },
    and: 'y',
    written: (date: string, sources: string) => `Generado por Spot el ${date} con ${sources}.`,
    remove: 'Borrar este resumen',
    sheet: {
      title: (range: string) => `¿Borrar el resumen del ${range}?`,
      lead: 'Solo se borra el resumen. Tus sesiones y tus comidas no se tocan.',
      confirm: 'Borrar resumen',
      keep: 'Conservarlo',
    },
    removeFailed: 'No pude borrarlo. Inténtalo otra vez.',
    gone: 'Este resumen ya no existe.',
  },
  forYou: { label: 'Para ti', controls: 'Tú mandas' },
  /** An exercise the API could not name for her. */
  movement: { own: 'tu ejercicio' },
  /** What a kind of signal is called, and how it reads after «Ya no te aviso de». */
  signals: {
    'missed-sessions': { name: 'Sesiones perdidas', muted: 'tus sesiones perdidas' },
    'stalled-progress': { name: 'Estancamiento', muted: 'tus estancamientos' },
    'performance-drop': { name: 'Caída de rendimiento', muted: 'tus caídas de rendimiento' },
    progress: { name: 'Progreso', muted: 'tu progreso' },
    'nutrition-gap': { name: 'Nutrición', muted: 'tu nutrición' },
    'plan-ending': { name: 'Plan por terminar', muted: 'el final de tu plan' },
  },
  /** «57,5 kg × 6», «6 repeticiones», «4 series». */
  figures: {
    set: (load: string, reps: number) => `${load} × ${String(reps)}`,
    reps: (count: number) => (count === 1 ? '1 repetición' : `${String(count)} repeticiones`),
    sets: (count: number) => (count === 1 ? '1 serie' : `${String(count)} series`),
    arrow: (from: string, to: string) => `${from} → ${to}`,
  },
  note: {
    card: 'Spot · Nota',
    alertCard: 'Spot · Aviso',
    useful: 'Me sirve',
    notUseful: 'No me sirve',
    mute: 'No me avises de esto',
    answered: { useful: 'Te sirvió', not_useful: 'No te sirvió' },
    muted: (what: string) =>
      `Ya no te aviso de ${what}. Lo vuelves a encender en «Lo que Spot sabe de ti».`,
    failed: 'No pude guardar tu respuesta. Inténtalo otra vez.',
    remove: 'Borrar esta nota',
    sheet: {
      title: '¿Borrar esta nota?',
      lead: 'Se borra ahora, con lo que leí para escribirla. No vuelvo a usarla.',
      confirm: 'Borrar nota',
      keep: 'Conservarla',
    },
    removeFailed: 'No pude borrarla. Inténtalo otra vez.',
  },
  proposal: {
    card: 'Spot · Propuesta',
    see: 'Ver y decidir',
    kinds: { target_load: 'Carga', target_sets: 'Series', target_reps: 'Repeticiones' },
    change: (movement: string, kind: string) => `${movement} · ${kind}`,
    evidence: (count: number) =>
      count === 1 ? 'Me apoyo en esta sesión' : `Me apoyo en estas ${String(count)} sesiones`,
    waits: (day: string) => `Tu rutina no cambia hasta que la apliques. Vence el ${day}.`,
    apply: 'Aplicar',
    adjust: 'Ajustar',
    notNow: 'Ahora no',
    adjustSheet: {
      title: (movement: string) => `Ajustar · ${movement}`,
      lead: 'Cambia lo que quieras. Lo que no toques entra como lo propuse.',
      load: (unit: string) => `Carga (${unit})`,
      hint: (current: string, proposed: string) =>
        `Hoy tu rutina pide ${current}. Propuse ${proposed}.`,
      apply: 'Aplicar con estos valores',
      back: 'Volver',
      problems: {
        empty: 'Escribe un valor.',
        'not-whole': 'Tiene que ser un número entero.',
        'out-of-range': 'Ese valor no cabe en tu rutina.',
      },
    },
    applied: 'Listo. Las sesiones que te faltan ya piden el cambio.',
    dismissed: 'Descartada. Tu rutina sigue como estaba.',
    failures: {
      unpublished:
        'Tu rutina tiene cambios sin publicar. Publícalos o descártalos y vuelve a aplicar.',
      ended: 'Esta propuesta ya no espera tu respuesta. Tu rutina no cambió.',
      gone: 'Esta propuesta ya no existe.',
      values: 'Esos valores no caben en este ejercicio, o dejan tu rutina igual.',
      other: 'No pude aplicarla. No cambió nada, así que puedes intentarlo otra vez.',
    },
    status: {
      pending: (day: string) => `Espera tu respuesta · vence el ${day}`,
      confirmed: (day: string) => `La aplicaste el ${day}`,
      dismissed: (day: string) => `La descartaste el ${day}`,
      expired: 'Venció sin respuesta',
      superseded: {
        plan_changed: 'Dejó de aplicar: cambiaste tu rutina',
        other: 'Dejó de aplicar: lo que vi ya no pasa',
      },
      cancelled: {
        professional_assigned: 'Se canceló: ahora un profesional decide los cambios de tu plan',
        plan_not_own: 'Se canceló: ese plan no es tuyo para cambiarlo',
        consent_withdrawn: 'Se canceló cuando retiraste tu autorización',
        sessions: 'Se canceló: las sesiones en que me apoyaba cambiaron',
        other: 'Se canceló',
      },
    },
    /** A proposal whose words were emptied: how it ended is all that is left. */
    emptied: 'Propuesta sin contenido',
    forget: 'Olvidar esto',
    forgetSheet: {
      title: '¿Olvidar esta propuesta?',
      applied: 'Borro lo que decía y no vuelvo a usarlo. El cambio que hizo en tu rutina se queda.',
      other: 'Se borra completa y no vuelvo a usarla.',
      confirm: 'Olvidar',
      keep: 'Conservarla',
    },
    forgetFailed: 'No pude olvidarla. Inténtalo otra vez.',
    unreadable: 'No pude leer tus propuestas. Revisa tu conexión e inténtalo otra vez.',
  },
  outcome: {
    label: 'Tres semanas después',
    results: { improved: 'Mejoró', flat: 'Se mantuvo', declined: 'Bajó', unknown: 'Sin dato' },
    sets: (before: string, after: string) => `Tu mejor serie pasó de ${before} a ${after}.`,
    same: (set: string) => `Tu mejor serie sigue en ${set}.`,
    unknown: 'No volviste a entrenar este ejercicio en las tres semanas siguientes.',
  },
  change: {
    card: 'Spot · Cambio en tu plan',
    screen: 'Cambios en tu plan',
    row: { name: 'Cambios en tu plan', caption: 'Lo que confirmó tu profesional' },
    confirmed: (day: string) => `Lo propuse y tu profesional lo confirmó el ${day}.`,
    adjusted: 'Tu profesional ajustó los valores antes de confirmarlo.',
    observation: 'Tu profesional te escribió',
    see: 'Ver el cambio',
    empty: {
      title: 'Aquí verás por qué cambia tu plan',
      body: 'Cuando tu profesional confirme un cambio que le propuse, lo lees aquí con su explicación.',
    },
    unreadable: 'No pude leer los cambios de tu plan. Revisa tu conexión e inténtalo otra vez.',
  },
  /** What is said before the first set and between two: short, because it is read mid-rest. */
  tips: {
    raise: (spare: number, load: string) =>
      `Te sobraron ${String(spare)}. Sube a ${load} en la próxima.`,
    hold: (load: string) => `Vas en tu punto. Quédate en ${load}.`,
    lower: (load: string, reps: number) => `Baja a ${load} y cierra las ${String(reps)}.`,
    rest: (rest: string, load: string) => `Descansaste poco. Toma ${rest} y repite con ${load}.`,
    restOf: (seconds: number) =>
      seconds === 60
        ? 'el minuto completo'
        : seconds % 60 === 0
          ? `los ${String(seconds / 60)} minutos`
          : `los ${String(seconds)} segundos`,
    aim: (load: string, reps: number) =>
      `La última vez hiciste ${load} × ${String(reps)}. Hoy busca ${String(reps + 1)}.`,
    improvedReps: (more: number) =>
      more === 1
        ? '¡Mejoraste! Una repetición más que la última vez.'
        : `¡Mejoraste! ${String(more)} repeticiones más que la última vez.`,
    improvedLoad: (more: string) => `¡Mejoraste! ${more} más que la última vez.`,
    start: (load: string, reps: number, suggested: string) =>
      `La última vez hiciste ${load} × ${String(reps)} en todas. Hoy prueba ${suggested}.`,
    use: (load: string) => `Usar ${load}`,
    keep: (load: string) => `Seguir con ${load}`,
    read: 'Entendido',
  },
  meal: {
    screen: 'Comida sugerida',
    /** «¿Te armo una cena…?»: the meal with its article. */
    nouns: {
      breakfast: 'un desayuno',
      lunch: 'un almuerzo',
      dinner: 'una cena',
      snack: 'un snack',
    },
    /** «Te faltan 40 g de proteína.»: what her goal still asks for. */
    lacking: {
      protein: (left: string) => `Te faltan ${left} g de proteína.`,
      energy: (left: string) => `Te quedan ${left} kcal.`,
      carbohydrates: (left: string) => `Te faltan ${left} g de carbohidratos.`,
      fat: (left: string) => `Te faltan ${left} g de grasa.`,
    },
    offer: (lacking: string, meal: string) =>
      `${lacking} ¿Te armo ${meal} con lo que sueles comer?`,
    open: 'Abre la comida que te armo',
    label: (meal: string) => `Spot · ${meal}`,
    asking: {
      title: 'Estoy armando tu comida',
      body: 'Elijo entre los alimentos que ya registraste.',
    },
    carries: {
      protein: (grams: string) => `${grams} g de proteína`,
      carbohydrates: (grams: string) => `${grams} g de carbohidratos`,
      fat: (grams: string) => `${grams} g de grasa`,
    },
    figures: (carried: string) => `Aporta ${carried}`,
    grams: (grams: string) => `${grams} g`,
    basis: 'La armé con alimentos que ya registraste, en cantidades como las que sueles comer.',
    add: 'Agregar',
    another: 'Dame otra opción',
    nothingLeft: {
      title: 'Hoy no hace falta otra comida',
      body: 'Ya llegaste a tu meta de hoy, o no te quedan calorías para una comida más.',
    },
    nothingLogged: {
      title: 'No tengo con qué armarla',
      body: 'La armo con alimentos del catálogo que ya registraste. Registra una comida buscando sus alimentos y vuelve a pedírmela.',
      action: 'Registrar una comida',
    },
    nothingNew: {
      title: 'No tengo otra opción para hoy',
      body: 'Con los alimentos que has registrado no me sale otra comida que se ajuste a tu meta de hoy. Registra otros y te armo más.',
    },
    needsConsent: {
      title: 'Necesito tu autorización',
      body: 'Para armarte una comida leo lo que registras. Autorízame y vuelve a pedirla.',
      action: 'Leer y autorizar',
    },
    locked: {
      title: 'Las comidas sugeridas vienen con Allfit Pro.',
      body: 'Tus comidas y tu meta siguen aquí.',
      action: 'Ver Allfit Pro',
    },
    ceiling: { title: 'Ya te armé varias hoy', body: 'Mañana te armo más.' },
    failed: {
      title: 'No pude armarla',
      body: 'No guardé nada. Inténtalo otra vez.',
      retry: 'Intentar otra vez',
    },
    addFailed: 'No pude agregarla. Inténtalo otra vez.',
    addGone: 'Esta comida ya no se puede agregar. Pídeme otra opción.',
  },
  level: {
    screen: 'Cuánto hace Spot',
    options: {
      proposes: {
        name: 'Avisa y propone',
        caption: 'Te digo lo que veo y te dejo cambios listos para aplicar en tu rutina.',
      },
      flags: {
        name: 'Avisa',
        caption: 'Te digo lo que veo. Lo que sería una propuesta te llega como aviso.',
      },
      off: {
        name: 'Apagado',
        caption:
          'No te aviso nada. No retira tu autorización ni borra nada, y lo enciendes cuando quieras.',
      },
    },
    note: 'Si entrenas con un profesional, esa persona decide los cambios de tu plan y nunca se entera de lo que elijas aquí.',
    failed: 'No pude guardarlo. No cambió nada, así que puedes intentarlo otra vez.',
    unreadable: 'No pude leer tu elección. Revisa tu conexión e inténtalo otra vez.',
  },
  memory: {
    screen: 'Lo que Spot sabe de ti',
    row: {
      name: 'Lo que Spot sabe de ti',
      caption: 'Lo que contaste y lo que anotó',
    },
    lead: 'Esto es lo que contaste, lo que silenciaste y lo que te escribí. Solo lo uso si me autorizas, junto con tus entrenamientos, tus planes, tu nutrición, tus medidas y la foto de una comida, cuando me pides reconocerla.',
    since: (day: string) => `Desde el ${day}`,
    declared: {
      label: 'Lo que contaste',
      change: 'Cambiar',
      empty: 'No has contado nada de tu entrenamiento.',
      other: 'Otro dato de tu perfil fitness',
    },
    limitations: {
      label: 'Dolor y limitaciones',
      name: (type: string, area: string) => `${type} · ${area}`,
      correct: 'Corregir',
      empty: 'No tienes molestias vigentes.',
    },
    mutes: {
      label: 'Lo que silenciaste',
      since: (day: string) => `Silenciado el ${day}`,
      lift: 'Volver a avisarme',
      empty: 'No has silenciado nada.',
      failed: 'No pude volver a encenderlo. Inténtalo otra vez.',
    },
    notes: {
      label: 'Notas',
      caption: (day: string, answer: string | undefined) =>
        answer === undefined ? day : `${day} · ${answer}`,
      empty: 'Todavía no te he escrito ninguna nota.',
    },
    proposals: {
      label: 'Propuestas',
      empty: 'Todavía no te he propuesto ningún cambio.',
    },
    unreadable: 'No pude leer lo que sé de ti. Revisa tu conexión e inténtalo otra vez.',
  },
}
