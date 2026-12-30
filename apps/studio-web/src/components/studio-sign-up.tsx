'use client'

import { Button } from '@allfitone/react/components/button'
import { CodeField } from '@allfitone/react/components/code-field'
import { Field, FieldError, FieldLabel } from '@allfitone/react/components/field'
import { Input } from '@allfitone/react/components/input'
import { ForwardIcon, MailIcon } from '@allfitone/react/icons'
import Link from 'next/link'
import { useRef, useState, type FormEvent } from 'react'

import type { Dictionary } from '@/content'
import { signInPath, type Locale } from '@/lib/locale'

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
 * Creating a Studio account (ADR-055, OP-IDN-077 and OP-IDN-078). The person
 * gives her own email and password, receives a six-digit code and, once it is
 * verified, enters with the session the API opens. Name, age and the legal
 * acceptances come afterwards, in the personal activation (HU-STUDIO-001, criterion 5).
 *
 * The API answers the same whether or not the address already has an account, so
 * this screen always moves on to the code.
 */

// The API's own policy, mirrored so the person sees what is missing before sending.
const PASSWORD_RULES = [
  (value: string) => /[a-z]/.test(value),
  (value: string) => /[A-Z]/.test(value),
  (value: string) => /[0-9]/.test(value),
  (value: string) => value.length >= 8,
]

export function StudioSignUp({ locale, copy }: { locale: Locale; copy: Dictionary }) {
  const signIn = copy.signIn
  const text = copy.signUp
  const emailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  const [step, setStep] = useState<'account' | 'code'>('account')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [problem, setProblem] = useState<AuthProblem>(null)
  const [busy, setBusy] = useState(false)

  const met = PASSWORD_RULES.map((rule) => rule(password))

  function common(outcome: 'invalid' | 'rate-limited' | 'unavailable'): string {
    return outcome === 'rate-limited' ? signIn.rateLimited : signIn.unavailable
  }

  async function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const address = email.trim()
    if (!EMAIL_PATTERN.test(address)) {
      setProblem({ at: 'email', message: signIn.invalidEmail })
      emailRef.current?.focus()
      return
    }
    if (!met.every(Boolean)) {
      setProblem({ at: 'password', message: text.weakPassword })
      passwordRef.current?.focus()
      return
    }
    setProblem(null)
    setBusy(true)
    const outcome = await studioAuth.register(address, password)
    setBusy(false)
    if (outcome === 'code-sent') {
      setCode('')
      setStep('code')
      return
    }
    if (outcome === 'weak-password') {
      setProblem({ at: 'password', message: text.weakPassword })
      passwordRef.current?.focus()
      return
    }
    if (outcome === 'invalid') {
      setProblem({ at: 'email', message: signIn.invalidEmail })
      emailRef.current?.focus()
      return
    }
    setProblem({ at: 'form', message: common(outcome) })
  }

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    if (code.length !== 6) {
      setProblem({ at: 'code', message: text.code.incomplete })
      return
    }
    setProblem(null)
    setBusy(true)
    const outcome = await studioAuth.verifyRegistration(email.trim(), password, code)
    if (outcome === 'signed-in') {
      enterWorkspace()
      return
    }
    setBusy(false)
    if (outcome === 'wrong-credentials' || outcome === 'invalid') {
      setProblem({ at: 'code', message: text.code.wrong })
      return
    }
    setProblem({ at: 'form', message: common(outcome) })
  }

  function changeEmail() {
    setProblem(null)
    setCode('')
    setStep('account')
  }

  if (step === 'code') {
    return (
      <StudioAuthShell
        locale={locale}
        copy={copy}
        panel={text.code.panel}
        firstStepDone
        languageFixed
      >
        <span data-sign-in-badge data-sign-in-rise="100" aria-hidden="true">
          <MailIcon size="lg" decorative />
        </span>
        <h1 data-sign-in-title data-sign-in-rise="150">
          {text.code.title}
        </h1>
        <p data-sign-in-sub data-sign-in-rise="200">
          {text.code.sentTo} <strong>{email.trim()}</strong>. {text.code.sentNote}
        </p>
        <form noValidate onSubmit={verify} data-sign-in-form data-sign-in-rise="240">
          <CodeField
            label={text.code.label}
            value={code}
            onValueChange={(value) => {
              setCode(value)
              setProblem(null)
            }}
            {...(problem?.at === 'code' ? { error: problem.message } : {})}
            autoFocus
          />
          {problem?.at === 'form' ? <FieldError>{problem.message}</FieldError> : null}
          <Button type="submit" size="lg" disabled={busy} data-studio-action data-sign-in-cta>
            <span>{busy ? signIn.working : text.code.submit}</span>
            <span data-sign-in-cta-icon aria-hidden="true">
              <ForwardIcon decorative />
            </span>
          </Button>
        </form>
        <p data-sign-in-swap data-sign-in-rise="320">
          <Button type="button" variant="link" onClick={changeEmail}>
            {text.code.changeEmail}
          </Button>
        </p>
      </StudioAuthShell>
    )
  }

  return (
    <StudioAuthShell locale={locale} copy={copy} panel={text.panel}>
      <h1 data-sign-in-title data-sign-in-rise="150">
        {text.title}
      </h1>
      <form noValidate onSubmit={register} data-sign-in-form data-sign-in-rise="240">
        <Field data-invalid={problem?.at === 'email' || undefined}>
          <FieldLabel htmlFor="sign-up-email">{signIn.email}</FieldLabel>
          <Input
            ref={emailRef}
            id="sign-up-email"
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
            aria-describedby={problem?.at === 'email' ? 'sign-up-email-error' : undefined}
          />
          {problem?.at === 'email' ? (
            <FieldError id="sign-up-email-error">{problem.message}</FieldError>
          ) : null}
        </Field>
        <StudioPasswordField
          id="sign-up-password"
          label={signIn.password}
          showLabel={signIn.showPassword}
          hideLabel={signIn.hidePassword}
          value={password}
          onValueChange={(value) => {
            setPassword(value)
            setProblem(null)
          }}
          autoComplete="new-password"
          inputRef={passwordRef}
          describedBy="sign-up-password-rule"
          error={problem?.at === 'password' ? problem.message : undefined}
        >
          <ul id="sign-up-password-rule" data-sign-in-rule aria-label={text.ruleLabel}>
            {text.rules.map((rule, index) => (
              <li key={rule} data-met={met[index] || undefined}>
                {rule}
              </li>
            ))}
          </ul>
        </StudioPasswordField>
        {problem?.at === 'form' ? <FieldError>{problem.message}</FieldError> : null}
        <Button type="submit" size="lg" disabled={busy} data-studio-action data-sign-in-cta>
          <span>{busy ? signIn.working : text.submit}</span>
          <span data-sign-in-cta-icon aria-hidden="true">
            <ForwardIcon decorative />
          </span>
        </Button>
      </form>
      <StudioGoogleLink copy={copy} />
      <p data-sign-in-swap data-sign-in-rise="380">
        {text.hasAccount} <Link href={signInPath(locale)}>{text.signIn}</Link>
      </p>
    </StudioAuthShell>
  )
}
