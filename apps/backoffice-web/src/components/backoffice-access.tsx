'use client'

import { BrandLockup } from '@allfitone/react/brand'
import {
  AccessHeader,
  AccessMain,
  AccessPanel,
  AccessPanelAction,
  AccessPanelContent,
  AccessPanelDescription,
  AccessPanelEyebrow,
  AccessPanelHeader,
  AccessPanelNote,
  AccessPanelTitle,
  AccessShell,
} from '@allfitone/react/components/access-shell'
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@allfitone/react/components/alert'
import { Button } from '@allfitone/react/components/button'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@allfitone/react/components/card'
import {
  DeviceGate,
  DeviceGateContent,
  DeviceGateDescription,
  DeviceGateEyebrow,
  DeviceGateFallback,
  DeviceGateHeader,
  DeviceGateMain,
  DeviceGateTitle,
  DeviceGateVisual,
} from '@allfitone/react/components/device-gate'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@allfitone/react/components/field'
import { Input } from '@allfitone/react/components/input'
import { Spinner } from '@allfitone/react/components/spinner'
import { FoundationIcon } from '@allfitone/react/icons'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react'

import {
  BackofficeApiError,
  backofficeApi,
  newBackofficeCommand,
  type BackofficeAuthenticationAttempt,
  type BackofficeCommand,
  type BackofficeSession,
} from '@/lib/backoffice-api'
import {
  activeSessionActivity,
  backofficeSessionStorageKey,
  clearBackofficeSessionActivity,
  parseBackofficeSessionActivity,
  readBackofficeSessionActivity,
  sessionDeadline,
  writeBackofficeSessionActivity,
  type EndedBackofficeSession,
} from '@/lib/session-activity'
import {
  closeAttemptDelays,
  endedByInactivity,
  sessionEndNotice,
  takeSessionEnd,
  type SessionEndNotice,
} from '@/lib/session-end'

type ViewState =
  | { kind: 'checking' }
  | { kind: 'login'; unfinished: boolean; notice?: SessionEndNotice }
  | { kind: 'enrollment'; attempt: BackofficeAuthenticationAttempt }
  | { kind: 'challenge'; attempt: BackofficeAuthenticationAttempt }
  | { kind: 'reset' }
  | { kind: 'reset-sent' }
  // A confirmed session is handed to Inicio, whose gate keeps it from then on.
  | { kind: 'entering' }
  | { kind: 'unavailable' }
  // A session that ended without the API confirming it; the screen finishes it by itself.
  | { kind: 'closing' }

type RetryResolution = 'attempt-open' | 'expired' | 'unavailable' | 'authenticated'

const DATE_FORMAT = new Intl.DateTimeFormat('es-CO', {
  dateStyle: 'medium',
  timeStyle: 'short',
})

export function BackofficeAccess() {
  const [view, setView] = useState<ViewState>({ kind: 'checking' })
  const viewRef = useRef<ViewState>(view)
  const surfaceRef = useRef<HTMLDivElement>(null)
  const immediateCoverRef = useRef<HTMLDivElement>(null)
  const lifecycleGenerationRef = useRef(0)
  /** The ended session still open at the API: nobody signs in here until it is closed. */
  const pendingCloseRef = useRef<EndedBackofficeSession | undefined>(undefined)
  const noticeRef = useRef<SessionEndNotice | undefined>(undefined)
  const router = useRouter()

  const commit = useCallback((next: ViewState): void => {
    viewRef.current = next
    setView(next)
  }, [])

  const coverImmediately = useCallback((): void => {
    surfaceRef.current?.setAttribute('hidden', '')
    immediateCoverRef.current?.removeAttribute('hidden')
  }, [])

  const showSignIn = useCallback(
    (fallback?: SessionEndNotice): void => {
      if (pendingCloseRef.current) {
        commit({ kind: 'login', unfinished: true })
        return
      }
      const notice = noticeRef.current ?? fallback
      noticeRef.current = undefined
      commit({ kind: 'login', unfinished: false, ...(notice ? { notice } : {}) })
    },
    [commit],
  )

  const closePending = useCallback(async (): Promise<void> => {
    const pending = pendingCloseRef.current
    if (!pending) return
    await backofficeApi.logout('recovery')
    // Another tab may have opened a session meanwhile, and its record must stand.
    if (pendingCloseRef.current !== pending) return
    writeBackofficeSessionActivity({ ...pending, confirmedAt: Date.now() })
    pendingCloseRef.current = undefined
  }, [])

  const finishClose = useCallback(
    async (ended: EndedBackofficeSession): Promise<void> => {
      const generation = ++lifecycleGenerationRef.current
      pendingCloseRef.current = ended
      coverImmediately()
      commit({ kind: 'closing' })
      for (const delay of closeAttemptDelays(ended)) {
        await new Promise((resolve) => window.setTimeout(resolve, delay))
        if (generation !== lifecycleGenerationRef.current) return
        const closed = await closePending().then(
          () => true,
          () => false,
        )
        if (generation !== lifecycleGenerationRef.current) return
        if (closed) break
      }
      showSignIn(sessionEndNotice(ended.reason, false))
    },
    [closePending, commit, coverImmediately, showSignIn],
  )

  const acceptSession = useCallback(
    (session: BackofficeSession): void => {
      const activity = activeSessionActivity({
        inactivityExpiresAt: session.inactivity_expires_at,
        absoluteExpiresAt: session.absolute_expires_at,
      })
      if (!Number.isFinite(sessionDeadline(activity))) {
        // A session whose end cannot be told is not entered: it is closed.
        const ended: EndedBackofficeSession = {
          version: 1,
          status: 'ended',
          endedAt: Date.now(),
          reason: 'unknown',
        }
        writeBackofficeSessionActivity(ended)
        void finishClose(ended)
        return
      }
      noticeRef.current = undefined
      writeBackofficeSessionActivity(activity)
      commit({ kind: 'entering' })
      // Replaced, not pushed: Back from Inicio would only land here and be sent on again.
      router.replace('/panel')
    },
    [commit, finishClose, router],
  )

  const commitAttempt = useCallback(
    (attempt: BackofficeAuthenticationAttempt): void => {
      clearBackofficeSessionActivity()
      if (attempt.next === 'totp-enrollment') {
        if (!attempt.enrollment) {
          showSignIn('expired')
          return
        }
        commit({ kind: 'enrollment', attempt })
        return
      }
      commit({ kind: 'challenge', attempt })
    },
    [commit, showSignIn],
  )

  const bootstrap = useCallback(
    async (useImmediateCover = false): Promise<void> => {
      const generation = ++lifecycleGenerationRef.current
      pendingCloseRef.current = undefined
      if (useImmediateCover) coverImmediately()
      commit({ kind: 'checking' })
      const [sessionResult, attemptResult] = await Promise.allSettled([
        backofficeApi.session(),
        backofficeApi.attempt(),
      ])
      if (generation !== lifecycleGenerationRef.current) return

      const stored = readBackofficeSessionActivity()
      const closed = sessionResult.status === 'rejected' && isStatus(sessionResult.reason, 401)
      if (stored?.status === 'ended') {
        if (!closed) {
          void finishClose(stored)
          return
        }
        clearBackofficeSessionActivity()
        showSignIn(sessionEndNotice(stored.reason, false))
        return
      }
      if (sessionResult.status === 'fulfilled') {
        acceptSession(sessionResult.value)
        return
      }
      if (!closed) {
        commit({ kind: 'unavailable' })
        return
      }
      if (attemptResult.status === 'fulfilled') {
        commitAttempt(attemptResult.value)
        return
      }
      if (stored) {
        clearBackofficeSessionActivity()
        showSignIn(endedByInactivity(stored) ? 'inactivity' : 'expired')
        return
      }
      if (isStatus(attemptResult.reason, 401)) showSignIn()
      else commit({ kind: 'unavailable' })
    },
    [acceptSession, commit, commitAttempt, coverImmediately, finishClose, showSignIn],
  )

  useLayoutEffect(() => {
    immediateCoverRef.current?.setAttribute('hidden', '')
    surfaceRef.current?.removeAttribute('hidden')
  }, [view])

  useEffect(() => {
    noticeRef.current ??= takeSessionEnd()
    void bootstrap()
    return () => {
      lifecycleGenerationRef.current += 1
    }
  }, [bootstrap])

  useEffect(() => {
    function synchronize(event: StorageEvent): void {
      if (event.key !== backofficeSessionStorageKey) return
      const stored = parseBackofficeSessionActivity(event.newValue)
      if (stored?.status === 'ended') {
        if (stored.confirmedAt === undefined) {
          void finishClose(stored)
          return
        }
        // Already signed out here: the news is for the tabs still waiting on that close.
        if (viewRef.current.kind === 'login' && !viewRef.current.unfinished) return
        lifecycleGenerationRef.current += 1
        pendingCloseRef.current = undefined
        coverImmediately()
        showSignIn(sessionEndNotice(stored.reason, true))
        return
      }
      // A session another tab opened is checked here, then handed to Inicio like ours.
      if (stored?.status !== 'active' || viewRef.current.kind === 'entering') return
      void bootstrap(true)
    }

    window.addEventListener('storage', synchronize)
    return () => window.removeEventListener('storage', synchronize)
  }, [bootstrap, coverImmediately, finishClose, showSignIn])

  function retryClose(): void {
    if (pendingCloseRef.current) void finishClose(pendingCloseRef.current)
  }

  return (
    <>
      <div ref={immediateCoverRef} hidden data-backoffice-immediate-cover>
        <AccessFrame>
          <CheckingPanel />
        </AccessFrame>
      </div>
      <div ref={surfaceRef} data-backoffice-surface>
        <AccessFrame>
          {view.kind === 'checking' ? (
            <CheckingPanel />
          ) : view.kind === 'login' ? (
            <LoginPanel
              {...(view.notice ? { notice: view.notice } : {})}
              unfinished={view.unfinished}
              onAttempt={commitAttempt}
              onBeforeSignIn={closePending}
              onRetryClose={retryClose}
              onReset={() => commit({ kind: 'reset' })}
            />
          ) : view.kind === 'enrollment' || view.kind === 'challenge' ? (
            <TotpPanel
              attempt={view.attempt}
              onAttempt={commitAttempt}
              onAuthenticated={acceptSession}
              onExpired={() => showSignIn('expired')}
              onUnavailable={() => commit({ kind: 'unavailable' })}
            />
          ) : view.kind === 'reset' ? (
            <PasswordResetPanel
              onCancel={() => showSignIn()}
              onSent={() => commit({ kind: 'reset-sent' })}
            />
          ) : view.kind === 'reset-sent' ? (
            <PasswordResetSentPanel onDone={() => showSignIn()} />
          ) : view.kind === 'entering' ? (
            <EnteringPanel />
          ) : view.kind === 'unavailable' ? (
            <UnavailablePanel onRetry={() => void bootstrap()} />
          ) : (
            <ClosingPanel />
          )}
        </AccessFrame>
      </div>
    </>
  )
}

// Allfit One's own staff sign in here, so the screen is the form alone: no pitch, centred.
function AccessFrame({ children }: { children: ReactNode }) {
  return (
    <DeviceGate>
      <DeviceGateFallback
        data-backoffice-device-gate
        aria-labelledby="backoffice-device-gate-title"
      >
        <DeviceGateHeader>
          <BrandLockup surface="dark" title="Allfit One" width={120} height={40} />
        </DeviceGateHeader>
        <DeviceGateMain>
          <DeviceGateVisual />
          <DeviceGateEyebrow>Dispositivo no compatible</DeviceGateEyebrow>
          <DeviceGateTitle id="backoffice-device-gate-title">
            Continúa en una pantalla más amplia.
          </DeviceGateTitle>
          <DeviceGateDescription>
            Allfit Backoffice no está disponible en celular. Ábrelo desde una tablet o un
            computador.
          </DeviceGateDescription>
        </DeviceGateMain>
      </DeviceGateFallback>

      <DeviceGateContent>
        <AccessShell data-backoffice-access-shell>
          <AccessHeader>
            {/* With the pitch gone, the brand is the page's one top-level heading. */}
            <h1 data-backoffice-access-brand>
              <BrandLockup surface="dark" title="Allfit One" width={120} height={40} />
            </h1>
          </AccessHeader>
          <AccessMain data-backoffice-access-main>{children}</AccessMain>
        </AccessShell>
      </DeviceGateContent>
    </DeviceGate>
  )
}

function CheckingPanel() {
  return (
    <Panel
      eyebrow="Verificación de acceso"
      title="Comprobando sesión."
      description="Estamos comprobando si este navegador conserva una sesión o un desafío pendiente."
    >
      <Alert icon={<Spinner label="Comprobando acceso" />} live="polite">
        <AlertTitle>Verificación en curso</AlertTitle>
        <AlertDescription>No cierres esta pestaña.</AlertDescription>
      </Alert>
    </Panel>
  )
}

/** Asks nothing: it stands only while the session that ended is closed. */
function ClosingPanel() {
  return (
    <Panel title="Cerrando tu sesión.">
      <Alert icon={<Spinner label="Cerrando sesión" />} live="polite">
        <AlertTitle>No cierres esta pestaña.</AlertTitle>
      </Alert>
    </Panel>
  )
}

const SESSION_END_REASON = {
  inactivity: 'Tu sesión terminó por inactividad.',
  elsewhere: 'Cerraste la sesión en otra pestaña.',
} as const

function LoginPanel({
  notice,
  unfinished,
  onAttempt,
  onBeforeSignIn,
  onReset,
  onRetryClose,
}: {
  notice?: SessionEndNotice
  unfinished: boolean
  onAttempt: (attempt: BackofficeAuthenticationAttempt) => void
  /** Closes the earlier session first; it rejects while that one is still open. */
  onBeforeSignIn: () => Promise<void>
  onReset: () => void
  onRetryClose: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const rateLimit = useRateLimit()

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (busy || rateLimit.remainingSeconds > 0) return
    const form = new FormData(event.currentTarget)
    const email = form.get('email')
    const password = form.get('password')
    if (typeof email !== 'string' || typeof password !== 'string') return
    setBusy(true)
    setError(undefined)
    try {
      await onBeforeSignIn()
      const attempt = await backofficeApi.password(email.trim(), password)
      onAttempt(attempt)
    } catch (caught) {
      if (caught instanceof BackofficeApiError && caught.status === 401) {
        setError('No pudimos validar el acceso. Revisa tus datos e inténtalo de nuevo.')
      } else if (caught instanceof BackofficeApiError && caught.status === 429) {
        rateLimit.start(caught.retryAfterMs)
        setError('Alcanzaste el límite de intentos. Espera antes de volver a probar.')
      } else if (
        caught instanceof BackofficeApiError &&
        (caught.code === 'service-degraded' || caught.status === 503)
      ) {
        setError('El acceso interno todavía no está habilitado. Puedes reintentar más tarde.')
      } else {
        setError('No pudimos comunicarnos con el servicio de acceso. Reintenta.')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel
      title="Identifica tu acceso."
      {...(notice && notice !== 'expired' ? { description: SESSION_END_REASON[notice] } : {})}
    >
      {unfinished ? (
        <Alert live="polite" variant="warning">
          <AlertTitle>No pudimos cerrar tu sesión anterior.</AlertTitle>
          <AlertAction>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={onRetryClose}
            >
              Reintentar
            </Button>
          </AlertAction>
        </Alert>
      ) : null}
      {notice === 'expired' ? (
        <Alert live="polite" variant="warning">
          <AlertTitle>El acceso anterior terminó</AlertTitle>
          <AlertDescription>Inicia de nuevo para crear una sesión protegida.</AlertDescription>
        </Alert>
      ) : null}
      {error ? (
        <Alert live="assertive" variant="danger">
          <AlertTitle>Acceso no confirmado</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <form onSubmit={(event) => void submit(event)}>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="backoffice-email">Correo</FieldLabel>
            <Input
              id="backoffice-email"
              name="email"
              type="email"
              autoComplete="username"
              maxLength={320}
              required
              autoFocus
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="backoffice-password">Contraseña</FieldLabel>
            <Input
              id="backoffice-password"
              name="password"
              type="password"
              autoComplete="current-password"
              maxLength={4096}
              required
            />
          </Field>
          {rateLimit.remainingSeconds > 0 ? (
            <FieldDescription role="status">
              Podrás reintentar en {rateLimit.remainingSeconds} segundos.
            </FieldDescription>
          ) : null}
          <AccessPanelAction>
            <Button type="submit" disabled={busy || rateLimit.remainingSeconds > 0}>
              {busy ? <Spinner label="Validando credenciales" /> : null}
              {busy ? 'Validando…' : 'Continuar'}
            </Button>
          </AccessPanelAction>
          <AccessPanelAction>
            <Button type="button" variant="outline" onClick={onReset}>
              Olvidé mi contraseña
            </Button>
          </AccessPanelAction>
        </FieldGroup>
      </form>
    </Panel>
  )
}

function TotpPanel({
  attempt,
  onAttempt,
  onAuthenticated,
  onExpired,
  onUnavailable,
}: {
  attempt: BackofficeAuthenticationAttempt
  onAttempt: (attempt: BackofficeAuthenticationAttempt) => void
  onAuthenticated: (session: BackofficeSession) => void
  onExpired: () => void
  /** Nothing answered: the screen checks the session again before the code is repeated. */
  onUnavailable: () => void
}) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [copied, setCopied] = useState(false)
  const pendingOperationRef = useRef<{ code: string; command: BackofficeCommand } | undefined>(
    undefined,
  )
  const rateLimit = useRateLimit()
  const enrollment = attempt.next === 'totp-enrollment' ? attempt.enrollment : undefined

  useEffect(() => {
    const remaining = Date.parse(attempt.expires_at) - Date.now()
    if (remaining <= 0) {
      onExpired()
      return
    }
    const timeout = window.setTimeout(onExpired, remaining)
    return () => window.clearTimeout(timeout)
  }, [attempt.expires_at, onExpired])

  async function resolveIndeterminate(): Promise<RetryResolution> {
    try {
      const session = await backofficeApi.session()
      onAuthenticated(session)
      return 'authenticated'
    } catch (sessionError) {
      if (!isStatus(sessionError, 401)) {
        onUnavailable()
        return 'unavailable'
      }
    }
    try {
      const currentAttempt = await backofficeApi.attempt()
      onAttempt(currentAttempt)
      return 'attempt-open'
    } catch (attemptError) {
      if (isStatus(attemptError, 401)) {
        onExpired()
        return 'expired'
      }
      onUnavailable()
      return 'unavailable'
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (busy || rateLimit.remainingSeconds > 0 || !/^\d{6}$/.test(code)) return
    const existing = pendingOperationRef.current
    const operation = existing?.code === code ? existing : { code, command: newBackofficeCommand() }
    pendingOperationRef.current = operation
    setBusy(true)
    setError(undefined)
    try {
      await backofficeApi.verifyTotp(operation.code, operation.command)
      const session = await backofficeApi.session()
      pendingOperationRef.current = undefined
      onAuthenticated(session)
    } catch (caught) {
      if (caught instanceof BackofficeApiError && caught.status === 429) {
        rateLimit.start(caught.retryAfterMs)
        setError('Alcanzaste el límite temporal. Conservaremos este intento para reintentarlo.')
      } else if (caught instanceof BackofficeApiError && caught.status === 401) {
        pendingOperationRef.current = undefined
        try {
          const currentAttempt = await backofficeApi.attempt()
          onAttempt(currentAttempt)
          setCode('')
          setError('El código no fue válido. Usa el código actual de tu autenticador.')
        } catch (attemptError) {
          if (isStatus(attemptError, 401)) onExpired()
          else onUnavailable()
        }
      } else if (caught instanceof BackofficeApiError && caught.status === 409) {
        pendingOperationRef.current = undefined
        const resolution = await resolveIndeterminate()
        if (resolution === 'attempt-open') onExpired()
      } else {
        const resolution = await resolveIndeterminate()
        if (resolution === 'attempt-open') {
          setError('No pudimos confirmar el resultado. Reintenta el mismo código de forma segura.')
        }
      }
    } finally {
      setBusy(false)
    }
  }

  async function copyManualKey(): Promise<void> {
    if (!enrollment) return
    try {
      await navigator.clipboard.writeText(enrollment.manual_key)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <Panel
      title={enrollment ? 'Conecta tu autenticador.' : 'Confirma el código.'}
      description={
        enrollment
          ? 'Escanea el QR o registra la clave manual. Después escribe el código de seis dígitos.'
          : 'Escribe el código vigente de seis dígitos que muestra tu autenticador.'
      }
    >
      {enrollment ? (
        <Card size="sm">
          <Image
            src={enrollment.qr_code}
            alt="Código QR para enlazar el autenticador"
            width={180}
            height={180}
            unoptimized
          />
          <CardHeader>
            <CardTitle>Alternativa manual</CardTitle>
            <CardDescription>Usa esta clave si no puedes escanear el QR.</CardDescription>
            <CardAction>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => void copyManualKey()}
              >
                Copiar clave
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent data-card-body>
            <Field>
              <FieldLabel htmlFor="backoffice-manual-key">Clave del autenticador</FieldLabel>
              <Input
                id="backoffice-manual-key"
                value={enrollment.manual_key}
                readOnly
                autoComplete="off"
              />
              <FieldDescription role="status">
                {copied ? 'Clave copiada.' : 'La clave solo se conserva durante este intento.'}
              </FieldDescription>
            </Field>
          </CardContent>
        </Card>
      ) : null}
      {error ? (
        <Alert live="assertive" variant="danger">
          <AlertTitle>Código no confirmado</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <form onSubmit={(event) => void submit(event)}>
        <FieldGroup>
          <Field data-invalid={code.length > 0 && code.length !== 6}>
            <FieldLabel htmlFor="backoffice-totp">Código de seis dígitos</FieldLabel>
            <Input
              id="backoffice-totp"
              name="code"
              value={code}
              onChange={(event) =>
                setCode(event.currentTarget.value.replace(/\D/g, '').slice(0, 6))
              }
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              minLength={6}
              maxLength={6}
              required
              autoFocus={!enrollment}
              aria-invalid={code.length > 0 && code.length !== 6}
            />
            {code.length > 0 && code.length !== 6 ? (
              <FieldError>El código debe tener seis dígitos.</FieldError>
            ) : null}
            <FieldDescription>
              El intento vence el {formatDate(attempt.expires_at)}.
            </FieldDescription>
          </Field>
          {rateLimit.remainingSeconds > 0 ? (
            <FieldDescription role="status">
              Podrás reintentar en {rateLimit.remainingSeconds} segundos.
            </FieldDescription>
          ) : null}
          <AccessPanelAction>
            <Button
              type="submit"
              disabled={busy || code.length !== 6 || rateLimit.remainingSeconds > 0}
            >
              {busy ? <Spinner label="Confirmando código" /> : null}
              {busy ? 'Confirmando…' : 'Verificar y entrar'}
            </Button>
          </AccessPanelAction>
        </FieldGroup>
      </form>
    </Panel>
  )
}

function PasswordResetPanel({ onCancel, onSent }: { onCancel: () => void; onSent: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const rateLimit = useRateLimit()

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (busy || rateLimit.remainingSeconds > 0) return
    const email = new FormData(event.currentTarget).get('email')
    if (typeof email !== 'string') return
    setBusy(true)
    setError(undefined)
    try {
      await backofficeApi.passwordReset(email.trim())
      onSent()
    } catch (caught) {
      if (caught instanceof BackofficeApiError && caught.status === 429) {
        rateLimit.start(caught.retryAfterMs)
        setError('Alcanzaste el límite de solicitudes. Espera antes de reintentar.')
      } else {
        setError('No pudimos enviar la solicitud. Revisa tu conexión y reintenta.')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel
      eyebrow="Recuperación de acceso"
      title="Restablece tu contraseña."
      description="Indica tu correo interno. WorkOS enviará las instrucciones desde su página segura alojada."
    >
      {error ? (
        <Alert live="assertive" variant="danger">
          <AlertTitle>Solicitud no enviada</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <form onSubmit={(event) => void submit(event)}>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="backoffice-reset-email">Correo</FieldLabel>
            <Input
              id="backoffice-reset-email"
              name="email"
              type="email"
              autoComplete="username"
              maxLength={320}
              required
              autoFocus
            />
          </Field>
          {rateLimit.remainingSeconds > 0 ? (
            <FieldDescription role="status">
              Podrás reintentar en {rateLimit.remainingSeconds} segundos.
            </FieldDescription>
          ) : null}
          <AccessPanelAction>
            <Button type="submit" disabled={busy || rateLimit.remainingSeconds > 0}>
              {busy ? <Spinner label="Solicitando recuperación" /> : null}
              {busy ? 'Enviando…' : 'Enviar instrucciones'}
            </Button>
          </AccessPanelAction>
          <AccessPanelAction>
            <Button type="button" variant="outline" onClick={onCancel}>
              Volver al acceso
            </Button>
          </AccessPanelAction>
        </FieldGroup>
      </form>
    </Panel>
  )
}

function PasswordResetSentPanel({ onDone }: { onDone: () => void }) {
  return (
    <Panel
      eyebrow="Recuperación solicitada"
      title="Revisa tu correo."
      description="La respuesta es la misma para todas las direcciones y no confirma si existe una cuenta."
    >
      <Alert live="polite" variant="success">
        <AlertTitle>Solicitud recibida</AlertTitle>
        <AlertDescription>
          Si existe una cuenta, recibirás instrucciones para restablecer la contraseña.
        </AlertDescription>
      </Alert>
      <AccessPanelAction>
        <Button type="button" onClick={onDone}>
          Volver al acceso
        </Button>
      </AccessPanelAction>
    </Panel>
  )
}

/** Shown only while Inicio loads: Inicio says who signed in, how, and until when. */
function EnteringPanel() {
  return (
    <Panel eyebrow="Acceso verificado" title="Entrando al Backoffice.">
      <Alert icon={<Spinner label="Abriendo Inicio" />} live="polite">
        <AlertTitle>Abriendo Inicio</AlertTitle>
      </Alert>
    </Panel>
  )
}

function UnavailablePanel({ onRetry }: { onRetry: () => void }) {
  return (
    <Panel
      eyebrow="Servicio de acceso"
      title="No pudimos comprobar el acceso."
      description="Backoffice no logró comunicarse con el servicio de autenticación. No hay una sesión confirmada ni contenido interno visible."
    >
      <Alert live="polite" variant="warning">
        <AlertTitle>El servicio no respondió</AlertTitle>
        <AlertDescription>
          Comprueba que la API esté disponible y vuelve a intentarlo.
        </AlertDescription>
      </Alert>
      <AccessPanelAction>
        <Button type="button" onClick={onRetry}>
          Volver a comprobar
        </Button>
      </AccessPanelAction>
    </Panel>
  )
}

function Panel({
  children,
  description,
  eyebrow,
  title,
}: {
  children: ReactNode
  description?: string
  eyebrow?: string
  title: string
}) {
  return (
    <AccessPanel data-backoffice-access-panel>
      <AccessPanelHeader>
        {eyebrow ? <AccessPanelEyebrow>{eyebrow}</AccessPanelEyebrow> : null}
        <AccessPanelTitle>{title}</AccessPanelTitle>
        {description ? <AccessPanelDescription>{description}</AccessPanelDescription> : null}
      </AccessPanelHeader>
      <AccessPanelContent>{children}</AccessPanelContent>
      <AccessPanelNote>
        <FoundationIcon name="permissions" decorative />
        Acceso exclusivo para el equipo autorizado de Allfit One.
      </AccessPanelNote>
    </AccessPanel>
  )
}

function useRateLimit(): { remainingSeconds: number; start: (duration?: number) => void } {
  const [until, setUntil] = useState(0)
  const [remainingSeconds, setRemainingSeconds] = useState(0)

  useEffect(() => {
    if (until <= Date.now()) {
      setRemainingSeconds(0)
      return
    }
    function update(): void {
      setRemainingSeconds(Math.max(0, Math.ceil((until - Date.now()) / 1000)))
    }
    update()
    const interval = window.setInterval(update, 1000)
    return () => window.clearInterval(interval)
  }, [until])

  return {
    remainingSeconds,
    start: (duration = 60_000) => setUntil(Date.now() + duration),
  }
}

function isStatus(error: unknown, status: number): boolean {
  return error instanceof BackofficeApiError && error.status === status
}

function formatDate(value: string): string {
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? DATE_FORMAT.format(date) : 'fecha no disponible'
}
