'use client'

/**
 * What the person pays (OP-PAY-013), the charges of each plan (OP-PAY-014) and cancelling
 * one (OP-PAY-015), prototype 102 (S1, S8, p2, c1, c2, n1, n3).
 *
 * A subscription is paused when the gym's suspension is in force (`blocked_since`), which
 * is the only thing that says access is paused. Ended subscriptions are not listed by the
 * API, so «cancelled» is only what this page just cancelled.
 *
 * Not here, because the API has no operation for them: changing plan, catching up a paused
 * payment, and reopening the payment page of a plan chosen in another browser.
 */

import { Alert, AlertDescription, AlertTitle } from '@allfitone/react/components/alert'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@allfitone/react/components/alert-dialog'
import { Badge } from '@allfitone/react/components/badge'
import { Button, buttonVariants } from '@allfitone/react/components/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@allfitone/react/components/card'
import { Spinner } from '@allfitone/react/components/spinner'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@allfitone/react/components/table'
import { Text } from '@allfitone/react/components/text'
import { TickRing } from '@allfitone/react/components/tick-ring'
import {
  BusinessIcon,
  CheckIcon,
  ErrorIcon,
  ExternalIcon,
  ForwardIcon,
  WarningIcon,
} from '@allfitone/react/icons'
import Link from 'next/link'
import { useEffect, useState, type ReactNode } from 'react'

import type { Dictionary } from '@/content'
import {
  afterValue,
  calendarDate,
  daysUntil,
  fill,
  hoursLeft,
  instantDate,
  instantTime,
  money,
  pendingDeadline,
  plansPath,
  problemOf,
  signInAgain,
  spaceAccount,
  type Payment,
  type Subscription,
} from '@/lib/account'
import type { Locale } from '@/lib/locale'

import { AccountShell, type ShellGym } from './account-shell'
import { BlankPanel, Kv, PageHeader, PhotoHero, SectionHeader } from './stages'

type Copy = Dictionary['account']
type Shown = Subscription & { cancelledAt?: string }
type Look = 'active' | 'pending' | 'paused' | 'cancelled'
type State =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'ready'; subscriptions: Shown[]; payments: Payment[] | null }

function lookOf(subscription: Shown): Look {
  if (subscription.status === 'ended' || subscription.status === 'expired') return 'cancelled'
  if (subscription.status === 'pending') return 'pending'
  if (subscription.status === 'suspended' || subscription.blockedSince) return 'paused'
  return 'active'
}

const PERIOD_DAYS = { month: 30, year: 365 } as const

// The pause starts when access was blocked, else when the gym suspended; never the start date.
function pausedSinceRow(item: Subscription, term: string, locale: Locale) {
  const since = item.blockedSince ?? item.suspendedAt
  return since ? [{ term, value: instantDate(since, locale) }] : []
}

export function Subscriptions({ locale, copy }: { locale: Locale; copy: Copy }) {
  const text = copy.subscriptions
  const [state, setState] = useState<State>({ kind: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [target, setTarget] = useState<Shown | null>(null)
  const [cancelling, setCancelling] = useState(false)
  const [cancelError, setCancelError] = useState<string | null>(null)
  const [finishError, setFinishError] = useState<string | null>(null)
  const [now] = useState(() => Date.now())
  const [name, setName] = useState<string | null>(null)

  // The greeting is a nicety: without her name it simply says hello.
  useEffect(() => {
    let live = true
    spaceAccount.identity().then(
      (identity) => {
        if (live) setName(identity.givenName)
      },
      () => undefined,
    )
    return () => {
      live = false
    }
  }, [])

  const greeting = name ? fill(text.greeting, { name }) : text.greetingNoName

  useEffect(() => {
    let live = true
    async function load() {
      try {
        const subscriptions = await spaceAccount.subscriptions()
        let payments: Payment[] | null
        try {
          const pages = await Promise.all(
            subscriptions.map((item) => spaceAccount.payments(item.subscriptionId)),
          )
          payments = pages.flat().sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
        } catch {
          payments = null
        }
        if (live) setState({ kind: 'ready', subscriptions, payments })
      } catch (failure) {
        if (!live) return
        if (problemOf(failure).problem === 'signed-out') signInAgain(locale)
        else setState({ kind: 'failed' })
      }
    }
    void load()
    return () => {
      live = false
    }
  }, [attempt, locale])

  const crumbs = [{ label: text.crumb }]

  if (state.kind !== 'ready') {
    return (
      <AccountShell locale={locale} copy={copy.shell} crumbs={crumbs}>
        <PageHeader title={greeting} lead={text.lead} />
        {state.kind === 'loading' ? (
          <Spinner label={text.loading} />
        ) : (
          <BlankPanel
            tone="warning"
            word={text.error.word}
            eyebrow={text.error.eyebrow}
            icon={<ErrorIcon decorative />}
            title={text.error.title}
            text={text.error.text}
            actions={
              <Button
                variant="outline"
                onClick={() => {
                  setState({ kind: 'loading' })
                  setAttempt((current) => current + 1)
                }}
              >
                {copy.common.retry}
              </Button>
            }
          />
        )}
      </AccountShell>
    )
  }

  const { subscriptions, payments } = state
  const gyms: ShellGym[] = subscriptions.map((item) => {
    const look = lookOf(item)
    return {
      id: item.subscriptionId,
      name: item.organizationName,
      tone: look === 'active' ? 'success' : look === 'cancelled' ? 'none' : 'warning',
      status: text.status[look],
    }
  })
  const price = (item: Subscription) => money(item.amountMinor, item.currencyCode, locale)
  const per = (item: Subscription) =>
    afterValue(copy.common.currencyPer[item.billingPeriod], 'price')

  async function confirmCancel() {
    if (!target || cancelling) return
    setCancelling(true)
    setCancelError(null)
    try {
      const status = await spaceAccount.cancel(target.subscriptionId)
      const cancelledAt = new Date().toISOString()
      setState((current) =>
        current.kind === 'ready'
          ? {
              ...current,
              subscriptions: current.subscriptions.map((item) =>
                item.subscriptionId === target.subscriptionId
                  ? { ...item, status, cancelledAt }
                  : item,
              ),
            }
          : current,
      )
      setTarget(null)
    } catch (failure) {
      if (problemOf(failure).problem === 'signed-out') {
        signInAgain(locale)
        return
      }
      setCancelError(text.dialog.failed)
    } finally {
      setCancelling(false)
    }
  }

  async function finishPaying(item: Subscription) {
    setFinishError(null)
    try {
      const checkout = await spaceAccount.checkout(item.subscriptionId)
      if (checkout.checkoutUrl) {
        window.location.assign(checkout.checkoutUrl)
        return
      }
      setFinishError(text.actions.finishFailed)
    } catch (failure) {
      if (problemOf(failure).problem === 'signed-out') signInAgain(locale)
      else setFinishError(text.actions.finishFailed)
    }
  }

  const cancelButton = (item: Shown, label: string) => (
    <Button
      variant="outline"
      onClick={() => {
        setCancelError(null)
        setTarget(item)
      }}
    >
      {label}
    </Button>
  )

  function block(item: Shown): ReactNode {
    const look = lookOf(item)
    const id = `subscription-${item.subscriptionId}`
    const planRow = { term: text.strip.plan, value: item.planName }
    const charged = { term: text.strip.charged, value: copy.common.charged[item.billingPeriod] }
    const common = {
      id,
      title: item.organizationName,
      eyebrow: text.eyebrow[look],
      state: text.status[look],
      price: price(item),
      per: per(item),
    }

    if (look === 'cancelled') {
      return (
        <PhotoHero
          key={id}
          {...common}
          stateVariant="outline"
          actions={
            <Link
              href={`/${locale}${plansPath(item.organizationId)}`}
              className={buttonVariants({})}
              data-slot="button"
            >
              {text.actions.resubscribe}
              <ForwardIcon decorative />
            </Link>
          }
          strip={[
            planRow,
            {
              term: text.strip.cancelledOn,
              value: instantDate(item.cancelledAt ?? new Date(now).toISOString(), locale),
            },
            { term: text.strip.moreCharges, value: text.strip.moreChargesValue },
          ]}
        />
      )
    }

    if (look === 'pending') {
      const deadline = instantTime(pendingDeadline(item.startedAt), locale)
      const hours = hoursLeft(item.startedAt, now)
      return (
        <div key={id} data-sec>
          <Alert variant="warning" icon={<WarningIcon decorative />}>
            <AlertTitle>{fill(text.pendingAlert, { gym: item.organizationName })}</AlertTitle>
            <AlertDescription>{fill(text.pendingAlertText, { deadline })}</AlertDescription>
          </Alert>
          <PhotoHero
            {...common}
            tone="warning"
            stateVariant="warning"
            actions={
              <>
                <Button onClick={() => void finishPaying(item)}>
                  {text.actions.finish}
                  <ExternalIcon decorative />
                </Button>
                {cancelButton(item, text.actions.cancelPending)}
              </>
            }
            strip={[
              planRow,
              { term: text.strip.expires, value: deadline },
              charged,
              { term: text.strip.ifUnpaid, value: text.strip.ifUnpaidValue },
            ]}
          />
          <div role="alert">
            {finishError ? (
              <Text as="p" role="body" size="sm" color="danger">
                {finishError}
              </Text>
            ) : null}
          </div>
          <div data-g3="two">
            <Ring
              title={text.ring.payTitle}
              lead={fill(text.ring.payLead, { deadline })}
              value={(hours / 24) * 100}
              count={hours}
              unit={afterValue(text.ring.hours, 'count')}
            />
            <Card>
              <CardHeader>
                <CardTitle>{text.nowTitle}</CardTitle>
                <CardDescription>{text.nowLead}</CardDescription>
              </CardHeader>
              <CardContent>
                <Kv rows={text.nowSteps} />
              </CardContent>
            </Card>
          </div>
        </div>
      )
    }

    if (look === 'paused') {
      return (
        <div key={id} data-sec>
          <Alert variant="warning" icon={<WarningIcon decorative />}>
            <AlertTitle>{fill(text.pausedAlert, { gym: item.organizationName })}</AlertTitle>
            <AlertDescription>{text.pausedAlertText}</AlertDescription>
          </Alert>
          <PhotoHero
            {...common}
            tone="warning"
            stateVariant="warning"
            // TODO(TECH-308): paying what is owed depends on Mercado Pago retrying or a new
            // preapproval; no API exists yet, so a paused plan can only be cancelled here.
            actions={cancelButton(item, text.actions.cancel)}
            strip={[
              planRow,
              ...pausedSinceRow(item, text.strip.pausedSince, locale),
              { term: text.strip.history, value: text.strip.historyValue },
              charged,
            ]}
          />
        </div>
      )
    }

    const end = item.currentPeriodEnd
    const days = end ? daysUntil(end, now) : null
    return (
      <div key={id} data-top-row>
        <PhotoHero
          {...common}
          actions={
            <>
              <a href="#history" className={buttonVariants({})} data-slot="button">
                {text.actions.payments}
                <ForwardIcon decorative />
              </a>
              {cancelButton(item, text.actions.cancel)}
            </>
          }
          strip={[
            planRow,
            {
              term: text.strip.nextCharge,
              value: end ? calendarDate(end, locale) : text.strip.notYet,
            },
            { term: text.strip.memberSince, value: instantDate(item.startedAt, locale) },
            charged,
          ]}
        />
        {end && days !== null ? (
          <div data-stack>
            <Ring
              title={text.ring.nextTitle}
              lead={calendarDate(end, locale)}
              value={Math.min(100, (days / PERIOD_DAYS[item.billingPeriod]) * 100)}
              count={days}
              unit={afterValue(text.ring.days, 'count')}
            />
          </div>
        ) : null}
      </div>
    )
  }

  const names = new Map(subscriptions.map((item) => [item.subscriptionId, item]))

  return (
    <AccountShell locale={locale} copy={copy.shell} crumbs={crumbs} gyms={gyms}>
      <PageHeader title={greeting} lead={text.lead} />
      {subscriptions.length === 0 ? (
        <BlankPanel
          word={text.none.word}
          eyebrow={text.none.eyebrow}
          icon={<BusinessIcon decorative />}
          title={text.none.title}
          text={text.none.text}
        />
      ) : (
        <>
          {subscriptions.map(block)}
          <section id="history" data-sec aria-labelledby="history-title">
            <SectionHeader id="history-title" title={text.history.title} lead={text.history.lead} />
            {payments === null ? (
              <Text as="p" role="body" size="sm" color="secondary">
                {text.history.failedLoad}
              </Text>
            ) : payments.length === 0 ? (
              <Text as="p" role="body" size="sm" color="secondary">
                {text.history.empty}
              </Text>
            ) : (
              <Table scrollAreaLabel={text.history.label}>
                <TableHeader>
                  <TableRow>
                    <TableHead>{text.history.date}</TableHead>
                    <TableHead data-hm>{text.history.gym}</TableHead>
                    <TableHead data-hm>{text.history.plan}</TableHead>
                    <TableHead>{text.history.state}</TableHead>
                    <TableHead align="end">{text.history.amount}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {payments.map((payment) => {
                    const owner = names.get(payment.subscriptionId)
                    return (
                      <TableRow key={payment.paymentId}>
                        <TableCell>{instantDate(payment.occurredAt, locale)}</TableCell>
                        <TableCell data-hm>{owner?.organizationName}</TableCell>
                        <TableCell data-hm>{owner?.planName}</TableCell>
                        <TableCell>
                          {payment.succeeded ? (
                            <Badge variant="success">
                              <CheckIcon decorative />
                              {text.history.paid}
                            </Badge>
                          ) : (
                            <Badge variant="destructive">
                              <ErrorIcon decorative />
                              {text.history.failed}
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell numeric align="end">
                          {money(payment.amountMinor, payment.currencyCode, locale)}
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            )}
          </section>
        </>
      )}
      <AlertDialog
        open={target !== null}
        onOpenChange={(open) => {
          // Closing mid-flight would hide a request that is still going to land.
          if (!open && !cancelling) setTarget(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {fill(text.dialog.title, { gym: target?.organizationName ?? '' })}
            </AlertDialogTitle>
            <AlertDialogDescription>{text.dialog.description}</AlertDialogDescription>
          </AlertDialogHeader>
          <div role="alert">
            {cancelError ? (
              <Text as="p" role="body" size="sm" color="danger">
                {cancelError}
              </Text>
            ) : null}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={cancelling}>{text.dialog.keep}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={cancelling}
              onClick={() => void confirmCancel()}
            >
              {cancelling ? text.dialog.working : text.dialog.confirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AccountShell>
  )
}

function Ring({
  title,
  lead,
  value,
  count,
  unit,
}: {
  title: string
  lead: string
  value: number
  count: number
  unit: string
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{lead}</CardDescription>
      </CardHeader>
      <CardContent data-ring>
        <TickRing
          aria-label={`${title}: ${String(count)} ${unit}`}
          value={Math.round(value)}
          size={140}
          strokeWidth={2.6}
        >
          <Text role="display" size="5xl" tracking={0.01}>
            {String(count)}
          </Text>
          <Text role="body" size="xs" color="secondary">
            {unit}
          </Text>
        </TickRing>
      </CardContent>
    </Card>
  )
}
