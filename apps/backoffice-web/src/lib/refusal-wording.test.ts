/**
 * A refusal names its duty the way the operator reads it in «Equipo de Allfit One».
 *
 * Fourteen messages carried the code the database uses, `view_platform_metrics`, above a badge
 * that already said «Ver métricas de plataforma».
 */
import { describe, expect, test } from 'bun:test'

import { figuresMessage } from './assistant-figures'
import { runsMessage } from './assistant-runs'
import { spendMessage } from './assistant-spend'
import type { PlatformDutyCode } from './backoffice-api'
import { followUpMessage } from './billing-follow-up'
import { reviewMessage } from './break-glass-review'
import { businessMessage } from './business-panel'
import { erasureMessage } from './erasure-requests'
import { holdMessage } from './legal-holds'
import { activationMessage } from './organization-activation'
import { quotaMessage } from './organization-guest-quota'
import { suspensionMessage } from './organization-suspension'
import { dutyLabel } from './platform-access'
import { planCommandMessage, plansMessage } from './platform-plans'
import { censusMessage } from './signal-census'
import { paymentsMessage } from './support-payments'

const refusals: readonly [string, string, PlatformDutyCode][] = [
  ['the figures', figuresMessage('forbidden'), 'view_platform_metrics'],
  ['the runs', runsMessage('forbidden'), 'view_platform_metrics'],
  ['the spend', spendMessage('forbidden'), 'view_platform_metrics'],
  ['the signals', censusMessage('forbidden'), 'view_platform_metrics'],
  ['the business', businessMessage('forbidden'), 'view_platform_metrics'],
  ['the follow-up', followUpMessage('forbidden'), 'view_billing_metadata'],
  ['the payments', paymentsMessage('forbidden'), 'view_billing_metadata'],
  ['a case review', reviewMessage('forbidden'), 'audit_break_glass'],
  ['the erasures', erasureMessage('forbidden'), 'manage_privacy_requests'],
  ['the holds', holdMessage('forbidden'), 'manage_privacy_requests'],
  ['an activation', activationMessage('forbidden'), 'manage_organization_lifecycle'],
  ['a suspension', suspensionMessage('forbidden'), 'manage_organization_lifecycle'],
  ['a guest quota', quotaMessage('forbidden'), 'manage_platform_commercial'],
  ['the plans', plansMessage('forbidden'), 'manage_platform_commercial'],
  ['a plan command', planCommandMessage('propose', 'forbidden'), 'manage_platform_commercial'],
]

describe('a refusal names its duty in words', () => {
  for (const [screen, message, duty] of refusals) {
    test(screen, () => {
      expect(message).toContain(`«${dutyLabel(duty)}»`)
      expect(message).not.toMatch(/[a-z]+_[a-z]+/)
    })
  }
})
