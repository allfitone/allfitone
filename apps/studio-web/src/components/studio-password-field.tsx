'use client'

import { Field, FieldError, FieldLabel } from '@allfitone/react/components/field'
import { IconButton } from '@allfitone/react/components/icon-button'
import { Input } from '@allfitone/react/components/input'
import { ConcealIcon, RevealIcon } from '@allfitone/react/icons'
import { useState, type ReactNode, type Ref } from 'react'

/**
 * A password with a control that shows or hides it. The control draws what
 * pressing it will do, and its name says the same, so it needs no pressed state.
 * The value is never trimmed: a space is part of a password.
 */
export function StudioPasswordField({
  id,
  label,
  showLabel,
  hideLabel,
  value,
  onValueChange,
  autoComplete,
  error,
  describedBy,
  aside,
  children,
  inputRef,
}: {
  id: string
  label: string
  showLabel: string
  hideLabel: string
  value: string
  onValueChange: (value: string) => void
  autoComplete: 'current-password' | 'new-password'
  error?: string | undefined
  describedBy?: string | undefined
  aside?: ReactNode
  children?: ReactNode
  inputRef?: Ref<HTMLInputElement> | undefined
}) {
  const [shown, setShown] = useState(false)
  const errorId = `${id}-error`
  const description = [describedBy, error ? errorId : undefined].filter(Boolean).join(' ')

  return (
    <Field data-invalid={error ? true : undefined}>
      <div data-sign-in-label-row>
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        {aside}
      </div>
      <div data-sign-in-password>
        <Input
          data-sign-in-secret
          ref={inputRef}
          id={id}
          name="password"
          type={shown ? 'text' : 'password'}
          autoComplete={autoComplete}
          spellCheck={false}
          maxLength={256}
          value={value}
          onChange={(event) => onValueChange(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={description || undefined}
        />
        <IconButton
          data-sign-in-reveal
          type="button"
          variant="ghost"
          size="icon"
          aria-label={shown ? hideLabel : showLabel}
          aria-controls={id}
          onClick={() => setShown((current) => !current)}
        >
          {shown ? <ConcealIcon decorative /> : <RevealIcon decorative />}
        </IconButton>
      </div>
      {children}
      {error ? <FieldError id={errorId}>{error}</FieldError> : null}
    </Field>
  )
}
