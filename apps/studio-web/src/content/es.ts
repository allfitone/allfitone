/**
 * The landing's words in Spanish.
 *
 * This is the shape every other language must match: `Dictionary` is derived
 * from it, and `dictionaries.test.ts` holds English to the same leaves. Only
 * text lives here. What does not change with the language — the illustrative
 * names, the sets and reps, the icons — stays in the component, which reaches
 * each text by a stable key rather than by position.
 *
 * The workspace is Spanish only and keeps its copy beside each screen.
 */
export const es = {
  meta: {
    title: 'Allfit Studio | Software para entrenadores y gimnasios',
    description:
      'Reúne a tus clientes, sus programas de entrenamiento y cada sesión que registran en un solo panel. Para entrenadores personales, estudios y gimnasios.',
    shareImageAlt:
      'Allfit Studio, software para entrenadores y gimnasios: la ficha de una persona compara lo planeado con lo que registró, entre las sesiones de la semana y lo que un cliente comparte.',
  },
  nav: {
    label: 'Principal',
    how: 'Cómo funciona',
    privacy: 'Privacidad',
    modules: 'Módulos',
    language: 'Idioma',
    enter: 'Entrar',
    skip: 'Saltar al contenido',
    openMenu: 'Abrir el menú',
    closeMenu: 'Cerrar el menú',
    menu: 'Secciones de la página',
  },
  links: {
    newTab: '(se abre en una pestaña nueva)',
  },
  partialLogout: {
    title: 'La sesión se cerró en este equipo',
    description:
      'No pudimos confirmar todo el cierre remoto. Si vuelves a entrar, completa de nuevo el acceso con el proveedor de identidad.',
  },
  expiredAccess: {
    title: 'El acceso tardó demasiado',
    description:
      'Por seguridad, cada intento de entrar vence a los 10 minutos. Si ya creaste tu cuenta, sigue creada: entra de nuevo para continuar.',
    action: 'Entrar de nuevo',
  },
  expiredGateway: {
    title: 'La conexión con Mercado Pago tardó demasiado',
    description:
      'Por seguridad, cada intento de conectar la cuenta de cobro vence a los 10 minutos. No se guardó nada: entra a Cobros y vuelve a conectarla.',
  },
  hero: {
    title: ['Tus clientes', 'entrenan.', 'Tú ves cada', 'sesión.'],
    shots: {
      weeks:
        'Pantalla Progreso de Ana Álvarez en Allfit Studio: sesiones, tiempo, series y volumen de cada semana.',
      sets: 'Resultado de una sesión de Ana Álvarez: cada serie con sus repeticiones, su carga y su esfuerzo.',
      lifts:
        'Lo que está levantando Ana Álvarez: su mejor carga en cada movimiento y cuánto subió.',
    },
    lead: 'Allfit Studio reúne a tus clientes, sus programas y lo que registran en cada sesión. Comparas el plan con lo que pasó y ajustas sin perder el hilo.',
    cta: 'Empezar con Studio',
    account: '¿Ya tienes cuenta?',
    signIn: 'Entra',
  },
  people: {
    title: 'Personas',
    laura: 'Sesión registrada',
    camilo: 'Aceptó tu invitación',
    valentina: 'Programa asignado',
  },
  sheet: {
    program: 'Fuerza · Programa v3 · Semana 4',
    shared: 'Comparte contigo su entrenamiento y su progreso',
    columns: { exercise: 'Ejercicio', planned: 'Plan', logged: 'Registró' },
    exercises: {
      squat: 'Sentadilla trasera',
      bench: 'Press de banca',
      row: 'Remo con barra',
      deadlift: 'Peso muerto rumano',
    },
    changes: { bench: 'Una serie menos', row: 'Dos repeticiones más' },
    footer: 'Registrada hoy, 07:42',
  },
  sharing: {
    yours: 'Lo que te comparte',
    shared: 'Compartido',
    notShared: 'No compartido',
    categories: {
      training: 'Entrenamiento',
      progress: 'Progreso',
      nutrition: 'Nutrición',
      health: 'Contexto de salud',
    },
  },
  how: {
    title: ['Del plan', 'a lo que pasó.'],
    shots: {
      invite:
        'Pantalla Clientes de Allfit Gym, con el botón «Invitar cliente» y seis personas activas.',
      versions:
        'Programa «Fuerza general · bloque de otoño» asignado a una clienta: versión 3, con seis de ocho sesiones hechas.',
      week: 'Prescripción de una clienta: lo que pide la rutina y lo que su entrenador ajustó para ella.',
    },
    steps: {
      invite: {
        title: 'Invita a tus clientes',
        text: 'La relación empieza cuando la persona acepta tu invitación en Allfit Space. Ella elige qué te comparte.',
      },
      versions: {
        title: 'Asigna su programa',
        text: 'Arma plantillas, asígnalas y ajústalas sin perder lo anterior: cada versión queda guardada.',
      },
      week: {
        title: 'Compara y ajusta',
        text: 'Cada sesión registrada aparece junto a lo que planeaste. Ves la semana completa y dónde ajustar.',
      },
    },
    versions: {
      template: 'Torso y pierna',
      current: 'Actual',
      notes: {
        v3: 'Asignada el 14 de octubre',
        v2: 'Más volumen en tirón',
        v1: 'Punto de partida',
      },
    },
    week: {
      title: 'Esta semana',
      count: '3 de 4 sesiones',
      days: { mon: 'Lun', tue: 'Mar', wed: 'Mié', thu: 'Jue', fri: 'Vie', sat: 'Sáb' },
      note: 'Sábado sin registrar · revisa la carga de la próxima semana',
    },
  },
  privacy: {
    title: ['Solo ves lo que', 'te comparten.'],
    shot: 'Ficha de Ana Álvarez: te autorizó su entrenamiento y su contexto de salud, y retiró su progreso corporal.',
    lead: 'Cada persona decide qué categorías ve tu organización y puede retirarlas cuando quiera. Studio lo respeta en cada pantalla.',
    pillars: {
      consent: {
        title: 'Cada persona decide',
        text: 'Aceptar tu invitación no comparte nada por sí solo. La persona elige qué ves, categoría por categoría.',
      },
      purpose: {
        title: 'Tu equipo ve solo lo necesario',
        text: 'Cada miembro de tu equipo ve a las personas que tiene asignadas, y solo lo que ellas comparten. Ser dueño o administrador no da acceso por sí solo.',
      },
      history: {
        title: 'Su historial es suyo',
        text: 'Si la relación termina, tu organización deja de verla y no recibe nada nuevo. Lo que compartió hasta ese día queda congelado: solo se abre con un caso auditado, por un motivo como una disputa o una obligación legal, y ella puede retirarlo cuando quiera.',
      },
    },
  },
  modules: {
    title: ['Lo que gestionas', 'desde Studio.'],
    shot: 'Pantalla Inicio de Allfit Studio en Allfit Gym: clientes activos, adherencia de la semana y pendientes.',
    lead: 'Lo que hoy llevas en hojas de cálculo y chats, en un solo lugar.',
    items: {
      people: {
        name: 'Personas',
        description: 'Invitaciones, relaciones y seguimiento de clientes',
      },
      training: {
        name: 'Entrenamiento',
        description: 'Plantillas, programas, asignaciones e historial de versiones',
      },
      progress: {
        name: 'Progreso',
        description: 'Sesiones registradas, adherencia y resultados compartidos',
      },
      team: { name: 'Equipo', description: 'Miembros, roles y permisos' },
      plans: {
        name: 'Planes',
        description:
          'Planes que vendes y suscripciones activas. Cada pago pasa por tu propia pasarela.',
      },
    },
    space: {
      title: 'Tus clientes entrenan en Allfit Space',
      text: 'Ahí siguen el programa que les asignas, registran cada serie y deciden qué te comparten.',
      cta: 'Conocer Allfit Space',
    },
  },
  closing: {
    title: ['Tu próximo cliente', 'empieza con una invitación.'],
    cta: 'Empezar con Studio',
    note: 'Tu cuenta de Allfit One sirve para Studio y para Space.',
    shot: 'Formulario «Invita a una persona»: su correo y lo que quieres poder ver.',
    price: {
      label: 'Precio',
      text: 'Escríbenos y te decimos el precio para tu caso.',
      cta: 'Hablar con ventas',
    },
  },
  signIn: {
    metaTitle: 'Allfit Studio | Entrar',
    home: 'Allfit Studio, inicio',
    title: 'Entra a Studio',
    email: 'Correo',
    emailPlaceholder: 'nombre@tuestudio.co',
    invalidEmail: 'Escribe un correo completo, por ejemplo nombre@tuestudio.co.',
    password: 'Contraseña',
    missingPassword: 'Escribe tu contraseña.',
    showPassword: 'Mostrar contraseña',
    hidePassword: 'Ocultar contraseña',
    forgot: '¿La olvidaste?',
    submit: 'Entrar',
    working: 'Un momento…',
    wrongCredentials: 'El correo o la contraseña no coinciden.',
    rateLimited: 'Hiciste muchos intentos. Espera unos minutos y vuelve a intentarlo.',
    unavailable: 'No pudimos conectar con Studio. Inténtalo de nuevo en un momento.',
    or: 'o',
    google: 'Continuar con Google',
    noAccount: '¿No tienes cuenta?',
    createAccount: 'Créala',
    legalLead: 'Al continuar aceptas los documentos de Allfit One:',
    terms: 'Términos',
    privacy: 'Política de privacidad',
    panel: {
      pill: 'Para entrenadores y gimnasios',
      title: 'Empieza tu día en Studio',
      lead: 'Tres pasos para tener a tus clientes entrenando contigo.',
      steps: ['Crea tu cuenta o entra', 'Invita a tus clientes', 'Asigna su programa'],
    },
  },
  signUp: {
    metaTitle: 'Allfit Studio | Crear cuenta',
    title: 'Crea tu cuenta',
    submit: 'Crear cuenta',
    ruleLabel: 'La contraseña necesita',
    rules: ['Una minúscula', 'Una mayúscula', 'Un número', 'Ocho caracteres o más'],
    weakPassword: 'A la contraseña le falta lo que está en gris.',
    hasAccount: '¿Ya tienes cuenta?',
    signIn: 'Entra',
    panel: {
      title: 'Crea tu cuenta de Studio',
      lead: 'Es la misma cuenta de Allfit One: si ya entrenas con Space, entra con ella.',
    },
    code: {
      title: 'Escribe el código',
      sentTo: 'Te lo enviamos a',
      sentNote: 'Son 6 dígitos y vencen en unos minutos.',
      label: 'Código de 6 dígitos',
      submit: 'Verificar y entrar',
      incomplete: 'Escribe los 6 dígitos del código.',
      wrong: 'Ese código no es correcto o ya venció.',
      changeEmail: 'Cambiar correo',
      panel: {
        title: 'Revisa tu correo',
        lead: 'Confirmamos que el correo es tuyo antes de abrir tu espacio.',
      },
    },
  },
  passwordReset: {
    metaTitle: 'Allfit Studio | Recuperar contraseña',
    title: 'Recupera tu contraseña',
    lead: 'Escribe el correo con el que entras a Studio.',
    submit: 'Enviar enlace',
    back: 'Volver a entrar',
    sentTitle: 'Revisa tu correo',
    sentBody:
      'Si ese correo tiene una cuenta, te llegará un enlace para cambiar la contraseña. Al cambiarla se cierran tus otras sesiones.',
    panel: {
      title: 'Vuelve a entrar',
      lead: 'Te mandamos un enlace para poner una contraseña nueva.',
    },
  },
  footer: {
    nvidia: 'Allfit One es miembro de NVIDIA Inception.',
    terms: 'Términos',
    privacy: 'Privacidad',
    analytics: 'Analítica',
    analyticsPreferences: 'Preferencias de analítica',
    rights: '© 2026 Allfit One',
  },
}

export type Dictionary = typeof es
