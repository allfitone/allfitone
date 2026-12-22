'use client'

/**
 * Where the gateway sends the person back after paying (ADR-056), prototype 102 (v1-v3, x1).
 *
 * Only the gateway, read back by the worker, turns a subscription active, so the page polls
 * the subscribing command this session remembers until the status moves. A subscription
 * still pending after a while is shown as not confirmed yet, with the way to pay again.
 * A payment page that appears while the page was still preparing one is opened at once.
 *
 * The checkout answer carries no plan, amount or gym, so the stage shows none of them.
 */

import { buttonVariants } from '@allfitone/react/components/button'
import { Button } from '@allfitone/react/components/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@allfitone/react/components/card'
import { Spinner } from '@allfitone/react/components/spinner'
import {
  CheckIcon,
  ErrorIcon,
  ExternalIcon,
  ForwardIcon,
  LockedIcon,
  TimeIcon,
} from '@allfitone/react/icons'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'

import type { Dictionary } from '@/content'
import {
  problemOf,
  signInAgain,
  spaceAccount,
  SUBSCRIPTIONS_PATH,
  type Checkout,
} from '@/lib/account'
import type { Locale } from '@/lib/locale'
import type { SpaceProblem } from '@/lib/space-relay'

import { AccountShell } from './account-shell'
import { BlankPanel, Kv, StatusStage } from './stages'

type Copy = Dictionary['account']
type State =
  | { kind: 'checking' }
  | { kind: 'failed'; problem: SpaceProblem }
  | { kind: 'seen'; checkout: Checkout; late: boolean }

export const RETURN_POLL_MS = 3_000
// About two minutes: the gateway usually confirms well within that.
const RETURN_POLL_TRIES = 40

export function PaymentReturn({
  locale,
  subscriptionId,
  copy,
}: {
  locale: Locale
  subscriptionId: string
  copy: Copy
}) {
  const text = copy.payment
  const [state, setState] = useState<State>({ kind: 'checking' })
  const [attempt, setAttempt] = useState(0)
  const preparing = useRef(false)

  useEffect(() => {
    let live = true
    let timer: ReturnType<typeof setTimeout> | undefined

    async function poll(tries: number) {
      try {
        const checkout = await spaceAccount.checkout(subscriptionId)
        if (!live) return
        if (checkout.status === 'pending') {
          if (!checkout.checkoutUrl) preparing.current = true
          else if (preparing.current) {
            window.location.assign(checkout.checkoutUrl)
            return
          }
          const late = tries >= RETURN_POLL_TRIES
          setState({ kind: 'seen', checkout, late })
          if (!late) timer = setTimeout(() => void poll(tries + 1), RETURN_POLL_MS)
          return
        }
        setState({ kind: 'seen', checkout, late: false })
      } catch (failure) {
        if (!live) return
        const { problem } = problemOf(failure)
        if (problem === 'signed-out') signInAgain(locale)
        else setState({ kind: 'failed', problem })
      }
    }

    void poll(0)
    return () => {
      live = false
      if (timer) clearTimeout(timer)
    }
  }, [subscriptionId, attempt, locale])

  const mine = `/${locale}${SUBSCRIPTIONS_PATH}`
  const crumbs = [{ label: copy.subscriptions.crumb, href: mine }, { label: text.crumb }]
  const mineLink = (
    <Link href={mine} className={buttonVariants({})} data-slot="button">
      {text.mine}
      <ForwardIcon decorative />
    </Link>
  )
  const steps = (
    <Card>
      <CardHeader>
        <CardTitle>{text.stepsTitle}</CardTitle>
        <CardDescription>{text.stepsLead}</CardDescription>
      </CardHeader>
      <CardContent>
        <Kv rows={text.steps} />
      </CardContent>
    </Card>
  )

  let body
  let announce: string
  if (state.kind === 'failed') {
    const lost = state.problem === 'not-found'
    const words = lost ? text.lost : text.error
    announce = words.title
    body = (
      <BlankPanel
        tone={lost ? undefined : 'warning'}
        word={words.word}
        eyebrow={words.eyebrow}
        icon={lost ? <LockedIcon decorative /> : <ErrorIcon decorative />}
        title={words.title}
        titleAs="h1"
        text={words.text}
        actions={
          lost ? (
            mineLink
          ) : (
            <Button
              variant="outline"
              onClick={() => {
                setState({ kind: 'checking' })
                setAttempt((current) => current + 1)
              }}
            >
              {copy.common.retry}
            </Button>
          )
        }
      />
    )
  } else if (state.kind === 'checking' || (state.checkout.status === 'pending' && !state.late)) {
    const words =
      state.kind === 'seen' && state.checkout.checkoutUrl === null ? text.preparing : text.wait
    announce = words.title
    body = (
      <>
        <StatusStage
          eyebrow={words.eyebrow}
          title={words.title}
          titleAs="h1"
          state={words.state}
          stateVariant="warning"
          emblem={<Spinner label={text.spinner} />}
          spin
          text={words.text}
        />
        {steps}
      </>
    )
  } else if (state.checkout.status === 'pending') {
    const url = state.checkout.checkoutUrl
    announce = text.late.title
    body = (
      <StatusStage
        tone="warning"
        eyebrow={text.late.eyebrow}
        title={text.late.title}
        titleAs="h1"
        state={text.late.state}
        stateVariant="warning"
        emblem={<TimeIcon decorative />}
        text={text.late.text}
        actions={
          <>
            {url ? (
              <a href={url} className={buttonVariants({})} data-slot="button">
                {text.late.retry}
                <ExternalIcon decorative />
              </a>
            ) : null}
            <Link href={mine} className={buttonVariants({ variant: 'outline' })} data-slot="button">
              {text.mine}
            </Link>
          </>
        }
      />
    )
  } else if (state.checkout.status === 'active') {
    announce = text.ok.title
    body = (
      <StatusStage
        eyebrow={text.ok.eyebrow}
        title={text.ok.title}
        titleAs="h1"
        state={text.ok.state}
        emblem={<CheckIcon decorative />}
        text={text.ok.text}
        actions={mineLink}
      />
    )
  } else {
    // Expired, ended or suspended: nothing more happens on this page.
    const words = state.checkout.status === 'expired' ? text.expired : text.ended
    announce = words.title
    body = (
      <StatusStage
        tone="muted"
        eyebrow={words.eyebrow}
        title={words.title}
        titleAs="h1"
        state={words.state}
        stateVariant="outline"
        emblem={<TimeIcon decorative />}
        text={words.text}
        actions={mineLink}
      />
    )
  }

  return (
    <AccountShell locale={locale} copy={copy.shell} crumbs={crumbs}>
      <p role="status" className="sr-only">
        {announce}
      </p>
      {body}
    </AccountShell>
  )
}
