'use client'

/**
 * Editing what the organization is called. Its type is not offered here nor shown in
 * the register: it says how the space started, and nothing its owner has to manage.
 *
 * Every save carries the revision the screen was showing, so a second person
 * editing the same organization is refused rather than silently overwritten.
 * That refusal is the fourth criterion of the story, and the message has to send
 * the person back to look: retrying with the same stale copy would erase the
 * other edit.
 */

import { Alert, AlertDescription, AlertTitle } from '@allfitone/react/components/alert'
import { Button } from '@allfitone/react/components/button'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@allfitone/react/components/field'
import { Input } from '@allfitone/react/components/input'
import {
  SetupPanel,
  SetupPanelActions,
  SetupPanelContent,
  SetupPanelDescription,
  SetupPanelEyebrow,
  SetupPanelIntro,
  SetupPanelTitle,
} from '@allfitone/react/components/setup-shell'
import { Text } from '@allfitone/react/components/text'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { type FormEvent, useId, useState } from 'react'

import { useOrganizationContext } from './organization-context'
import { useStudioSessionMutation } from './studio-query-provider'
import {
  canManageOrganization,
  organizationChanges,
  organizationDraftErrors,
  organizationToDraft,
  type OrganizationDraft,
} from '@/lib/organization-profile'
import {
  StudioApiError,
  newCommand,
  studioApi,
  type CommandHeaders,
  type OrganizationUpdate,
} from '@/lib/studio-api'
import {
  isStudioQuerySessionCancelled,
  organizationQueryOptions,
  organizationRolesQueryOptions,
  studioQueryKeys,
} from '@/lib/studio-query'

export function OrganizationProfileEdit() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const { current } = useOrganizationContext()
  const nameId = useId()
  const legalNameId = useId()
  const organizationPath = `/organizations/${current.organization_id}/organization`

  const organizationQuery = useQuery(organizationQueryOptions(current.organization_id))
  const rolesQuery = useQuery(organizationRolesQueryOptions(current.organization_id))
  const organization = organizationQuery.data

  const [draft, setDraft] = useState<OrganizationDraft | null>(null)
  const [command, setCommand] = useState(newCommand)
  const [error, setError] = useState<string>()
  const [submitted, setSubmitted] = useState(false)

  const updateMutation = useStudioSessionMutation({
    mutationFn: (
      {
        body,
        revision,
        command,
      }: { body: OrganizationUpdate; revision: number; command: CommandHeaders },
      signal,
    ) => studioApi.updateOrganization(current.organization_id, body, revision, command, signal),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: studioQueryKeys.organization(current.organization_id),
      })
    },
  })

  const saving = updateMutation.isPending

  if (organizationQuery.isPending || rolesQuery.isPending) return <LoadingState />

  if (!canManageOrganization(current.roles, rolesQuery.data?.items)) {
    return (
      <section data-organization-form-refusal>
        <Alert variant="warning" live="polite">
          <AlertTitle>Tu rol no administra la organización</AlertTitle>
          <AlertDescription>
            Puedes consultar estos datos en la sección Organización. Cambiarlos corresponde a quien
            la administra.
          </AlertDescription>
        </Alert>
        <Button variant="outline" onClick={() => router.replace(organizationPath)}>
          Ver los datos
        </Button>
      </section>
    )
  }

  // Absent, or in an organization this account cannot read: the read screen
  // makes the same refusal for the same reason, and so must this one.
  if (!organization) {
    return (
      <section data-organization-form-refusal>
        <Alert variant="warning" live="polite">
          <AlertTitle>No encontramos esta organización</AlertTitle>
          <AlertDescription>
            Puede que ya no exista o que tu vinculación haya terminado.
          </AlertDescription>
        </Alert>
        <Button variant="outline" onClick={() => router.replace(organizationPath)}>
          Volver
        </Button>
      </section>
    )
  }

  const editing = draft ?? organizationToDraft(organization)
  const fieldErrors = submitted ? organizationDraftErrors(editing) : {}
  const pending = organizationChanges(organization, editing)

  function change(patch: Partial<OrganizationDraft>) {
    setDraft({ ...editing, ...patch })
    setCommand(newCommand())
    setError(undefined)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitted(true)
    // The refusal above already returned without this, but a hoisted function
    // does not carry that narrowing, and the revision below needs the row.
    if (!organization) return
    if (saving || Object.keys(organizationDraftErrors(editing)).length > 0) return
    if (!pending) return
    setError(undefined)
    try {
      await updateMutation.mutateAsync({
        body: pending,
        revision: organization.revision_number,
        command,
      })
      router.replace(organizationPath)
    } catch (caught) {
      if (isStudioQuerySessionCancelled(caught)) {
        setCommand(newCommand())
        return
      }
      setError(
        caught instanceof StudioApiError
          ? organizationEditError(caught)
          : ORGANIZATION_UNKNOWN_ERROR,
      )
    }
  }

  return (
    <SetupPanel>
      <SetupPanelIntro>
        <SetupPanelEyebrow>Organización</SetupPanelEyebrow>
        <SetupPanelTitle as="h2">Actualiza los datos.</SetupPanelTitle>
        <SetupPanelDescription>
          Así te identifica Allfit One. Cambiarlos no toca roles, permisos ni relaciones con
          clientes.
        </SetupPanelDescription>
      </SetupPanelIntro>

      <SetupPanelContent>
        <form data-studio-form data-organization-profile-form onSubmit={submit} noValidate>
          <FieldGroup>
            <Field data-invalid={Boolean(fieldErrors.displayName)}>
              <FieldLabel htmlFor={nameId}>Nombre</FieldLabel>
              <Input
                id={nameId}
                name="display_name"
                maxLength={120}
                value={editing.displayName}
                onChange={(event) => change({ displayName: event.target.value })}
                aria-invalid={Boolean(fieldErrors.displayName)}
                required
              />
              <FieldDescription>El nombre con el que te ven tus clientes.</FieldDescription>
              {fieldErrors.displayName ? <FieldError>{fieldErrors.displayName}</FieldError> : null}
            </Field>

            <Field>
              <FieldLabel htmlFor={legalNameId}>Razón social</FieldLabel>
              <Input
                id={legalNameId}
                name="legal_name"
                maxLength={160}
                value={editing.legalName}
                onChange={(event) => change({ legalName: event.target.value })}
              />
              <FieldDescription>
                Opcional. Déjala vacía para quitar la que estaba registrada.
              </FieldDescription>
            </Field>
          </FieldGroup>

          {error ? <FieldError data-organization-form-error>{error}</FieldError> : null}

          <SetupPanelActions>
            {/* Nothing to send is not an error, so the control says so by being
                unavailable rather than by refusing after the click. */}
            <Button type="submit" size="lg" disabled={saving || !pending}>
              {saving ? 'Guardando…' : 'Guardar cambios'}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={saving}
              onClick={() => router.replace(organizationPath)}
            >
              Cancelar
            </Button>
          </SetupPanelActions>
        </form>
      </SetupPanelContent>
    </SetupPanel>
  )
}

function LoadingState() {
  return (
    <div data-organization-form-loading role="status" aria-live="polite">
      <Text color="muted">Cargando los datos de la organización…</Text>
    </div>
  )
}

const ORGANIZATION_UNKNOWN_ERROR =
  'No pudimos guardar el cambio. Conservamos el intento para que puedas reintentar.'

/**
 * The 409 is the one worth spelling out. It means someone else saved first, so
 * retrying would overwrite their edit with a stale copy — the only honest
 * instruction is to look again.
 */
function organizationEditError(error: StudioApiError): string {
  if (error.status === 409) {
    return 'Alguien más cambió estos datos mientras los editabas. Vuelve a abrir la pantalla para ver cómo quedaron.'
  }
  if (error.status === 403) return 'Tu rol ya no administra esta organización.'
  if (error.status === 404) return 'Esta organización ya no existe.'
  if (error.status === 422) {
    return 'Allfit One no aceptó esos datos. Revisa el nombre y vuelve a intentarlo.'
  }
  if (error.status === 428) {
    return 'Vuelve a abrir la pantalla para editarla con los datos actuales.'
  }
  if (error.status === 429) {
    return 'Ese cambio ya está en curso. Espera un momento y reintenta sin cambiar los datos.'
  }
  if (error.status === 503) {
    return 'La edición de la organización está pausada temporalmente. Reintenta más tarde.'
  }
  return ORGANIZATION_UNKNOWN_ERROR
}
