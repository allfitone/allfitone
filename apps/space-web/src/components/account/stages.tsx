/**
 * The pieces every account page is built from. Text, badges and cards are the Design
 * System's; the three stages here are not, because the Design System has no variant for
 * them yet: the photo hero, the emblem stage with orbits and the blank panel with a giant
 * outlined word. They follow prototype 102 as approved, and their look lives in
 * `space-account.css` until the Design System grows them.
 *
 * Each stage is always dark, whatever the page's theme: it scopes the dark tokens itself.
 */

import { Badge } from '@allfitone/react/components/badge'
import { Text } from '@allfitone/react/components/text'
import Image from 'next/image'
import type { ComponentProps, ReactNode } from 'react'

type BadgeVariant = ComponentProps<typeof Badge>['variant']

export interface Row {
  term: string
  value: string
}

const PHOTOS = {
  lunge: '/images/photos/account-lunge.webp',
  'pull-up': '/images/photos/account-pull-up.webp',
} as const

export function PageHeader({ title, lead }: { title: string; lead?: string }) {
  return (
    <div data-ph>
      <Text as="h1" role="display" size="6xl" tracking={0.01}>
        {title}
      </Text>
      {lead ? (
        <Text as="p" role="body" size="md" color="secondary">
          {lead}
        </Text>
      ) : null}
    </div>
  )
}

export function SectionHeader({ id, title, lead }: { id?: string; title: string; lead?: string }) {
  return (
    <div data-sh>
      <Text as="h2" id={id} role="heading" size="2xl">
        {title}
      </Text>
      {lead ? (
        <Text as="p" role="body" size="sm" color="secondary">
          {lead}
        </Text>
      ) : null}
    </div>
  )
}

export function Kv({ rows }: { rows: readonly Row[] }) {
  return (
    <dl data-kv>
      {rows.map((row) => (
        <div key={row.term}>
          <Text as="dt" role="body" size="sm" color="secondary">
            {row.term}
          </Text>
          <Text as="dd" role="control" size="sm">
            {row.value}
          </Text>
        </div>
      ))}
    </dl>
  )
}

function StripRows({ rows }: { rows: readonly Row[] }) {
  return rows.map((row) => (
    <div key={row.term}>
      <Text as="dt" role="body" size="xs" color="secondary">
        {row.term}
      </Text>
      <Text as="dd" role="control" size="md">
        {row.value}
      </Text>
    </div>
  ))
}

function Top({
  eyebrow,
  state,
  stateVariant,
  icon,
}: {
  eyebrow: string
  state?: string | undefined
  stateVariant?: BadgeVariant | undefined
  icon?: ReactNode
}) {
  return (
    <div data-hero-top>
      {icon}
      <Text role="eyebrow" size="xs" color="secondary">
        {eyebrow}
      </Text>
      {state ? <Badge variant={stateVariant}>{state}</Badge> : null}
    </div>
  )
}

function Price({ price, per, size }: { price: string; per: string; size: '4xl' | '5xl' }) {
  return (
    <div data-price>
      <Text as="p" role="display" size={size} tracking={0.01}>
        {price}
      </Text>
      <Text role="body" size="sm" color="secondary">
        {per}
      </Text>
    </div>
  )
}

export { Price }

interface StageWords {
  eyebrow: string
  title: string
  titleAs?: 'h1' | 'h2'
  state?: string
  stateVariant?: BadgeVariant
  price?: string
  per?: string
  actions?: ReactNode
  strip?: readonly Row[]
}

/** A gym's photo blending into ink from the left, its state and the plan's numbers. */
export function PhotoHero({
  id,
  photo = 'lunge',
  tone,
  eyebrow,
  title,
  titleAs = 'h2',
  state,
  stateVariant = 'success',
  price,
  per = '',
  actions,
  strip,
}: StageWords & {
  id?: string
  photo?: keyof typeof PHOTOS
  tone?: 'warning' | 'short' | undefined
}) {
  return (
    <section id={id} data-hero={tone ?? ''} data-afo-theme="dark" aria-label={title}>
      <div data-hero-media data-photo={photo}>
        <Image src={PHOTOS[photo]} alt="" fill sizes="(max-width: 760px) 100vw, 680px" />
      </div>
      <div data-hero-body>
        <Top eyebrow={eyebrow} state={state} stateVariant={stateVariant} />
        <div data-hero-title>
          <Text as={titleAs} role="display" size="7xl" tracking={0.01}>
            {title}
          </Text>
          {price ? <Price price={price} per={per} size="4xl" /> : null}
        </div>
        {actions ? <div data-hero-actions>{actions}</div> : null}
      </div>
      {strip?.length ? (
        <dl data-hero-strip>
          <StripRows rows={strip} />
        </dl>
      ) : null}
    </section>
  )
}

/** A number in the emblem's disc, such as the hours left to pay. */
export function EmblemCount({ value, unit }: { value: string; unit: string }) {
  return (
    <span data-em-count>
      <Text as="span" role="display" size="5xl" tracking={0.01}>
        {value}
      </Text>
      <Text as="span" role="eyebrow" size="xs" color="secondary">
        {unit}
      </Text>
    </span>
  )
}

/** A payment's state: an emblem on a lit stage, the words and what happened. */
export function StatusStage({
  tone,
  emblem,
  spin = false,
  eyebrow,
  title,
  titleAs = 'h2',
  state,
  stateVariant = 'success',
  price,
  per = '',
  text,
  actions,
  strip,
}: StageWords & {
  tone?: 'warning' | 'muted' | undefined
  emblem: ReactNode
  spin?: boolean
  text?: string
}) {
  return (
    <section data-em={tone ?? ''} data-afo-theme="dark" aria-label={title}>
      <div data-em-stage data-em-spin={spin ? '' : undefined} aria-hidden={spin ? undefined : true}>
        <span data-orbit="1" />
        <span data-orbit="2" />
        <span data-orbit="3" />
        <span data-em-disc>{emblem}</span>
      </div>
      <div data-em-copy>
        <Top eyebrow={eyebrow} state={state} stateVariant={stateVariant} />
        <Text as={titleAs} role="display" size="7xl" tracking={0.01}>
          {title}
        </Text>
        {price ? <Price price={price} per={per} size="4xl" /> : null}
        {text ? (
          <Text as="p" role="body" size="md" color="secondary">
            {text}
          </Text>
        ) : null}
        {actions ? <div data-hero-actions>{actions}</div> : null}
      </div>
      {strip?.length ? (
        <dl data-em-strip>
          <StripRows rows={strip} />
        </dl>
      ) : null}
    </section>
  )
}

/** Nothing to show, said with a giant outlined word instead of an emblem. */
export function BlankPanel({
  tone,
  word,
  eyebrow,
  icon,
  title,
  titleAs = 'h2',
  text,
  actions,
}: {
  tone?: 'warning' | undefined
  word: string
  eyebrow: string
  icon: ReactNode
  title: string
  titleAs?: 'h1' | 'h2'
  text: string
  actions?: ReactNode
}) {
  return (
    <section data-blank={tone ?? ''} data-afo-theme="dark" aria-label={title}>
      <div data-blank-copy>
        <Top eyebrow={eyebrow} icon={icon} />
        <Text as={titleAs} role="display" size="6xl" tracking={0.01}>
          {title}
        </Text>
        <Text as="p" role="body" size="md" color="secondary">
          {text}
        </Text>
        {actions ? <div data-hero-actions>{actions}</div> : null}
      </div>
      <p data-blank-word aria-hidden="true">
        {word}
      </p>
    </section>
  )
}
