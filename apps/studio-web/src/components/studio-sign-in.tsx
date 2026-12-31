'use client'

import { Button } from '@allfitone/react/components/button'
import { Field, FieldError, FieldLabel } from '@allfitone/react/components/field'
import { Input } from '@allfitone/react/components/input'
import { ForwardIcon } from '@allfitone/react/icons'
import Link from 'next/link'
import { useRef, useState, type FormEvent } from 'react'

import type { Dictionary } from '@/content'
import { passwordResetPath, signUpPath, type Locale } from '@/lib/locale'

import { SessionEndReason } from './session-notice'
import {
  EMAIL_PATTERN,
  enterWorkspace,
  StudioAuthShell,
  StudioGoogleLink,
  studioAuth,
  type AuthProblem,
} from './studio-auth-shell'
import { StudioPasswordField } from './studio-password-field'

/**
 * Studio's sign-in screen (ADR-055, OP-IDN-076): email and password on Studio's
 * own form, Google beside it, and the ways to create an account or recover a
 * password. The API sets the session cookie; the screen never sees a token.
 *
 * Every refused credential reads the same, whether the address has no account,
 * the password is wrong or the account is not verified (HU-STUDIO-001, criterion 2).
 */
export function StudioSignIn({ locale, copy }: { locale: Locale; copy: Dictionary }) {
  const text = copy.signIn
  const emailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [problem, setProblem] = useState<AuthProblem>(null)
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const address = email.trim()
    if (!EMAIL_PATTERN.test(address)) {
      setProblem({ at: 'email', message: text.invalidEmail })
      emailRef.current?.focus()
      return
    }
    if (!password) {
      setProblem({ at: 'password', message: text.missingPassword })
      passwordRef.current?.focus()
      return
    }
    setProblem(null)
    setBusy(true)
    const outcome = await studioAuth.signIn(address, password)
    if (outcome === 'signed-in') {
      enterWorkspace()
      return
    }
    setBusy(false)
    // A 400 reads as a refused credential: the shape was already checked here.
    const message =
      outcome === 'rate-limited'
        ? text.rateLimited
        : outcome === 'unavailable'
          ? text.unavailable
          : text.wrongCredentials
    setProblem({ at: 'form', message })
  }

  return (
    <StudioAuthShell locale={locale} copy={copy} panel={text.panel}>
      <h1 data-sign-in-title data-sign-in-rise="150">
        {text.title}
      </h1>
      <SessionEndReason copy={copy} />
      <form noValidate onSubmit={submit} data-sign-in-form data-sign-in-rise="240">
        <Field data-invalid={problem?.at === 'email' || undefined}>
          <FieldLabel htmlFor="sign-in-email">{text.email}</FieldLabel>
          <Input
            ref={emailRef}
            id="sign-in-email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="username"
            spellCheck={false}
            maxLength={254}
            placeholder={text.emailPlaceholder}
            value={email}
            onChange={(event) => {
              setEmail(event.target.value)
              setProblem(null)
            }}
            aria-invalid={problem?.at === 'email' || undefined}
            aria-describedby={problem?.at === 'email' ? 'sign-in-email-error' : undefined}
          />
          {problem?.at === 'email' ? (
            <FieldError id="sign-in-email-error">{problem.message}</FieldError>
          ) : null}
        </Field>
        <StudioPasswordField
          id="sign-in-password"
          label={text.password}
          showLabel={text.showPassword}
          hideLabel={text.hidePassword}
          value={password}
          onValueChange={(value) => {
            setPassword(value)
            setProblem(null)
          }}
          autoComplete="current-password"
          inputRef={passwordRef}
          error={problem?.at === 'password' ? problem.message : undefined}
          aside={
            <Link href={passwordResetPath(locale)} data-sign-in-forgot>
              {text.forgot}
            </Link>
          }
        />
        {problem?.at === 'form' ? <FieldError>{problem.message}</FieldError> : null}
        <Button type="submit" size="lg" disabled={busy} data-studio-action data-sign-in-cta>
          <span>{busy ? text.working : text.submit}</span>
          <span data-sign-in-cta-icon aria-hidden="true">
            <ForwardIcon decorative />
          </span>
        </Button>
      </form>
      <StudioGoogleLink copy={copy} />
      <p data-sign-in-swap data-sign-in-rise="380">
        {text.noAccount} <Link href={signUpPath(locale)}>{text.createAccount}</Link>
      </p>
    </StudioAuthShell>
  )
}
