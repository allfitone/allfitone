/** Getting in: the welcome, signing in, creating the account, its code, and the reset link. */
export const access = {
  unreachable: 'No pudimos conectar. Revisa tu conexión e inténtalo otra vez.',
  email: 'Correo',
  emailPlaceholder: 'tu@correo.com',
  password: 'Contraseña',
  haveAccount: '¿Ya tienes cuenta?',
  signIn: 'Iniciar sesión',
  signInLabel: '¿Ya tienes cuenta? Iniciar sesión',
  welcome: {
    headline: 'Entrena con plan,\nno con suerte',
    subhead:
      'Entrena por tu cuenta o con tu entrenador, registra lo que comes y lleva todo tu progreso en el mismo sitio.',
    create: 'Crear mi cuenta',
  },
  signInScreen: {
    title: 'Vuelve a\nentrenar',
    failure: 'Correo o contraseña incorrectos',
    passwordPlaceholder: 'Tu contraseña',
    submit: 'Entrar',
    forgot: '¿Olvidaste tu contraseña?',
    reset: 'Restablecer',
    resetLabel: '¿Olvidaste tu contraseña? Restablecer',
    noAccount: '¿No tienes cuenta?',
    create: 'Crear una',
    createLabel: '¿No tienes cuenta? Crear una',
  },
  createAccount: {
    title: 'Crea tu\ncuenta',
    lede: 'No necesitas gimnasio, entrenador ni invitación para empezar.',
    show: 'Mostrar',
    hide: 'Ocultar',
    toggleLabel: (shown: boolean) => `${shown ? 'Ocultar' : 'Mostrar'} contraseña`,
    submit: 'Crear cuenta',
    generic: 'Algo salió mal. Inténtalo otra vez.',
    weakPassword:
      'Esa contraseña es demasiado fácil de adivinar. Cámbiale algunas letras o alárgala.',
    checkFields: 'Revisa el correo y la contraseña.',
    /** «Al continuar aceptas los {términos} y la {política}.», in three pieces around two links. */
    legal: {
      before: 'Al continuar aceptas los',
      terms: 'términos y condiciones',
      between: 'y la',
      privacy: 'política de privacidad',
      after: '.',
    },
  },
  verify: {
    title: 'Revisa tu\ncorreo',
    sent: (email: string) =>
      `Te enviamos un código de seis dígitos${email ? ` a ${email}` : ' a tu correo'}.`,
    code: 'Código',
    noIdTitle: 'Todavía no tienes Fitness ID',
    noIdBody: 'Se activa cuando completes el registro. Crear la cuenta es solo el primer paso.',
    submit: 'Verificar',
    resent: 'Te enviamos un código nuevo.',
    resendFailed: 'No pudimos reenviar el código. Inténtalo otra vez.',
    /** Also what somebody reads whose code was right and whose password is an older one. */
    refused:
      'No pudimos entrar con ese código. Revísalo o pide otro. Si ya habías creado la cuenta, inicia sesión o cambia tu contraseña.',
    notArrived: '¿No te llegó?',
    resend: 'Reenviar',
    resendLabel: '¿No te llegó? Reenviar el código',
    /** Said to everyone: whether this address has an account is never revealed. */
    hasAccount:
      '¿Ya usas Allfit One, por ejemplo en Studio? Entonces no te llega ningún código: entra con esa cuenta.',
  },
  analytics: {
    title: 'Analítica opcional',
    body: 'Mide rendimiento y uso con un seudónimo. Nunca capturamos contenido, nombres, correos ni datos de salud.',
    notice: 'Leer el aviso completo',
    allow: 'Permitir analítica',
    deny: 'No permitir',
    privacy: 'Privacidad',
  },
  reset: {
    title: 'Recupera tu\ncontraseña',
    sentTitle: 'Te enviamos\nun enlace',
    intro: 'Te enviaremos un enlace a este correo para que crees una nueva.',
    /** «Revisa {correo} y ábrelo…», in two pieces around the address. */
    check: 'Revisa',
    openIt: 'y ábrelo para crear una contraseña nueva. Vence en poco tiempo.',
    onChangeTitle: 'Al cambiarla',
    onChangeBody: 'Se cierran todas tus sesiones. Vuelve a entrar con la contraseña nueva.',
    understood: 'Entendido',
    send: 'Enviar enlace',
    invalid: 'Escribe un correo válido.',
  },
}
