'use client'

/**
 * Signing in to the Space account web (ADR-056): email and password of the person's
 * Allfit Space account, sent to this app's server, which keeps the tokens sealed in
 * an HttpOnly cookie. The screen never sees a token.
 *
 * The frame is Studio's approved way-in screen (ADR-055, prototype 80), duplicated on
 * purpose rather than shared: the two apps may not import each other, and Space's
 * panel already says different things. Accounts and passwords are made in the app.
 *
 * Every refused credential reads the same, so the screen never reveals who has an account.
 */

import { ProductLockup } from '@allfitone/react/brand'
import { Button } from '@allfitone/react/components/button'
import { Field, FieldError, FieldLabel } from '@allfitone/react/components/field'
import { Input } from '@allfitone/react/components/input'
import { ForwardIcon } from '@allfitone/react/icons'
import Link from 'next/link'
import { useRef, useState, type FormEvent } from 'react'

import type { Dictionary } from '@/content'
import { problemOf, safeNext, SIGN_IN_PATH, spaceAccount, SUBSCRIPTIONS_PATH } from '@/lib/account'
import { LOCALES, type Locale } from '@/lib/locale'

// The shape the API accepts, so the screen never sends an address it refuses.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const HOST = 'space.allfit.one'

type Copy = Dictionary['account']['signIn']
type Problem = { at: 'email' | 'password' | 'form'; message: string } | null

export function SpaceSignIn({ locale, copy }: { locale: Locale; copy: Copy }) {
  const emailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [problem, setProblem] = useState<Problem>(null)
  const [busy, setBusy] = useState(false)
  const [lead, product] = copy.lead.split('{product}')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const address = email.trim()
    if (!EMAIL_PATTERN.test(address)) {
      setProblem({ at: 'email', message: copy.invalidEmail })
      emailRef.current?.focus()
      return
    }
    if (!password) {
      setProblem({ at: 'password', message: copy.missingPassword })
      passwordRef.current?.focus()
      return
    }
    setProblem(null)
    setBusy(true)
    try {
      await spaceAccount.signIn(address, password)
      const next = safeNext(new URLSearchParams(window.location.search).get('next'))
      window.location.assign(next ?? `/${locale}${SUBSCRIPTIONS_PATH}`)
    } catch (error) {
      setBusy(false)
      const { problem: word } = problemOf(error)
      // A 400 reads as a refused credential: the shape was already checked here.
      const message =
        word === 'rate-limited'
          ? copy.rateLimited
          : word === 'invalid-credentials' || word === 'invalid-request'
            ? copy.wrongCredentials
            : copy.unavailable
      setProblem({ at: 'form', message })
    }
  }

  return (
    <div data-studio-sign-in data-afo-theme="dark">
      <div data-sign-in-bezel>
        <main id="content" data-sign-in-shell>
          <section data-sign-in-panel data-afo-theme="dark" aria-labelledby="sign-in-panel-title">
            <Windows copy={copy.window} />
            <div data-sign-in-rise="0">
              <ProductLockup product="space" surface="dark" title={copy.product} height={26} />
            </div>
            <p data-sign-in-pill data-sign-in-rise="100">
              {copy.pill}
            </p>
            <h2 id="sign-in-panel-title" data-sign-in-rise="180">
              {copy.panelTitle}
            </h2>
            <p data-sign-in-lead data-sign-in-rise="260">
              {copy.panelLead}
            </p>
            <ol data-sign-in-steps data-sign-in-rise="350">
              {copy.steps.map((step, index) => (
                <li key={step} data-current={index === 0 ? 'true' : undefined}>
                  <span aria-hidden="true">{index + 1}</span>
                  {step}
                </li>
              ))}
            </ol>
          </section>

          <section data-sign-in-form-side>
            <nav data-sign-in-lang aria-label={copy.language}>
              {LOCALES.map((option) => (
                <Link
                  key={option}
                  href={`/${option}${SIGN_IN_PATH}`}
                  hrefLang={option}
                  lang={option}
                  aria-current={option === locale ? 'page' : undefined}
                >
                  {option.toUpperCase()}
                </Link>
              ))}
            </nav>
            <div data-sign-in-form-column>
              <h1 data-sign-in-title data-sign-in-rise="150">
                {copy.title}
              </h1>
              <p data-sign-in-sub>
                {lead}
                <strong>{copy.product}</strong>
                {product}
              </p>
              <form
                noValidate
                onSubmit={(event) => void submit(event)}
                data-sign-in-form
                data-sign-in-rise="240"
              >
                <Field data-invalid={problem?.at === 'email' || undefined}>
                  <FieldLabel htmlFor="sign-in-email">{copy.email}</FieldLabel>
                  <Input
                    ref={emailRef}
                    id="sign-in-email"
                    name="email"
                    type="email"
                    inputMode="email"
                    autoComplete="username"
                    spellCheck={false}
                    maxLength={254}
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
                <Field data-invalid={problem?.at === 'password' || undefined}>
                  <FieldLabel htmlFor="sign-in-password">{copy.password}</FieldLabel>
                  <Input
                    ref={passwordRef}
                    id="sign-in-password"
                    name="password"
                    type="password"
                    autoComplete="current-password"
                    maxLength={256}
                    value={password}
                    onChange={(event) => {
                      setPassword(event.target.value)
                      setProblem(null)
                    }}
                    aria-invalid={problem?.at === 'password' || problem?.at === 'form' || undefined}
                    aria-describedby={
                      problem?.at === 'password' ? 'sign-in-password-error' : undefined
                    }
                  />
                  {problem?.at === 'password' ? (
                    <FieldError id="sign-in-password-error">{problem.message}</FieldError>
                  ) : null}
                </Field>
                {problem?.at === 'form' ? (
                  <FieldError role="alert">{problem.message}</FieldError>
                ) : null}
                <Button type="submit" size="lg" disabled={busy} data-sign-in-cta>
                  <span>{busy ? copy.working : copy.submit}</span>
                  <span data-sign-in-cta-icon aria-hidden="true">
                    <ForwardIcon decorative />
                  </span>
                </Button>
              </form>
              <p data-sign-in-swap data-sign-in-rise="380">
                {copy.noAccount} <Link href={`/${locale}`}>{copy.inApp}</Link>
              </p>
            </div>
          </section>
        </main>
      </div>
    </div>
  )
}

/** A drawing of the account web with sample data. Never live, never announced. */
function Windows({ copy }: { copy: Copy['window'] }) {
  const windows = [
    {
      kind: 'home',
      crumb: copy.crumb,
      heading: copy.heading,
      rows: [
        { name: copy.plan, note: copy.planNote, value: copy.amount },
        { name: copy.charge, note: copy.chargeNote, value: copy.amount },
      ],
    },
    {
      kind: 'client',
      crumb: copy.profileCrumb,
      heading: copy.profileHeading,
      rows: [
        { name: copy.email, note: copy.emailNote, value: '✓' },
        { name: copy.password, note: copy.passwordNote, value: '·' },
      ],
    },
  ] as const
  return windows.map((window) => (
    <div key={window.kind} data-sign-in-window={window.kind} aria-hidden="true">
      <div data-window-bar>
        <i />
        <i />
        <i />
        <span>{HOST}</span>
      </div>
      <div data-window-app data-solo>
        <div data-window-main>
          <div data-window-crumb>{window.crumb}</div>
          <div data-window-heading>{window.heading}</div>
          {window.rows.map((row) => (
            <div key={row.name} data-window-plan>
              {row.name}
              <small>{row.note}</small>
              <b>{row.value}</b>
            </div>
          ))}
        </div>
      </div>
    </div>
  ))
}
