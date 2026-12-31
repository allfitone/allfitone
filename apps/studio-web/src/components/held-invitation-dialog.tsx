'use client'

import { Button } from '@allfitone/react/components/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@allfitone/react/components/dialog'
import { Field, FieldError, FieldGroup, FieldLabel } from '@allfitone/react/components/field'
import { Input } from '@allfitone/react/components/input'
import { useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'

import { useOrganizationContext } from './organization-context'
import { useStudioSessionMutation } from './studio-query-provider'
import { createCommandIntentManager } from '@/lib/command-intent'
import { newCommand, studioApi } from '@/lib/studio-api'
import { isStudioQuerySessionCancelled, studioQueryKeys } from '@/lib/studio-query'
import { firstInvitationError, leaveClientInvitation, setupFailure } from '@/lib/studio-setup'

/**
 * Leaves the first client's invitation ready while Allfit One reviews the space, or
 * corrects the address of the one already left: there is one, and the last one stays.
 */
export function HeldInvitationDialog({
  open,
  onOpenChange,
  replacing,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  replacing: boolean
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {replacing ? 'Cambia el correo de la invitación' : 'Invita a tu primer cliente'}
          </DialogTitle>
          <DialogDescription>
            {replacing
              ? 'La invitación saldrá a este correo y no al anterior.'
              : 'La invitación sale sola apenas tu espacio quede activo, y tu cliente decide qué te comparte.'}
          </DialogDescription>
        </DialogHeader>
        {/* Mounted with the dialog, so it opens empty every time. */}
        <HeldInvitationForm onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function HeldInvitationForm({ onDone }: { onDone: () => void }) {
  const queryClient = useQueryClient()
  const { current } = useOrganizationContext()
  const organizationId = current.organization_id
  const [contact, setContact] = useState('')
  const [wrong, setWrong] = useState<string>()
  const [failure, setFailure] = useState<string>()
  const [intent] = useState(() => createCommandIntentManager(newCommand))
  const mutation = useStudioSessionMutation({
    mutationFn: (address: string) =>
      leaveClientInvitation(studioApi, organizationId, address, (operation, payload) =>
        intent.commandFor({ operation, resourceId: organizationId, payload }),
      ),
  })

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (mutation.isPending) return
    const found = firstInvitationError(contact)
    setWrong(found)
    setFailure(undefined)
    if (found) return
    try {
      await mutation.mutateAsync(contact)
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: studioQueryKeys.organizationSetup(organizationId),
        }),
        // It goes out at once when the space was activated meanwhile, and today says so.
        queryClient.invalidateQueries({ queryKey: studioQueryKeys.today(organizationId) }),
      ])
      onDone()
    } catch (caught) {
      if (!isStudioQuerySessionCancelled(caught)) setFailure(setupFailure('invitation', caught))
    }
  }

  return (
    <form data-studio-form onSubmit={(event) => void submit(event)} noValidate>
      <FieldGroup>
        <Field data-invalid={Boolean(wrong)}>
          <FieldLabel htmlFor="held-invitation-email">Correo de tu cliente</FieldLabel>
          <Input
            id="held-invitation-email"
            type="email"
            autoComplete="off"
            maxLength={254}
            value={contact}
            onChange={(event) => {
              setContact(event.target.value)
              setWrong(undefined)
            }}
            aria-invalid={Boolean(wrong)}
            required
          />
          {wrong ? <FieldError>{wrong}</FieldError> : null}
        </Field>
      </FieldGroup>

      {failure ? <FieldError>{failure}</FieldError> : null}

      <DialogFooter>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? 'Guardando…' : 'Dejar lista la invitación'}
        </Button>
        <Button type="button" variant="ghost" disabled={mutation.isPending} onClick={onDone}>
          Cancelar
        </Button>
      </DialogFooter>
    </form>
  )
}
