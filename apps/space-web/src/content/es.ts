/**
 * Spanish copy for the Space landing.
 *
 * This is the shape every other language must match: `Dictionary` is derived
 * from it, so a missing or extra key in English is a type error, and the unit
 * test also rejects empty strings.
 */

import { accountEs } from './account-es'

export const es = {
  meta: {
    title: 'Allfit Space | App de entrenamiento y nutrición',
    description:
      'App de entrenamiento y nutrición: sigue un programa para tu objetivo, supera tus series de la vez anterior y lleva tus comidas frente a tu meta. Gratis.',
    shareImageAlt:
      'Allfit Space, app de entrenamiento y nutrición: tres pantallas de la app con una sesión en curso, el entrenamiento de hoy y las comidas del día.',
  },
  nav: {
    skip: 'Saltar al contenido',
    label: 'Principal',
    features: 'La app',
    programs: 'Programas',
    privacy: 'Privacidad',
    questions: 'Preguntas',
    language: 'Idioma',
    home: 'Allfit Space, inicio',
    join: 'Únete a la lista',
    openMenu: 'Abrir el menú',
    closeMenu: 'Cerrar el menú',
    menu: 'Secciones de la página',
  },
  stores: {
    soon: 'Próximamente en',
    appStore: 'App Store',
    googlePlay: 'Google Play',
    download: 'Descárgala en',
  },
  hero: {
    lines: ['SUPERA', 'TU ÚLTIMA', 'SESIÓN.'],
    lead: 'Un programa para tu objetivo, cada serie anotada y lo que comes frente a tu meta. Todo en una app, para que tu próxima sesión le gane a esta.',
    join: 'Únete a la lista de espera',
    note: 'Gratis. Próximamente en App Store y Google Play.',
    sessionAlt:
      'Sesión de Tirón en curso: cuatro series de dominadas con 35 kg, frente a los 32,5 kg de la vez anterior.',
    today: {
      label: '4 de 4 series',
      // The figure is drawn large and the rest beside it: the page splits at the first space.
      value: '35 kg × 6, hoy',
      previous: '32,5 la vez anterior',
    },
  },
  features: {
    title: ['DE LA PRIMERA SERIE', 'AL ÚLTIMO BOCADO.'],
    cards: {
      day: {
        title: 'TU SEMANA, A LA VISTA',
        text: 'Qué toca hoy y cuánto llevas esta semana.',
        alt: 'La sesión de hoy, Tirón, con 4 ejercicios y 14 series, y la semana debajo: 1 de 4 sesiones, 48 minutos, 16 series y 7 toneladas levantadas.',
      },
      set: {
        title: 'CADA SERIE CUENTA',
        text: 'Ves lo que levantaste la vez anterior y le ganas, serie por serie.',
        alt: 'Cuatro series de dominadas registradas con 35 kg por 6, junto a los 32,5 kg de la vez anterior.',
      },
      food: {
        title: 'LO QUE COMES, CONTRA TU META',
        text: 'Calorías y macros del día frente a la meta que va con tu programa.',
        alt: 'La comida del día: faltan 1.086 kcal para el mínimo, con 91 g de proteína, 150 g de carbos y 46 g de grasa.',
      },
    },
  },
  programs: {
    title: ['UN PROGRAMA', 'PARA TU OBJETIVO.'],
    lead: 'Le cuentas qué quieres lograr y cuánto has entrenado, y la app te propone por dónde empezar. Ganar fuerza, sumar músculo, correr o arrancar de cero.',
    items: {
      strength: { goal: 'FUERZA', name: 'Fuerza básica', meta: '3 días · 8 semanas' },
      muscle: { goal: 'HIPERTROFIA', name: 'Torso y pierna', meta: '4 días · 10 semanas' },
      race: { goal: 'CORRER', name: 'Base de carrera', meta: '3 días · 8 semanas' },
      start: {
        goal: 'EMPEZAR DE\u00a0CERO',
        name: 'Empieza a moverte',
        meta: '3 días · 6 semanas',
      },
    },
  },
  privacy: {
    title: ['TUS DATOS', 'SON TUYOS.'],
    lead: 'Tu gimnasio y tu entrenador ven solo lo que tú aceptes, categoría por categoría. Y se lo quitas cuando quieras, sin perder nada tuyo.',
    alt: 'Pantalla Lo que compartes: cada gimnasio con las categorías que puede ver.',
    demo: {
      label: 'Tu gimnasio ve',
      hint: 'Prueba a cambiarlo',
      items: {
        training: {
          name: 'Tu entrenamiento con ellos',
          alt: 'En Allfit Studio: lo que levanta Ana en peso muerto, sentadilla, remo, press de banca y dominadas, y cuánto subió.',
        },
        body: {
          name: 'Tus medidas y fotos',
          alt: 'En Allfit Studio: el peso, la cintura, la cadera y la grasa corporal de Ana, y una foto que eligió mostrar.',
        },
        meals: {
          name: 'Tus comidas',
          alt: 'En Allfit Studio: las calorías, la proteína, los carbohidratos y la grasa de las tres comidas de Ana en un día.',
        },
      },
      on: 'Lo ve',
      off: 'No lo ve',
    },
    pillars: [
      {
        title: 'Nada se comparte solo',
        text: 'Aceptar a un gimnasio no le muestra nada. Tú decides si ve tu entrenamiento con ellos, tus medidas y fotos o tus comidas.',
      },
      {
        title: 'Lo cortas cuando quieras',
        text: 'Tocas «Quitar» y dejan de verlo al instante. Si terminas con un gimnasio, deja de verte desde ese día. Lo que le compartiste hasta entonces queda congelado: solo se abre con un caso auditado, por un motivo como una disputa o una obligación legal, y también se lo puedes quitar.',
      },
      {
        title: 'Te vas con todo',
        text: 'Si dejas un gimnasio, tus programas, tus series y tus récords siguen en tu cuenta, y sigues desde donde ibas.',
      },
    ],
  },
  pro: {
    title: ['¿TU GIMNASIO PAGA', 'ALLFIT STUDIO?', 'PRO VA INCLUIDO.'],
    highlight: 'ALLFIT STUDIO',
    text: 'La app es gratis. Allfit Pro te da programas ilimitados y todo tu progreso en detalle. Si tu gimnasio o tu entrenador tiene un plan pago de Allfit Studio, Pro va incluido mientras sigas con ellos.',
    alt: 'Una mujer balancea una pesa rusa, borrosa por el movimiento, contra una luz turquesa.',
  },
  studio: {
    title: '¿Tienes un gimnasio o entrenas a otros?',
    text: 'Invita a tus clientes, asígnales su programa y acompáñalos desde Allfit Studio.',
    cta: 'Conocer Allfit Studio',
  },
  questions: {
    title: ['TUS PREGUNTAS,', 'RESUELTAS.'],
    items: {
      alone: {
        question: '¿Necesito un gimnasio o un entrenador?',
        answer:
          'No. Entrenas por tu cuenta, con un programa de la app o con tus propias rutinas. Si un gimnasio o un entrenador te invita, entras con esta misma cuenta.',
      },
      beginner: {
        question: '¿Sirve si estoy empezando?',
        answer:
          'Sí. Le cuentas qué quieres lograr y cuánto has entrenado, y la app te propone un programa para tu nivel, desde tres días por semana.',
      },
      free: {
        question: '¿Qué tengo gratis y qué agrega Allfit Pro?',
        answer:
          'Gratis registras tus entrenos y tus comidas, sigues una selección de programas, guardas hasta tres rutinas tuyas y ves tu último mes. Con Allfit Pro tienes todos los programas, rutinas sin límite y todo tu historial.',
      },
      history: {
        question: '¿Puedo traer mis entrenos de otra app?',
        answer:
          'Sí, desde Hevy. Exportas tu historial, lo importas en Allfit Space y sigues tu progreso sin empezar de cero.',
      },
      phones: {
        question: '¿En qué teléfonos funciona?',
        answer: 'En iPhone y en Android. Únete a la lista de espera y te avisamos cuando abra.',
      },
    },
  },
  closing: {
    title: ['CADA SEMANA,', 'UN POCO MÁS.'],
  },
  // The waitlist follows the owner's launch strategy (November 2026). The landing's
  // section is only the title, the lead and the form; the offer lives on `/waitlist`.
  waitlist: {
    title: ['SÉ DE LOS', 'PRIMEROS 100.'],
    lead: 'Únete a la lista de espera y te avisamos cuando abra Allfit Space. Las primeras 100 personas que confirmen su correo serán sus Founding Members.',
  },
  form: {
    nameLabel: 'Tu nombre',
    emailLabel: 'Tu correo',
    // Ley 1581 de 2012: joining needs the person's authorization. The brackets mark the link.
    consent: 'Autorizo a Allfit One a tratar mis datos según su [política de privacidad].',
    submit: 'Unirme a la lista',
    pending: 'Un momento…',
    errorNameEmpty: 'Escribe tu nombre para unirte.',
    errorEmailEmpty: 'Escribe tu correo para unirte.',
    errorEmailInvalid: 'Revisa el correo: necesita la forma nombre@correo.com.',
    errorConsent: 'Para unirte necesitamos tu autorización.',
    failed: 'No pudimos apuntarte. Inténtalo de nuevo o escríbenos a {email}.',
    joinedTitle: 'Te falta un paso, {name}.',
    joinedBody:
      'Te enviamos un correo a {email}. Ábrelo y confirma: tu lugar en la lista cuenta desde ese momento.',
    joinedSpam: '¿No lo ves? Búscalo en spam o en promociones.',
    reset: 'Usar otro correo',
    errorEmailDisposable:
      'Ese correo es desechable. Usa uno que revises: ahí te llega la confirmación.',
    rateLimited: 'Hubo demasiados intentos desde esta conexión. Inténtalo de nuevo en una hora.',
    listedTitle: 'Ya estabas en la lista, {name}.',
    listedBody:
      'Te escribimos de nuevo a {email}: ese correo trae el enlace a tu lugar en la lista, o el de confirmar si te falta.',
  },
  founding: {
    title: 'Founding Members',
    rows: [
      {
        term: 'Tu número',
        value:
          'Del #001 al #100, en el orden en que confirmas tu correo. Queda en tu perfil de Allfit Space.',
      },
      {
        term: 'Acceso anticipado',
        value: 'Entras a Allfit Space antes del lanzamiento, en una beta cerrada.',
      },
      {
        term: 'Allfit Pro',
        value:
          'Precio de fundador en el plan mensual, de por vida mientras no canceles. Es tuyo si te suscribes en los 6 meses siguientes al lanzamiento.',
      },
    ],
  },
  waitlistPage: {
    meta: {
      title: 'Lista de espera | Allfit Space',
      description:
        'Únete a la lista de espera de Allfit Space: las primeras 100 personas que confirmen su correo serán Founding Members.',
      shareImageAlt:
        'Lista de espera de Allfit Space: tres pantallas de la app con una sesión en curso, el entrenamiento de hoy y las comidas del día.',
    },
    title: ['LOS PRIMEROS 100 SON', 'FOUNDING MEMBERS.'],
    highlight: 'FOUNDING MEMBERS',
    lead: 'Únete a la lista de espera y te avisamos cuando abra Allfit Space. Si estás entre las primeras 100 personas que confirman su correo, entras como Founding Member.',
    joinTitle: 'Únete a la lista de espera',
    pro: {
      title: 'Qué es Allfit Pro',
      text: 'Allfit Space es gratis. Allfit Pro es su suscripción opcional: programas ilimitados y todo tu progreso en detalle.',
      rows: [
        {
          term: 'Si tu gimnasio paga Allfit Studio',
          value:
            'Si tu gimnasio o tu entrenador tiene un plan pago de Allfit Studio, Allfit Pro va incluido mientras sigas con ellos. El plan gratis de Studio no lo incluye.',
        },
        {
          term: 'Tus datos',
          value:
            'Controlarlos nunca se paga. Decidir qué compartes y con quién es gratis en cualquier plan.',
        },
        {
          term: 'Si vuelves al plan gratuito',
          value:
            'No se borra nada. En el plan gratis ves tu último mes; con Allfit Pro vuelves a verlo todo.',
        },
      ],
    },
    terms: {
      title: 'Condiciones',
      items: [
        'Founding Members son las primeras 100 personas que se unen a la lista de espera y confirman su correo. Su número, del #001 al #100, sigue el orden en que lo confirman.',
        'Tu número queda reservado desde que confirmas tu correo. Para activarlo, crea tu cuenta en Allfit Space con el mismo correo durante la beta cerrada o en los 7 días siguientes al lanzamiento. Si no la creas en ese plazo, tu número pasa a la siguiente persona de la lista.',
        'El precio de fundador aplica al plan mensual de Allfit Pro si te suscribes en los 6 meses siguientes al lanzamiento, y se mantiene mientras no canceles, aunque el precio suba. Si cancelas, lo pierdes; un pago fallido mientras la tienda lo reintenta no cuenta como cancelación.',
        'El estatus es personal y no se transfiere. Solo se pierde si borras tu cuenta o por fraude comprobado.',
        'No cuentan los correos desechables.',
        'Nada se sortea: los lugares se asignan por orden.',
      ],
    },
  },
  // What a client invitation email opens (TECH-360). Private: never indexed.
  invitationLink: {
    meta: {
      title: 'Tu invitación | Allfit Space',
      description: 'Abre en Allfit Space la invitación de tu gimnasio.',
    },
    opening: 'Abriendo tu invitación…',
    phoneTitle: 'Tu invitación te espera en la app',
    phoneBody:
      'Un gimnasio te invitó a entrenar con ellos. Ábrela en Allfit Space para ver qué te proponen y decidir cada cosa.',
    open: 'Abrir en Allfit Space',
    noAppTitle: '¿Aún no tienes la app?',
    noAppBody: 'Instálala y vuelve a abrir este enlace desde el correo.',
    computerTitle: 'Ábrela desde tu teléfono',
    computerBody:
      'Las invitaciones se deciden en la app Allfit Space. Abre este mismo correo en tu teléfono y toca el enlace desde ahí.',
    computerNoAppBody: 'Instálala en tu teléfono y vuelve a abrir el enlace desde el correo.',
    expiry: 'La invitación vence a los 7 días. Nada se comparte hasta que decidas en la app.',
    computerExpiry: 'La invitación vence a los 7 días.',
    invalidTitle: 'Este enlace está incompleto',
    invalidBody:
      'Ábrelo directamente desde el correo de tu invitación. Si sigue sin funcionar, pídele a tu gimnasio que te la reenvíe.',
    home: 'Ir a Allfit Space',
  },
  // The pages the waitlist emails link to. Private: none of them is indexed.
  linkPages: {
    checking: 'Revisando tu enlace…',
    failedTitle: 'No pudimos revisar tu enlace.',
    failedBody: 'Inténtalo de nuevo en un momento. Si sigue igual, escríbenos a {email}.',
    rateLimited: 'Hubo demasiados intentos desde esta conexión. Inténtalo de nuevo en una hora.',
    retry: 'Intentar de nuevo',
    home: 'Ir a Allfit Space',
    confirm: {
      meta: {
        title: 'Confirma tu correo | Allfit Space',
        description:
          'Confirma tu correo para que tu lugar en la lista de espera de Allfit Space cuente.',
      },
      pending: 'Confirmando tu correo…',
      confirmedTitle: 'Correo confirmado.',
      confirmedBody:
        'Tu lugar en la lista cuenta desde ahora. Te escribimos a este correo cuando abra Allfit Space.',
      foundingTitle: 'Eres Founding Member {number}.',
      foundingBody:
        'Confirmaste tu correo y tu número queda reservado. Para activarlo, crea tu cuenta en Allfit Space con este mismo correo durante la beta cerrada o en los 7 días siguientes al lanzamiento. Te escribimos a este correo cuando puedas crearla.',
      foundingAlreadyBody:
        'Tu correo ya estaba confirmado y tu número sigue reservado. Para activarlo, crea tu cuenta en Allfit Space con este mismo correo durante la beta cerrada o en los 7 días siguientes al lanzamiento.',
      alreadyTitle: 'Tu correo ya estaba confirmado.',
      alreadyBody: 'Tu lugar en la lista sigue contando. Te escribimos cuando abra Allfit Space.',
    },
    place: {
      meta: {
        title: 'Tu lugar en la lista | Allfit Space',
        description: 'Tu lugar en la lista de espera de Allfit Space.',
      },
      title: 'Tu lugar en la lista',
      body: 'Tu lugar en la lista sigue contando. Te escribimos cuando abra Allfit Space.',
      foundingLabel: 'Founding Member',
      unconfirmedTitle: 'Te falta confirmar tu correo.',
      unconfirmedBody:
        'Busca el correo de Allfit Space en tu bandeja y abre el enlace: tu lugar en la lista cuenta desde ese momento.',
      leave: 'Salir de la lista',
    },
    leave: {
      meta: {
        title: 'Salir de la lista | Allfit Space',
        description: 'Sal de la lista de espera de Allfit Space y borra tus datos.',
      },
      title: '¿Seguro que quieres salir de la lista?',
      body: 'Borramos tu nombre y tu correo. Pierdes tu lugar. No se puede deshacer.',
      submit: 'Sí, salir de la lista',
      pending: 'Saliendo…',
      stay: 'Quedarme en la lista',
      leftTitle: 'Saliste de la lista.',
      leftBody:
        'Borramos tus datos y todos tus enlaces dejaron de funcionar. Si cambias de opinión, puedes unirte de nuevo.',
      join: 'Unirme de nuevo',
    },
    invalid: {
      title: 'Este enlace ya no sirve.',
      body: 'Puede estar incompleto, haber vencido o ser de alguien que salió de la lista. Escribe tu correo y, si está en la lista, te enviamos uno nuevo.',
      emailEmpty: 'Escribe tu correo para recibir el enlace.',
      submit: 'Enviarme un enlace nuevo',
      sentTitle: 'Revisa tu correo.',
      sentBody:
        'Si {email} está en la lista, te llega un correo con un enlace nuevo en unos minutos.',
    },
  },
  // The account web where a person pays a gym's plan (ADR-056). Private: never indexed.
  account: accountEs,
  nvidia: {
    member: 'Allfit One es miembro de NVIDIA Inception.',
    trademark:
      '© 2026 NVIDIA, the NVIDIA logo, and NVIDIA Inception are trademarks and/or registered trademarks of NVIDIA Corporation in the U.S. and other countries.',
    alt: 'NVIDIA Inception Program',
  },
  footer: {
    terms: 'Términos',
    privacy: 'Privacidad',
    analytics: 'Analítica',
    studio: 'Allfit Studio',
    rights: '© 2026 Allfit One',
    newWindow: 'Se abre en una pestaña nueva.',
  },
}

export type Dictionary = typeof es
