'use client'

/**
 * A gym's plans (OP-PAY-011) and subscribing to one (OP-PAY-012), prototype 102 (S3).
 *
 * Subscribing creates the subscription pending and the worker prepares the gateway's
 * payment page afterwards, so the page polls the same command until the page exists and
 * then sends the person there. If it takes too long, the return page keeps waiting.
 *
 * The plans name no gym, so its name comes from her relationships; without it the hero
 * says «your gym's plans». Choosing a plan opens its review (r1) before paying.
 */

import { Button } from '@allfitone/react/components/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@allfitone/react/components/card'
import { RadioGroup, RadioGroupItem } from '@allfitone/react/components/radio-group'
import { Spinner } from '@allfitone/react/components/spinner'
import { Text } from '@allfitone/react/components/text'
import { ErrorIcon, ExternalIcon, ForwardIcon, LockedIcon } from '@allfitone/react/icons'
import { useEffect, useState } from 'react'

import type { Dictionary } from '@/content'
import {
  afterValue,
  fill,
  money,
  PENDING_WINDOW_MS,
  plansPath,
  problemOf,
  renewalDay,
  returnPath,
  signInAgain,
  spaceAccount,
  SUBSCRIPTIONS_PATH,
  type PlanOffer,
} from '@/lib/account'
import type { Locale } from '@/lib/locale'
import type { SpaceProblem } from '@/lib/space-relay'

import { AccountShell } from './account-shell'
import { BlankPanel, EmblemCount, Kv, PhotoHero, Price, SectionHeader, StatusStage } from './stages'

type Copy = Dictionary['account']
type State =
  | { kind: 'loading' }
  | { kind: 'failed'; problem: SpaceProblem }
  | { kind: 'ready'; plans: PlanOffer[] }

const POLL_MS = 2_000
const POLL_TRIES = 30

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export function GymPlans({
  locale,
  organizationId,
  copy,
}: {
  locale: Locale
  organizationId: string
  copy: Copy
}) {
  const text = copy.plans
  const [state, setState] = useState<State>({ kind: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [chosen, setChosen] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [gym, setGym] = useState<string | null>(null)
  // When the review opened: later charges fall on that day.
  const [reviewAt, setReviewAt] = useState<number | null>(null)

  // Only a name: without it the page keeps its generic title.
  useEffect(() => {
    let live = true
    spaceAccount.gym(organizationId).then(
      (found) => {
        if (live) setGym(found.organizationName)
      },
      () => undefined,
    )
    return () => {
      live = false
    }
  }, [organizationId])

  useEffect(() => {
    let live = true
    spaceAccount.plans(organizationId).then(
      (plans) => {
        if (!live) return
        setState({ kind: 'ready', plans })
        setChosen((current) => current ?? plans[0]?.planVersionId ?? null)
      },
      (failure: unknown) => {
        if (!live) return
        const { problem } = problemOf(failure)
        if (problem === 'signed-out') signInAgain(locale)
        else setState({ kind: 'failed', problem })
      },
    )
    return () => {
      live = false
    }
  }, [organizationId, attempt, locale])

  const crumbs = [
    { label: copy.subscriptions.crumb, href: `/${locale}${SUBSCRIPTIONS_PATH}` },
    { label: gym ?? text.crumb },
  ]

  if (state.kind === 'loading') {
    return (
      <AccountShell locale={locale} copy={copy.shell} crumbs={crumbs}>
        <h1 className="sr-only">{text.title}</h1>
        <Spinner label={text.loading} />
      </AccountShell>
    )
  }

  if (state.kind === 'failed') {
    const missing = state.problem === 'not-found'
    const words = missing ? text.missing : text.error
    return (
      <AccountShell locale={locale} copy={copy.shell} crumbs={crumbs}>
        <BlankPanel
          tone={missing ? undefined : 'warning'}
          word={words.word}
          eyebrow={words.eyebrow}
          icon={missing ? <LockedIcon decorative /> : <ErrorIcon decorative />}
          title={words.title}
          titleAs="h1"
          text={words.text}
          actions={
            missing ? undefined : (
              <Button
                variant="outline"
                onClick={() => {
                  setState({ kind: 'loading' })
                  setAttempt((current) => current + 1)
                }}
              >
                {copy.common.retry}
              </Button>
            )
          }
        />
      </AccountShell>
    )
  }

  const { plans } = state
  if (plans.length === 0) {
    return (
      <AccountShell locale={locale} copy={copy.shell} crumbs={crumbs}>
        <BlankPanel
          word={text.none.word}
          eyebrow={text.none.eyebrow}
          icon={<LockedIcon decorative />}
          title={text.none.title}
          titleAs="h1"
          text={text.none.text}
        />
      </AccountShell>
    )
  }

  const plan = plans.find((offer) => offer.planVersionId === chosen) ?? plans[0]
  const cheapest = plans.reduce((low, offer) => (offer.amountMinor < low.amountMinor ? offer : low))
  const perOf = (offer: PlanOffer) =>
    fill(copy.common.per[offer.billingPeriod], {
      price: money(offer.amountMinor, offer.currencyCode, locale),
    })

  async function continueToPay(offer: PlanOffer) {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      let checkout = await spaceAccount.subscribe(offer.planVersionId)
      for (let tries = 0; !checkout.checkoutUrl && checkout.status === 'pending'; tries += 1) {
        if (tries >= POLL_TRIES) break
        await wait(POLL_MS)
        checkout = await spaceAccount.checkout(checkout.subscriptionId)
      }
      if (checkout.checkoutUrl && checkout.status === 'pending') {
        window.location.assign(checkout.checkoutUrl)
        return
      }
      window.location.assign(`/${locale}${returnPath(checkout.subscriptionId)}`)
    } catch (failure) {
      const { problem } = problemOf(failure)
      if (problem === 'signed-out') {
        signInAgain(locale)
        return
      }
      setBusy(false)
      setError(
        problem === 'conflict'
          ? text.conflict
          : problem === 'rate-limited'
            ? text.rateLimited
            : text.subscribeFailed,
      )
    }
  }

  if (reviewAt !== null && plan) {
    const words = text.review
    const gymName = gym ?? text.title
    return (
      <AccountShell
        locale={locale}
        copy={copy.shell}
        crumbs={[
          crumbs[0],
          {
            label: gym ?? text.crumb,
            href: `/${locale}${plansPath(organizationId)}`,
            // The review is a step of the plans page: going back is leaving the step.
            onSelect: () => {
              setError(null)
              setReviewAt(null)
            },
          },
          { label: words.crumb },
        ].filter((crumb) => crumb !== undefined)}
      >
        <StatusStage
          eyebrow={words.eyebrow}
          title={gymName}
          titleAs="h1"
          state={fill(words.plan, { plan: plan.planName })}
          stateVariant="outline"
          price={money(plan.amountMinor, plan.currencyCode, locale)}
          per={afterValue(copy.common.currencyPer[plan.billingPeriod], 'price')}
          emblem={
            <EmblemCount
              value={String(PENDING_WINDOW_MS / 3_600_000)}
              unit={afterValue(words.hours, 'count')}
            />
          }
          actions={
            <>
              <Button
                disabled={busy}
                onClick={() => {
                  void continueToPay(plan)
                }}
              >
                {busy ? text.working : words.pay}
                <ExternalIcon decorative />
              </Button>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setError(null)
                  setReviewAt(null)
                }}
              >
                {words.change}
              </Button>
            </>
          }
          strip={[
            { term: words.first, value: words.firstValue },
            {
              term: words.next,
              value: fill(words.nextValue[plan.billingPeriod], {
                day: renewalDay(reviewAt, plan.billingPeriod, locale),
              }),
            },
            { term: words.paysWith, value: words.paysWithValue },
            { term: words.includes, value: words.includesValue },
          ]}
        />
        <div role="alert">
          {error ? (
            <Text as="p" role="body" size="sm" color="danger">
              {error}
            </Text>
          ) : null}
        </div>
        <Card>
          <CardHeader>
            <CardTitle>{copy.payment.stepsTitle}</CardTitle>
            <CardDescription>{copy.payment.stepsLead}</CardDescription>
          </CardHeader>
          <CardContent>
            <Kv rows={copy.payment.steps} />
          </CardContent>
        </Card>
      </AccountShell>
    )
  }

  return (
    <AccountShell locale={locale} copy={copy.shell} crumbs={crumbs}>
      <PhotoHero
        photo="pull-up"
        tone="short"
        eyebrow={text.eyebrow}
        title={gym ?? text.title}
        titleAs="h1"
        strip={[
          {
            term: text.available,
            value: fill(text.availableValue, { count: String(plans.length) }),
          },
          { term: text.from, value: perOf(cheapest) },
          { term: text.price, value: text.priceValue },
          { term: text.charge, value: text.chargeValue },
        ]}
      />
      <section data-sec aria-labelledby="plans-choose">
        <SectionHeader id="plans-choose" title={text.choose} lead={text.chooseLead} />
        <RadioGroup
          value={plan?.planVersionId ?? null}
          onValueChange={(value: unknown) => {
            if (typeof value === 'string') setChosen(value)
          }}
          aria-label={text.group}
          data-plans
        >
          {plans.map((offer) => (
            <label key={offer.planVersionId} data-plan>
              <Card>
                <CardContent>
                  <div data-plan-top>
                    <div data-grow>
                      <Text role="heading" size="xl">
                        {offer.planName}
                      </Text>
                      <Text role="body" size="sm" color="secondary">
                        {copy.common.periodNote[offer.billingPeriod]}
                      </Text>
                    </div>
                    <RadioGroupItem value={offer.planVersionId} aria-label={offer.planName} />
                  </div>
                  <Price
                    price={money(offer.amountMinor, offer.currencyCode, locale)}
                    per={afterValue(copy.common.per[offer.billingPeriod], 'price')}
                    size="5xl"
                  />
                </CardContent>
              </Card>
            </label>
          ))}
        </RadioGroup>
      </section>
      {plan ? (
        <Card size="sm">
          <CardContent>
            <div data-row>
              <div data-grow>
                <Text role="control" size="md">
                  {fill(text.summary, { plan: plan.planName, price: perOf(plan) })}
                </Text>
                <Text role="body" size="sm" color="secondary">
                  {text.summaryNote[plan.billingPeriod]}
                </Text>
              </div>
              <Button
                disabled={busy}
                onClick={() => {
                  setError(null)
                  setReviewAt(Date.now())
                  window.scrollTo({ top: 0 })
                }}
              >
                {text.continue}
                <ForwardIcon decorative />
              </Button>
            </div>
            <div role="alert">
              {error ? (
                <Text as="p" role="body" size="sm" color="danger">
                  {error}
                </Text>
              ) : null}
            </div>
          </CardContent>
        </Card>
      ) : null}
    </AccountShell>
  )
}
