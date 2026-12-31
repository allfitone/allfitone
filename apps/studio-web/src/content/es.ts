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
    uses: 'Para qué sirve',
    how: 'Cómo funciona',
    audience: 'Para quién',
    privacy: 'Privacidad',
    questions: 'Preguntas',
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
    screen:
      'El dashboard de Allfit Gym en Allfit Studio: 55 clientes activos, 86 % de adherencia en la última semana y las altas y bajas de cada mes.',
    lead: 'El software para entrenadores, estudios y gimnasios. Armas los programas, ves lo que registra cada cliente y ajustas a tiempo.',
    cta: 'Empezar con Studio',
  },
  uses: {
    title: 'Para qué sirve Studio.',
    items: {
      progress: {
        title: 'Sabes si cada cliente avanza.',
        text: 'Sus cargas y sus sesiones, semana a semana.',
        shot: 'El avance de una clienta en Allfit Studio: su mejor peso en cada ejercicio y cuánto subió, como 120 kg en sentadilla trasera, 7,5 kg más.',
      },
      library: {
        title: 'Armas una vez, asignas muchas.',
        text: 'Tus rutinas y programas quedan en tu biblioteca.',
        shot: 'La biblioteca de Allfit Gym con cuatro programas publicados, como «Hipertrofia en 8 semanas», con 32 sesiones.',
      },
      team: {
        title: 'Tu equipo sabe a quién atiende.',
        text: 'Quién lleva a cada cliente y quién lo cubre.',
        shot: 'Los clientes que tiene a cargo cada profesional de Allfit Gym: Laura Gómez 14, Andrés Ruiz 11 y cuatro más.',
      },
      business: {
        title: 'Ves cómo va el negocio.',
        text: 'Clientes activos, altas, bajas y los planes que vendes.',
        shot: 'Los planes que vende Allfit Gym, cada uno con su precio al mes, como «Mensual ilimitado» a $ 120.000.',
      },
    },
  },
  audience: {
    title: 'Para quién es Studio.',
    items: {
      solo: {
        title: 'Entrenador independiente',
        text: 'Tus clientes, sus programas y su avance en un solo lugar, sin hojas de cálculo ni chats sueltos.',
      },
      studio: {
        title: 'Estudio',
        text: 'Todo tu equipo trabaja con los mismos programas, y cada coach ve a los clientes que atiende.',
      },
      gym: {
        title: 'Gimnasio',
        text: 'Tus coaches, sus clientes y los planes que vendes, con un dashboard que dice cómo va todo.',
      },
    },
  },
  how: {
    title: ['Del plan', 'a lo que pasó.'],
    shots: {
      invite:
        'Invitación a una clienta: su correo y lo que el gimnasio pide poder ver, su entrenamiento y su progreso corporal.',
      versions:
        'Programa de cuatro semanas: tren inferior, tren superior, cuerpo completo y movilidad, cada sesión con su versión.',
      agenda:
        'Agenda de una clienta: cuatro sesiones hechas y una programada, cada una con su fecha.',
      adjust: 'Ajuste de la sentadilla trasera para una clienta: la rutina pide 40 kg y pasa a 45.',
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
    shots: {
      training: 'Permiso concedido por una clienta: su entrenamiento con el gimnasio.',
      body: 'Permiso que ella retiró: su progreso corporal, con la fecha en que dejó de compartirlo.',
      team: 'Quién atiende a una clienta: Laura Gómez, y Andrés Ruiz mientras la cubre. Estar a cargo no es tener permiso.',
      history:
        'Historial congelado de Mateo Rojas: la fecha de corte, el propósito, la justificación y el plazo del caso.',
    },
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
  },
  questions: {
    title: 'Tus preguntas, resueltas.',
    items: {
      clients: {
        question: '¿Qué necesitan mis clientes?',
        answer:
          'La app Allfit Space, que es gratis. Ahí siguen el programa que les asignas, registran cada serie y deciden qué te comparten.',
      },
      team: {
        question: '¿Puedo trabajar con mi equipo?',
        answer:
          'Sí. Invitas a cada persona y le das su rol. Cada coach ve a los clientes que tiene asignados, y solo lo que ellos comparten.',
      },
      install: {
        question: '¿Tengo que instalar algo?',
        answer: 'No. Studio se abre en el navegador, en el computador o en el teléfono.',
      },
      start: {
        question: '¿Cómo empiezo?',
        answer:
          'Creas tu cuenta, invitas a tus clientes y les asignas su programa. Si ya entrenas con Space, entras con esa misma cuenta.',
      },
    },
  },
  closing: {
    title: ['Tu próximo cliente', 'empieza con una invitación.'],
    cta: 'Empezar con Studio',
    note: 'Tu cuenta de Allfit One sirve para Studio y para Space.',
    shot: 'Correo que recibe tu cliente: «Allfit Gym quiere entrenarte», con el botón «Revisar invitación».',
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
    ended: {
      inactivity: 'Tu sesión terminó por inactividad.',
      elsewhere: 'Cerraste la sesión en otra pestaña.',
      unfinished: 'No pudimos cerrar tu sesión anterior.',
      retry: 'Reintentar',
    },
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
