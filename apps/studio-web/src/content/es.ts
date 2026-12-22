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
      'Allfit Studio, software para entrenadores y gimnasios: el panel de inicio de un estudio, con sus clientes activos, la adherencia de la semana y lo que tiene pendiente.',
  },
  nav: {
    label: 'Principal',
    how: 'Cómo funciona',
    audiences: 'Para quién',
    privacy: 'Privacidad',
    faq: 'Preguntas',
    language: 'Idioma',
    enter: 'Entrar',
    skip: 'Saltar al contenido',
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
    title: ['Tus clientes,', 'tu equipo,', 'un solo panel.'],
    lead: 'Allfit Studio es el espacio de trabajo de entrenadores, estudios y gimnasios. Invitas a tus clientes, les asignas su programa y sigues lo que registran en Allfit Space, su app: solo lo que cada persona decide compartirte.',
    cta: 'Empezar con Studio',
    account: '¿Ya tienes cuenta?',
    signIn: 'Entra',
    workspaceAlt:
      'Inicio de Allfit Studio: 55 clientes activos, 86 % de adherencia en la última semana y los pendientes del día, como clientes sin profesional asignado e invitaciones sin respuesta.',
  },
  how: {
    title: ['De la invitación', 'al seguimiento.'],
    steps: {
      invite: {
        title: 'Invitas a tus clientes',
        text: 'Les escribes desde Studio y eliges qué te gustaría poder ver. Cada persona acepta en su app, Allfit Space, y decide qué te comparte, categoría por categoría.',
        alt: 'El formulario para invitar a un cliente en Studio: su correo y las categorías que quieres poder ver, como el entrenamiento contigo, el progreso corporal y el contexto de salud.',
      },
      assign: {
        title: 'Les asignas su programa',
        text: 'Armas plantillas y programas en tu Biblioteca y se los asignas a cada cliente. Cada versión queda guardada, así que ajustar no borra lo anterior.',
        alt: 'Un programa asignado a una clienta en Studio: su versión, las sesiones hechas, la agenda y los ajustes, con cada sesión del calendario y su estado.',
      },
      follow: {
        title: 'Sigues su progreso',
        text: 'En la ficha de cada cliente ves las sesiones que registra, cómo cambia semana a semana y lo que está levantando.',
        alt: 'El progreso de una clienta en Studio, semana a semana: sesiones, tiempo, series de trabajo, volumen y los músculos donde cayeron.',
      },
    },
  },
  audiences: {
    title: ['Trabajes solo', 'o con un equipo.'],
    lead: 'Al crear tu espacio eliges cómo trabajas, y puedes ampliarlo después.',
    solo: {
      title: 'Si trabajas por tu cuenta',
      items: [
        'Tu Biblioteca de plantillas y programas, con sus versiones.',
        'La ficha de cada cliente, con lo que te comparte.',
        'Inicio, con lo que tienes pendiente cada día.',
      ],
    },
    team: {
      title: 'Si tienes un estudio o un gimnasio',
      items: [
        'Tu equipo con roles: propietario, administración, coaches y staff.',
        'Cada coach ve a los clientes que tiene asignados.',
        'Un dashboard con la adherencia, las altas y bajas y los clientes de cada profesional.',
      ],
    },
    dashboardAlt:
      'El dashboard de Studio: la adherencia de los clientes en las últimas ocho semanas, las altas y bajas de cada mes y los clientes que tiene cada profesional.',
  },
  privacy: {
    title: ['Solo ves lo que', 'te comparten.'],
    lead: 'Cada persona decide qué categorías ve tu organización y puede retirarlas cuando quiera. Studio lo respeta en cada pantalla.',
    alt: 'La ficha de una clienta en Studio: lo que te autorizó, categoría por categoría, con lo que puedes hacer y desde cuándo.',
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
  faq: {
    title: ['Preguntas', 'frecuentes.'],
    items: {
      clients: {
        question: '¿Qué necesitan mis clientes?',
        answer:
          'La app Allfit Space y una cuenta. Les llega tu invitación por correo y la aceptan desde la app.',
      },
      visibility: {
        question: '¿Qué veo de cada cliente?',
        answer:
          'Solo lo que cada persona te autoriza, categoría por categoría: su entrenamiento contigo, sus medidas, su contexto de salud o lo que come. Lo que no te comparte no aparece.',
      },
      team: {
        question: '¿Sirve para un gimnasio con varios coaches?',
        answer:
          'Sí. Invitas a tu equipo, le das un rol a cada persona y asignas a cada cliente su profesional. Cada coach ve a los clientes que tiene a cargo.',
      },
      solo: {
        question: '¿Y si trabajo solo?',
        answer:
          'También. Al crear tu espacio eliges «Trabajo por mi cuenta» y quedas como responsable. Puedes ampliarlo después.',
      },
      language: {
        question: '¿En qué idioma está Studio?',
        answer: 'En español.',
      },
      contact: {
        question: '¿Cómo hablo con ustedes?',
        answer: 'Escríbenos a',
      },
    },
  },
  closing: {
    title: ['Tu próximo cliente', 'empieza con una invitación.'],
    cta: 'Empezar con Studio',
    note: '¿Tienes preguntas? Escríbenos a',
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
    contact: 'Contacto',
    rights: '© 2026 Allfit One',
  },
}

export type Dictionary = typeof es
