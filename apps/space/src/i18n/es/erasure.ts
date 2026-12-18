/** «Eliminar mi cuenta» (HU-SP-035, `OP-PRV-008`): what goes, what stays, asked twice. */
export const erasure = {
  title: 'Eliminar mi cuenta',
  lead: 'Tu cuenta se cierra en todos tus dispositivos y tus gimnasios dejan de ver tus datos. No se puede deshacer.',
  deleted: {
    label: 'Lo que se borra',
    training: 'Tus entrenos, rutinas y programas',
    body: 'Tus medidas y fotos del cuerpo',
    health: 'Tu salud',
    nutrition: 'Tus comidas y sus fotos',
    identity: 'Tu nombre, correo, teléfono y usuario',
  },
  kept: {
    label: 'Lo que guardamos 10 años, sin tu nombre',
    payments: 'Tus pagos',
    consents: 'Lo que autorizaste y quién vio tus datos',
    note: 'Nadie los usa: solo sirven de prueba si la ley la pide.',
  },
  store: {
    title: 'Tu suscripción sigue cobrando',
    charging: (store: string) => `Eliminar tu cuenta no cancela Pro en ${store}. Cancélalo allí.`,
    open: (store: string) => `Abrir ${store}`,
    unknown:
      'Si pagas Pro en Apple o Google Play, cancélalo allí: eliminar tu cuenta no detiene el cobro.',
  },
  erase: 'Eliminar mi cuenta',
  confirm: {
    title: '¿Eliminar tu cuenta?',
    body: 'Se borra ahora mismo y no podrás recuperar nada de lo que se borra.',
    yes: 'Sí, eliminar',
    no: 'Cancelar',
  },
  refused: {
    'owns-organization':
      'Tienes un gimnasio a tu nombre en Allfit Studio. Transfiérelo o ciérralo allí antes de eliminar tu cuenta.',
    'platform-role':
      'Tu cuenta tiene un rol en el equipo de Allfit. Pide que te lo retiren antes de eliminarla.',
  },
  failed: 'No pudimos eliminar tu cuenta. Revisa tu conexión e inténtalo otra vez.',
  done: {
    title: 'Eliminamos tu cuenta',
    kept: (day: string) =>
      `Guardamos tus pagos y lo que autorizaste, sin tu nombre, hasta el ${day}.`,
    closed: 'Tu cuenta se cerró en todos tus dispositivos.',
    held: 'Una parte queda retenida por un proceso legal; la borraremos cuando termine.',
    unconfirmed:
      'No pudimos confirmar que tu cuenta se eliminó. Si todavía puedes entrar, inténtalo otra vez desde Perfil.',
  },
}
