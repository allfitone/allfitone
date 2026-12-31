'use client'

import { Button } from '@allfitone/react/components/button'
import { Checkbox } from '@allfitone/react/components/checkbox'
import {
  ChoiceCard,
  ChoiceCardDescription,
  ChoiceCardGo,
  ChoiceCardTitle,
} from '@allfitone/react/components/choice-card'
import { Field, FieldError, FieldGroup, FieldLabel } from '@allfitone/react/components/field'
import { Input } from '@allfitone/react/components/input'
import {
  SetupScene,
  SetupSceneActions,
  SetupSceneAsk,
  SetupSceneBody,
  SetupSceneFrame,
  SetupSceneLead,
  SetupSceneMessage,
  SetupSceneStep,
  SetupSceneSubmit,
  SetupSceneTitle,
  SetupSceneTop,
  SetupSceneWindow,
  type SetupSceneView,
} from '@allfitone/react/components/setup-scene'
import { SetupProgress, SetupProgressStep } from '@allfitone/react/components/setup-shell'
import { TextLink } from '@allfitone/react/components/text-link'
import {
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from 'react'

import { LogoutForm } from './logout-form'
import { StudioWordmark } from './studio-wordmark'
import { LEGAL_URLS } from '@/lib/legal'
import { setupEmailHtml } from '@/lib/setup-email'
import {
  isSetupWindowReady,
  setupWindowMessage,
  SETUP_WINDOW_PATH,
  type SetupWindowScreen,
  type SetupWindowState,
} from '@/lib/setup-window'
import {
  StudioApiError,
  newCommand,
  studioApi,
  type OnboardingAttempt,
  type OrganizationCreated,
} from '@/lib/studio-api'
import {
  createSetupCommands,
  emptySetupDraft,
  firstInvitationError,
  personErrors,
  setupFailure,
  setupPersonName,
  setupSteps,
  spaceErrors,
  SETUP_STEP_LABELS,
  type SetupDraft,
  type SetupErrors,
  type SetupStep,
  type SpaceKind,
} from '@/lib/studio-setup'

const VIEWS: Record<SetupStep, SetupSceneView> = {
  work: 'wide',
  name: 'close',
  person: 'close',
  invitation: 'message',
}

const SCREENS: Record<SetupStep, SetupWindowScreen> = {
  work: 'sample',
  name: 'organization',
  person: 'team',
  invitation: 'team',
}

/** On a phone, how far the window moves so the row with the person's name is in it. */
const PERSON_PAN = [-250, -216] as const

/** How long the window takes to become the whole screen; the page changes under it. */
const OPENING_MS = 950

/**
 * The first day of a space: four short questions with the coach's own Studio beside
 * them, which writes itself as they answer and at the end opens to the whole screen.
 */
export function StudioSetup({
  attempt,
  knownName,
  onOpened,
  onEnter,
  onCheckInvitations,
  onSessionExpired,
}: {
  /** The activation still pending, or nothing for an account that already did it. */
  attempt: OnboardingAttempt | undefined
  knownName: string | null
  /** The space is ready and the window started to open: time to load the real one. */
  onOpened: (space: OrganizationCreated) => void
  onEnter: (space: OrganizationCreated) => void
  /** Resolves to false when no team counts on this person yet; otherwise it leaves. */
  onCheckInvitations: () => Promise<boolean>
  onSessionExpired: () => void
}) {
  const [commands] = useState(() => createSetupCommands(studioApi, newCommand, attempt))
  const [steps] = useState(() => setupSteps(attempt === undefined))
  const [step, setStep] = useState<SetupStep>('work')
  const [waiting, setWaiting] = useState(false)
  const [draft, setDraft] = useState<SetupDraft>(emptySetupDraft)
  const [space, setSpace] = useState<OrganizationCreated>()
  const [trainsClients, setTrainsClients] = useState(false)
  const [invited, setInvited] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [now] = useState(() => new Date())
  const title = useRef<HTMLHeadingElement>(null)

  const view = open ? 'open' : VIEWS[step]
  const spaceName = draft.spaceName.trim()

  useFocusOnChange(title, `${step}:${String(waiting)}`)

  function change(patch: Partial<SetupDraft>) {
    setDraft((current) => ({ ...current, ...patch }))
  }

  /** Runs the commands of a step. The answer is what to tell the person, if anything. */
  async function attemptStep(at: SetupStep, work: () => Promise<void>) {
    try {
      await work()
      return undefined
    } catch (caught) {
      if (caught instanceof StudioApiError && caught.status === 401) {
        onSessionExpired()
        return undefined
      }
      return setupFailure(at, caught)
    }
  }

  const createSpace = (at: SetupStep) =>
    attemptStep(at, async () => {
      setSpace(await commands.openSpace(draft, knownName))
      setStep('invitation')
    })

  const finish = (contact: string | null) =>
    attemptStep('invitation', async () => {
      if (!space) return
      const hint = contact ? await commands.inviteFirst(space, draft.kind, contact) : null
      if (draft.kind === 'team' && trainsClients) await commands.trainClients(space)
      setInvited(hint)
      setOpen(true)
      onOpened(space)
      window.setTimeout(() => onEnter(space), OPENING_MS)
    })

  return (
    <SetupScene view={view} grain="/images/landing/grain.png" data-studio-setup={step}>
      <SetupSceneTop inert={open}>
        <StudioWordmark />
        <LogoutForm />
      </SetupSceneTop>

      <SetupSceneAsk data-setup-ask inert={open}>
        <SetupProgress variant="plain" aria-label="Pasos">
          {steps.map((name, index) => (
            <SetupProgressStep
              key={name}
              index={index + 1}
              label={SETUP_STEP_LABELS[name]}
              status={
                index < steps.indexOf(step) ? 'complete' : name === step ? 'current' : 'pending'
              }
            />
          ))}
        </SetupProgress>

        <SetupSceneStep key={`${step}:${String(waiting)}`}>
          {waiting ? (
            <WaitingStep
              title={title}
              onCheck={onCheckInvitations}
              onBack={() => setWaiting(false)}
            />
          ) : step === 'work' ? (
            <WorkStep
              title={title}
              kind={draft.kind}
              onPoint={(kind) => change({ kind })}
              onChoose={(kind) => {
                change({ kind })
                setStep('name')
              }}
              onWait={() => setWaiting(true)}
            />
          ) : step === 'name' ? (
            <NameStep
              title={title}
              draft={draft}
              onChange={change}
              last={!steps.includes('person')}
              onNext={async () => {
                if (!steps.includes('person')) return createSpace('name')
                setStep('person')
                return undefined
              }}
              onBack={() => setStep('work')}
            />
          ) : step === 'person' ? (
            <PersonStep
              title={title}
              draft={draft}
              knownName={knownName}
              onChange={change}
              onNext={() => createSpace('person')}
              onBack={() => setStep('name')}
            />
          ) : (
            <InvitationStep
              title={title}
              kind={draft.kind}
              spaceName={spaceName}
              trainsClients={trainsClients}
              onTrainsClients={setTrainsClients}
              onInvite={finish}
              onLater={() => finish(null)}
            />
          )}
        </SetupSceneStep>
      </SetupSceneAsk>

      <SetupSceneWindow
        address="studio.allfit.one"
        {...(step === 'person' ? { pan: PERSON_PAN } : {})}
        inert
        aria-hidden="true"
      >
        <StudioInTheWindow
          state={{
            screen: open ? 'home' : SCREENS[step],
            kind: draft.kind,
            spaceName,
            legalName: draft.kind === 'team' && draft.company ? draft.legalName.trim() : '',
            personName: setupPersonName(draft, knownName),
            trainsClients,
            invited,
          }}
        />
      </SetupSceneWindow>

      <SetupSceneMessage aria-hidden="true">
        {/* The email itself, kept by `lib/setup-email`, with the name written as text. */}
        <div dangerouslySetInnerHTML={{ __html: setupEmailHtml(draft.kind, spaceName, now) }} />
      </SetupSceneMessage>
    </SetupScene>
  )
}

/** Moves the reader to each new question: its first field, or its title on a phone. */
function useFocusOnChange(title: RefObject<HTMLHeadingElement | null>, current: string) {
  const shown = useRef(current)
  useEffect(() => {
    if (shown.current === current) return
    shown.current = current
    const field = window.matchMedia('(min-width: 901px)').matches
      ? title.current?.closest('form')?.querySelector<HTMLElement>('input')
      : null
    ;(field ?? title.current)?.focus({ preventScroll: true })
    window.scrollTo({ top: 0 })
  }, [current, title])
}

/** The page in the window says when it is ready, and hears what to show from then on. */
function StudioInTheWindow({ state }: { state: SetupWindowState }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const latest = useRef(state)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    function hear(event: MessageEvent) {
      if (event.origin !== window.location.origin) return
      if (event.source !== frame.current?.contentWindow || !isSetupWindowReady(event.data)) return
      setReady(true)
      frame.current?.contentWindow?.postMessage(
        setupWindowMessage(latest.current),
        window.location.origin,
      )
    }
    window.addEventListener('message', hear)
    return () => window.removeEventListener('message', hear)
  }, [])

  const message = JSON.stringify(state)
  useEffect(() => {
    latest.current = JSON.parse(message) as SetupWindowState
    if (!ready) return
    frame.current?.contentWindow?.postMessage(
      setupWindowMessage(latest.current),
      window.location.origin,
    )
  }, [ready, message])

  return (
    <SetupSceneFrame
      ref={frame}
      src={SETUP_WINDOW_PATH}
      title="Así se ve tu Studio"
      tabIndex={-1}
    />
  )
}

type TitleRef = RefObject<HTMLHeadingElement | null>
type StepResult = Promise<string | undefined>

function Question({ title, children }: { title: TitleRef; children: ReactNode }) {
  return (
    <SetupSceneTitle ref={title} tabIndex={-1}>
      {children}
    </SetupSceneTitle>
  )
}

const KINDS: readonly { kind: SpaceKind; title: string; text: string }[] = [
  { kind: 'solo', title: 'Por mi cuenta', text: 'Entrenas a tus propios clientes.' },
  {
    kind: 'team',
    title: 'Con un equipo',
    text: 'Un gimnasio, un box, un estudio o un club con varios coaches.',
  },
]

function WorkStep({
  title,
  kind,
  onPoint,
  onChoose,
  onWait,
}: {
  title: TitleRef
  kind: SpaceKind
  onPoint: (kind: SpaceKind) => void
  onChoose: (kind: SpaceKind) => void
  onWait: () => void
}) {
  return (
    <>
      <Question title={title}>¿Cómo trabajas?</Question>
      <SetupSceneBody>
        {KINDS.map((option) => (
          <ChoiceCard
            key={option.kind}
            variant="display"
            active={option.kind === kind}
            onMouseEnter={() => onPoint(option.kind)}
            onFocus={() => onPoint(option.kind)}
            onClick={() => onChoose(option.kind)}
          >
            <ChoiceCardTitle>{option.title}</ChoiceCardTitle>
            <ChoiceCardDescription>{option.text}</ChoiceCardDescription>
            <ChoiceCardGo />
          </ChoiceCard>
        ))}
      </SetupSceneBody>
      <div data-setup-aside>
        <Button variant="link" onClick={onWait}>
          Me va a invitar un equipo
        </Button>
      </div>
    </>
  )
}

/** A question with fields: shows what is missing on sending, and what failed after it. */
function useStepForm(errors: SetupErrors, onNext: () => StepResult) {
  const [tried, setTried] = useState(false)
  const [failure, setFailure] = useState<string>()
  const { pending, run } = usePending()

  return {
    pending,
    failure,
    errors: tried ? errors : {},
    async submit(event: FormEvent<HTMLFormElement>) {
      event.preventDefault()
      setTried(true)
      setFailure(undefined)
      if (Object.keys(errors).length > 0) return
      await run(onNext, setFailure)
    },
  }
}

/** One command at a time: a second click while it travels does nothing. */
function usePending() {
  const [pending, setPending] = useState(false)
  return {
    pending,
    async run(work: () => StepResult, tell: (failure: string | undefined) => void) {
      if (pending) return
      setPending(true)
      tell(await work())
      setPending(false)
    },
  }
}

function TextField({
  id,
  label,
  error,
  onChange,
  ...input
}: {
  id: string
  label: string
  error: string | undefined
  onChange: (value: string) => void
} & Omit<ComponentProps<typeof Input>, 'id' | 'onChange'>) {
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        {...input}
        id={id}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {error ? <FieldError id={`${id}-error`}>{error}</FieldError> : null}
    </Field>
  )
}

function CheckField({
  id,
  checked,
  onChange,
  children,
}: {
  id: string
  checked: boolean
  onChange: (checked: boolean) => void
  children: ReactNode
}) {
  return (
    <Field orientation="horizontal">
      <Checkbox id={id} checked={checked} onCheckedChange={(value) => onChange(value === true)} />
      <FieldLabel htmlFor={id}>
        <span>{children}</span>
      </FieldLabel>
    </Field>
  )
}

function NameStep({
  title,
  draft,
  onChange,
  last,
  onNext,
  onBack,
}: {
  title: TitleRef
  draft: SetupDraft
  onChange: (patch: Partial<SetupDraft>) => void
  /** The account is already activated, so this answer is the one that creates the space. */
  last: boolean
  onNext: () => StepResult
  onBack: () => void
}) {
  const { errors, failure, pending, submit } = useStepForm(spaceErrors(draft), onNext)

  return (
    <form onSubmit={(event) => void submit(event)} noValidate>
      <Question title={title}>
        {draft.kind === 'solo' ? '¿Con qué nombre trabajas?' : '¿Cómo se llama tu espacio?'}
      </Question>
      <SetupSceneLead>Es lo primero que leen tus clientes cuando los invitas.</SetupSceneLead>
      <SetupSceneBody>
        <FieldGroup>
          <TextField
            id="setup-space-name"
            label="Nombre de tu espacio"
            autoComplete="organization"
            maxLength={120}
            value={draft.spaceName}
            onChange={(spaceName) => onChange({ spaceName })}
            error={errors.spaceName}
          />
          {draft.kind === 'team' ? (
            <CheckField
              id="setup-company"
              checked={draft.company}
              onChange={(company) => onChange({ company })}
            >
              Está registrado a nombre de una empresa
            </CheckField>
          ) : null}
          {draft.kind === 'team' && draft.company ? (
            <TextField
              id="setup-legal-name"
              label="Nombre legal de la empresa"
              maxLength={160}
              value={draft.legalName}
              onChange={(legalName) => onChange({ legalName })}
              error={errors.legalName}
            />
          ) : null}
          <StepEnd
            pending={pending}
            failure={failure}
            submit={last ? 'Crear mi espacio' : 'Continuar'}
            busy="Creando tu espacio…"
          >
            <Button type="button" variant="ghost" disabled={pending} onClick={onBack}>
              Atrás
            </Button>
          </StepEnd>
        </FieldGroup>
      </SetupSceneBody>
    </form>
  )
}

function StepEnd({
  submit,
  busy,
  pending,
  failure,
  children,
}: {
  submit: string
  busy: string
  pending: boolean
  failure: string | undefined
  children: ReactNode
}) {
  return (
    <>
      {failure ? <FieldError>{failure}</FieldError> : null}
      <SetupSceneActions>
        <SetupSceneSubmit disabled={pending}>{pending ? busy : submit}</SetupSceneSubmit>
        {children}
      </SetupSceneActions>
    </>
  )
}

function PersonStep({
  title,
  draft,
  knownName,
  onChange,
  onNext,
  onBack,
}: {
  title: TitleRef
  draft: SetupDraft
  knownName: string | null
  onChange: (patch: Partial<SetupDraft>) => void
  onNext: () => StepResult
  onBack: () => void
}) {
  const { errors, failure, pending, submit } = useStepForm(personErrors(draft, knownName), onNext)

  return (
    <form onSubmit={(event) => void submit(event)} noValidate>
      <Question title={title}>
        {knownName ? 'Solo falta que confirmes' : '¿Y tú, cómo te llamas?'}
      </Question>
      <SetupSceneLead>Vas a administrar {draft.spaceName.trim()}.</SetupSceneLead>
      <SetupSceneBody>
        <FieldGroup>
          {knownName ? null : (
            <div data-setup-names>
              <TextField
                id="setup-given-name"
                label="Nombres"
                autoComplete="given-name"
                maxLength={100}
                value={draft.givenName}
                onChange={(givenName) => onChange({ givenName })}
                error={errors.givenName}
              />
              <TextField
                id="setup-family-name"
                label="Apellidos"
                autoComplete="family-name"
                maxLength={100}
                value={draft.familyName}
                onChange={(familyName) => onChange({ familyName })}
                error={errors.familyName}
              />
            </div>
          )}
          <div data-setup-confirmations>
            <CheckField
              id="setup-adult"
              checked={draft.adult}
              onChange={(adult) => onChange({ adult })}
            >
              Declaro que tengo al menos 18 años y estoy en Colombia.
            </CheckField>
            <CheckField
              id="setup-terms"
              checked={draft.terms}
              onChange={(terms) => onChange({ terms })}
            >
              Acepto los <LegalLink href={LEGAL_URLS.terms}>Términos y condiciones</LegalLink>.
            </CheckField>
            <CheckField
              id="setup-privacy"
              checked={draft.privacy}
              onChange={(privacy) => onChange({ privacy })}
            >
              Acepto la <LegalLink href={LEGAL_URLS.privacy}>Política de privacidad</LegalLink>.
            </CheckField>
            {errors.confirmations ? <FieldError>{errors.confirmations}</FieldError> : null}
          </div>
          <StepEnd
            pending={pending}
            failure={failure}
            submit="Crear mi espacio"
            busy="Creando tu espacio…"
          >
            <Button type="button" variant="ghost" disabled={pending} onClick={onBack}>
              Atrás
            </Button>
          </StepEnd>
        </FieldGroup>
      </SetupSceneBody>
    </form>
  )
}

function LegalLink({ href, children }: { href: string; children: string }) {
  return (
    <TextLink
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${children} (se abre en una pestaña nueva)`}
    >
      {children}
    </TextLink>
  )
}

function InvitationStep({
  title,
  kind,
  spaceName,
  trainsClients,
  onTrainsClients,
  onInvite,
  onLater,
}: {
  title: TitleRef
  kind: SpaceKind
  spaceName: string
  trainsClients: boolean
  onTrainsClients: (trains: boolean) => void
  onInvite: (contact: string) => StepResult
  onLater: () => StepResult
}) {
  const solo = kind === 'solo'
  const [contact, setContact] = useState('')
  const [wrong, setWrong] = useState<string>()
  const [failure, setFailure] = useState<string>()
  const { pending, run } = usePending()

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const found = firstInvitationError(contact)
    setWrong(found)
    setFailure(undefined)
    if (!found) await run(() => onInvite(contact), setFailure)
  }

  return (
    <form onSubmit={(event) => void submit(event)} noValidate>
      <Question title={title}>
        {solo ? 'Invita a tu primer cliente' : 'Suma a tu primer coach'}
      </Question>
      <SetupSceneLead>
        {solo
          ? 'Recibe este correo cuando activemos tu espacio, y decide qué te comparte.'
          : `Recibe este correo ahora. Cuando acepte, ya trabaja en ${spaceName}.`}
      </SetupSceneLead>
      <SetupSceneBody>
        <FieldGroup>
          <TextField
            id="setup-invitation-email"
            label={solo ? 'Correo de tu cliente' : 'Correo del coach'}
            type="email"
            autoComplete="off"
            maxLength={254}
            value={contact}
            onChange={(value) => {
              setContact(value)
              setWrong(undefined)
            }}
            error={wrong}
          />
          {solo ? null : (
            <CheckField
              id="setup-trains-clients"
              checked={trainsClients}
              onChange={onTrainsClients}
            >
              Yo también entreno clientes
            </CheckField>
          )}
          <StepEnd
            pending={pending}
            failure={failure}
            submit={solo ? 'Dejar lista la invitación' : 'Enviar la invitación'}
            busy="Guardando…"
          >
            <Button
              type="button"
              variant="ghost"
              disabled={pending}
              onClick={() => void run(onLater, setFailure)}
            >
              Lo hago después
            </Button>
          </StepEnd>
        </FieldGroup>
      </SetupSceneBody>
    </form>
  )
}

/** For whoever came to join a team: nothing to create, only an email to open. */
function WaitingStep({
  title,
  onCheck,
  onBack,
}: {
  title: TitleRef
  onCheck: () => Promise<boolean>
  onBack: () => void
}) {
  const [answer, setAnswer] = useState<string>()
  const { pending, run } = usePending()

  async function check(): StepResult {
    try {
      return (await onCheck())
        ? undefined
        : 'Todavía no estás en ningún equipo. Abre el enlace del correo para aceptar.'
    } catch {
      return 'No pudimos comprobarlo. Inténtalo de nuevo.'
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        setAnswer(undefined)
        void run(check, setAnswer)
      }}
    >
      <Question title={title}>Espera el correo de tu equipo</Question>
      <SetupSceneLead>
        Cuando te inviten, abre el enlace de ese correo y entras directo a su espacio.
      </SetupSceneLead>
      <SetupSceneBody>
        {answer ? <FieldError>{answer}</FieldError> : null}
        <SetupSceneActions>
          <SetupSceneSubmit disabled={pending}>
            {pending ? 'Comprobando…' : 'Ya acepté la invitación'}
          </SetupSceneSubmit>
          <Button type="button" variant="ghost" disabled={pending} onClick={onBack}>
            Atrás
          </Button>
        </SetupSceneActions>
      </SetupSceneBody>
    </form>
  )
}
