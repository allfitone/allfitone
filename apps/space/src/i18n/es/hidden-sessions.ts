/** «Sesiones ocultas» (HU-SP-034): what she hides, and from whom. */
export const hiddenSessions = {
  title: 'Sesiones ocultas',
  intro:
    'Un entreno que ocultas a un gimnasio sale de su historial. Muéstraselo otra vez cuando quieras.',
  none: 'No ocultas ningún entreno. Para ocultar uno, ábrelo en tu historial y toca «Quién ve este entreno».',
  hiddenFrom: (gym: string) => `Oculto a ${gym}`,
  show: 'Mostrar',
  showLabel: (session: string, gym: string) => `Mostrar ${session} a ${gym}`,
  loadFailed: 'No pudimos cargar tus sesiones ocultas. Revisa tu conexión.',
  showFailed: 'No pudimos mostrarlo. Inténtalo otra vez.',
}
