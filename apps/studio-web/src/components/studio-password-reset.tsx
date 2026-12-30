'use client'

import { Button, buttonVariants } from '@allfitone/react/components/button'
import { Field, FieldError, FieldLabel } from '@allfitone/react/components/field'
import { Input } from '@allfitone/react/components/input'
import { ForwardIcon, MailIcon } from '@allfitone/react/icons'
import Link from 'next/link'
import { useRef, useState, type FormEvent } from 'react'

import type { Dictionary } from '@/content'
import { signInPath, type Locale } from '@/lib/locale'

import { EMAIL_PATTERN, StudioAuthShell, studioAuth, type AuthProblem } from './studio-auth-shell'

/**
 * Asking for a password-recovery link (ADR-055, OP-IDN-079). The answer is the
 * same whether or not the address has an account (HU-STUDIO-003); the provider
 * sends the link and owns the page that sets the new password.
 */
export function StudioPasswordReset({ locale, copy }: { locale: Locale; copy: Dictionary }) {
  const signIn = copy.signIn
  const text = copy.passwordReset
  const emailRef = useRef<HTMLInputElement>(null)
  const [email, setEmail] = useState('')
  const [problem, setProblem] = useState<AuthProblem>(null)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const address = email.trim()
    if (!EMAIL_PATTERN.test(address)) {
      setProblem({ at: 'email', message: signIn.invalidEmail })
      emailRef.current?.focus()
      return
    }
    setProblem(null)
    setBusy(true)
    const outcome = await studioAuth.requestPasswordReset(address)
    setBusy(false)
    if (outcome === 'link-sent') {
      setSent(true)
      return
    }
    if (outcome === 'invalid') {
      setProblem({ at: 'email', message: signIn.invalidEmail })
      emailRef.current?.focus()
      return
    }
    setProblem({
      at: 'form',
      message: outcome === 'rate-limited' ? signIn.rateLimited : signIn.unavailable,
    })
  }

  return (
    <StudioAuthShell locale={locale} copy={copy} panel={text.panel} languageFixed={sent}>
      {sent ? (
        <div data-sign-in-done role="status">
          <span data-sign-in-badge aria-hidden="true">
            <MailIcon size="lg" decorative />
          </span>
          <h1 data-sign-in-title>{text.sentTitle}</h1>
          <p data-sign-in-sub>{text.sentBody}</p>
          <Link
            href={signInPath(locale)}
            data-slot="button"
            data-variant="outline"
            data-sign-in-google
            className={buttonVariants({ variant: 'outline', size: 'lg' })}
          >
            {text.back}
          </Link>
        </div>
      ) : (
        <>
          <h1 data-sign-in-title data-sign-in-rise="150">
            {text.title}
          </h1>
          <p data-sign-in-sub data-sign-in-rise="200">
            {text.lead}
          </p>
          <form noValidate onSubmit={submit} data-sign-in-form data-sign-in-rise="240">
            <Field data-invalid={problem?.at === 'email' || undefined}>
              <FieldLabel htmlFor="password-reset-email">{signIn.email}</FieldLabel>
              <Input
                ref={emailRef}
                id="password-reset-email"
                name="email"
                type="email"
                inputMode="email"
                autoComplete="username"
                spellCheck={false}
                maxLength={254}
                placeholder={signIn.emailPlaceholder}
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value)
                  setProblem(null)
                }}
                aria-invalid={problem?.at === 'email' || undefined}
                aria-describedby={
                  problem?.at === 'email' ? 'password-reset-email-error' : undefined
                }
              />
              {problem?.at === 'email' ? (
                <FieldError id="password-reset-email-error">{problem.message}</FieldError>
              ) : null}
            </Field>
            {problem?.at === 'form' ? <FieldError>{problem.message}</FieldError> : null}
            <Button type="submit" size="lg" disabled={busy} data-studio-action data-sign-in-cta>
              <span>{busy ? signIn.working : text.submit}</span>
              <span data-sign-in-cta-icon aria-hidden="true">
                <ForwardIcon decorative />
              </span>
            </Button>
          </form>
          <p data-sign-in-swap data-sign-in-rise="320">
            <Link href={signInPath(locale)}>{text.back}</Link>
          </p>
        </>
      )}
    </StudioAuthShell>
  )
}
