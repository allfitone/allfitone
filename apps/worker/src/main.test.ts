import { beforeEach, expect, test } from 'bun:test'

import { createWorkerApp } from './main.js'
import type { TelemetryEventFor } from '@allfitone/telemetry'
import type { ServerTelemetryAdapter } from '@allfitone/telemetry/posthog-node'
import type { OperationalLogAdapter } from '@allfitone/telemetry/posthog-otlp-logs'
import type { InvitationBatchResult } from './invitations.js'
import type { BackofficeAuthBatchResult } from './backoffice-auth.js'
import type { AccountRecoveryBatchResult } from './account-recovery.js'
import type { PlatformDutyLapseResult } from './platform-duties.js'
import type { PrivacyDispositionResult } from './privacy-dispositions.js'
import type { CorrectionProposalExpiryResult } from './correction-proposal-expiry.js'
import type { MediaDisposalResult } from './media-disposals.js'
import type { PushDeliveryResult } from './push-deliveries.js'
import type { PendingSubscriptionExpiryResult } from './pending-subscription-expiry.js'
import type { SubscriptionReconciliationResult } from './subscription-reconciliation.js'
import type { GatewayTokenRefreshResult } from './gateway-token-refresh.js'
import type { JobRun, WorkerJobProcessors } from './index.js'

type WorkerEvent = TelemetryEventFor<'worker.job.completed.v1'>

beforeEach(() => {
  process.env.CRON_SECRET = 'cron-test-secret'
})

test('rejects cron requests without the exact bearer secret', async () => {
  const response = await createWorkerApp(successfulProcessors()).request('/cron/outbox')
  expect(response.status).toBe(401)
  expect(response.headers.get('cache-control')).toBe('no-store')
  expect(response.headers.has('access-control-allow-origin')).toBeFalse()
})

test('serves the batch on one path only', async () => {
  const response = await createWorkerApp(successfulProcessors()).request('/api/cron/outbox', {
    headers: { authorization: 'Bearer cron-test-secret' },
  })
  expect(response.status).toBe(404)
})

test('runs the batch after authenticating the scheduler', async () => {
  const captured: unknown[] = []
  const telemetry: ServerTelemetryAdapter = {
    capture: (event) => captured.push(event),
    shutdown: async () => undefined,
  }
  const response = await createWorkerApp(
    successfulProcessors(),
    telemetry,
    operationalLogs(),
  ).request('/cron/outbox', {
    headers: { authorization: 'Bearer cron-test-secret' },
  })
  expect(response.status).toBe(200)
  await expect(response.json()).resolves.toEqual({
    invitations: invitationResult(),
    backofficeAuthentication: backofficeResult(),
    accountRecovery: recoveryResult(),
    platformDuties: lapseResult(),
    privacyDispositions: dispositionResult(),
    correctionProposals: expiryResult(),
    historyImports: expiryResult(),
    pendingSubscriptions: pendingExpiryResult(),
    reconciledSubscriptions: reconciliationResult(),
    refreshedGatewayTokens: tokenRefreshResult(),
    pushDeliveries: pushResult(),
    mediaDisposals: mediaResult(),
  })
  expect(captured).toHaveLength(13)
  for (const job of [
    'invitation_delivery',
    'backoffice_auth_cleanup',
    'account_recovery_delivery',
    'platform_duty_lapse',
    'privacy_disposition',
    'correction_proposal_expiry',
    'history_import_expiry',
    'pending_subscription_expiry',
    'subscription_reconciliation',
    'gateway_token_refresh',
    'push_delivery',
    'media_disposal',
  ]) {
    expect(captured).toContainEqual(
      expect.objectContaining({
        event: 'worker.job.completed.v1',
        properties: expect.objectContaining({ job, outcome: 'completed', item_count: 0 }),
      }),
    )
  }
  expect(captured[12]).toMatchObject({
    event: 'worker.job.completed.v1',
    properties: { job: 'outbox_batch', outcome: 'completed', item_count: 0 },
  })
})

test('expires the correction proposals past their thirty days every minute, and counts them', async () => {
  // OP-SYS-004: no command happens when a proposal's thirty days end.
  const captured: WorkerEvent[] = []
  const telemetry: ServerTelemetryAdapter = {
    capture: (event) => {
      if (event.event === 'worker.job.completed.v1') captured.push(event)
    },
    shutdown: async () => undefined,
  }
  const processors = successfulProcessors()
  processors.correctionProposalExpiry = async () => expiryResult({ claimed: 4, expired: 4 })

  const response = await createWorkerApp(processors, telemetry, operationalLogs()).request(
    '/cron/outbox',
    { headers: { authorization: 'Bearer cron-test-secret' } },
  )

  expect(response.status).toBe(200)
  await expect(response.json()).resolves.toMatchObject({
    correctionProposals: { claimed: 4, deadOrDelayed: 0, expired: 4 },
  })
  expect(captured).toContainEqual(
    expect.objectContaining({
      properties: expect.objectContaining({
        job: 'correction_proposal_expiry',
        outcome: 'completed',
        item_count: 4,
      }),
    }),
  )
})

test('expires the pending subscriptions left unpaid for 24 hours, and counts them', async () => {
  // ADR-056 choice 4: no command happens when a checkout is never paid.
  const captured: WorkerEvent[] = []
  const telemetry: ServerTelemetryAdapter = {
    capture: (event) => {
      if (event.event === 'worker.job.completed.v1') captured.push(event)
    },
    shutdown: async () => undefined,
  }
  const processors = successfulProcessors()
  processors.pendingSubscriptionExpiry = async () => pendingExpiryResult({ claimed: 3, expired: 2 })

  const response = await createWorkerApp(processors, telemetry, operationalLogs()).request(
    '/cron/outbox',
    { headers: { authorization: 'Bearer cron-test-secret' } },
  )

  expect(response.status).toBe(200)
  await expect(response.json()).resolves.toMatchObject({
    pendingSubscriptions: { claimed: 3, deadOrDelayed: 0, expired: 2 },
  })
  expect(captured).toContainEqual(
    expect.objectContaining({
      properties: expect.objectContaining({
        job: 'pending_subscription_expiry',
        outcome: 'completed',
        item_count: 3,
      }),
    }),
  )
})

test('reads back the live agreements not reconciled in a day, and counts them', async () => {
  // ADR-056 plan block 5: a lost webhook must not leave a subscription out of step.
  const captured: WorkerEvent[] = []
  const telemetry: ServerTelemetryAdapter = {
    capture: (event) => {
      if (event.event === 'worker.job.completed.v1') captured.push(event)
    },
    shutdown: async () => undefined,
  }
  const processors = successfulProcessors()
  processors.subscriptionReconciliation = async () =>
    reconciliationResult({ claimed: 5, reconciled: 5 })

  const response = await createWorkerApp(processors, telemetry, operationalLogs()).request(
    '/cron/outbox',
    { headers: { authorization: 'Bearer cron-test-secret' } },
  )

  expect(response.status).toBe(200)
  await expect(response.json()).resolves.toMatchObject({
    reconciledSubscriptions: { claimed: 5, deadOrDelayed: 0, reconciled: 5 },
  })
  expect(captured).toContainEqual(
    expect.objectContaining({
      properties: expect.objectContaining({
        job: 'subscription_reconciliation',
        outcome: 'completed',
        item_count: 5,
      }),
    }),
  )
})

test('renews the gateway tokens about to expire, and counts them', async () => {
  // ADR-056 plan block 5: a gym whose tokens expired can no longer be charged through.
  const captured: WorkerEvent[] = []
  const telemetry: ServerTelemetryAdapter = {
    capture: (event) => {
      if (event.event === 'worker.job.completed.v1') captured.push(event)
    },
    shutdown: async () => undefined,
  }
  const processors = successfulProcessors()
  processors.gatewayTokenRefresh = async () => tokenRefreshResult({ claimed: 2, refreshed: 2 })

  const response = await createWorkerApp(processors, telemetry, operationalLogs()).request(
    '/cron/outbox',
    { headers: { authorization: 'Bearer cron-test-secret' } },
  )

  expect(response.status).toBe(200)
  await expect(response.json()).resolves.toMatchObject({
    refreshedGatewayTokens: { claimed: 2, deadOrDelayed: 0, refreshed: 2, revoked: 0 },
  })
  expect(captured).toContainEqual(
    expect.objectContaining({
      properties: expect.objectContaining({
        job: 'gateway_token_refresh',
        outcome: 'completed',
        item_count: 2,
      }),
    }),
  )
})

test('lapses the legal holds past their date and executes the deletions they let go', async () => {
  // HU-BO-033 criteria 1 and 4: nothing else ends a hold, or deletes what it kept.
  const captured: WorkerEvent[] = []
  const telemetry: ServerTelemetryAdapter = {
    capture: (event) => {
      if (event.event === 'worker.job.completed.v1') captured.push(event)
    },
    shutdown: async () => undefined,
  }
  const processors = successfulProcessors()
  processors.privacyDisposition = async () =>
    dispositionResult({ claimed: 3, lapsed: 1, executed: 2 })

  const response = await createWorkerApp(processors, telemetry, operationalLogs()).request(
    '/cron/outbox',
    { headers: { authorization: 'Bearer cron-test-secret' } },
  )

  expect(response.status).toBe(200)
  await expect(response.json()).resolves.toMatchObject({
    privacyDispositions: { claimed: 3, deadOrDelayed: 0, lapsed: 1, executed: 2 },
  })
  expect(captured).toContainEqual(
    expect.objectContaining({
      properties: expect.objectContaining({
        job: 'privacy_disposition',
        outcome: 'completed',
        item_count: 3,
      }),
    }),
  )
})

test('removes the photos no longer used, and a refusal reads as retrying', async () => {
  // HU-BO-033: a meal a lapsed hold let go, or a removal the store refused, kept its photo.
  const captured: WorkerEvent[] = []
  const telemetry: ServerTelemetryAdapter = {
    capture: (event) => {
      if (event.event === 'worker.job.completed.v1') captured.push(event)
    },
    shutdown: async () => undefined,
  }
  const processors = successfulProcessors()
  processors.mediaDisposal = async () => mediaResult({ claimed: 3, removed: 2, deadOrDelayed: 1 })

  const response = await createWorkerApp(processors, telemetry, operationalLogs()).request(
    '/cron/outbox',
    { headers: { authorization: 'Bearer cron-test-secret' } },
  )

  expect(response.status).toBe(200)
  await expect(response.json()).resolves.toMatchObject({
    mediaDisposals: { claimed: 3, deadOrDelayed: 1, removed: 2 },
  })
  expect(captured).toContainEqual(
    expect.objectContaining({
      properties: expect.objectContaining({
        job: 'media_disposal',
        outcome: 'retrying',
        item_count: 3,
      }),
    }),
  )
})

test('a sweep that cannot reach the store fails last, after every other job ran', async () => {
  const runs: JobRun[] = []
  const processors = successfulProcessors()
  processors.recordJobRun = async (run) => {
    runs.push(run)
  }
  processors.mediaDisposal = async () => Promise.reject(new Error('OBJECT_STORE_BUCKET is not set'))

  const response = await createWorkerApp(
    processors,
    { capture: () => undefined, shutdown: async () => undefined },
    operationalLogs([]),
  ).request('/cron/outbox', { headers: { authorization: 'Bearer cron-test-secret' } })

  expect(response.status).toBe(503)
  expect(runs.map((run) => [run.job, run.outcome])).toEqual([
    ['invitation_delivery', 'succeeded'],
    ['backoffice_auth_cleanup', 'succeeded'],
    ['account_recovery_delivery', 'succeeded'],
    ['platform_duty_lapse', 'succeeded'],
    ['privacy_disposition', 'succeeded'],
    ['correction_proposal_expiry', 'succeeded'],
    ['history_import_expiry', 'succeeded'],
    ['pending_subscription_expiry', 'succeeded'],
    ['subscription_reconciliation', 'succeeded'],
    ['gateway_token_refresh', 'succeeded'],
    ['push_delivery', 'succeeded'],
    ['media_disposal', 'failed'],
  ])
})

test('lapses the platform duties past their window every minute, and counts them', async () => {
  // HU-BO-028 criterion 5: nothing else notices a duty running out of time.
  const captured: WorkerEvent[] = []
  const telemetry: ServerTelemetryAdapter = {
    capture: (event) => {
      if (event.event === 'worker.job.completed.v1') captured.push(event)
    },
    shutdown: async () => undefined,
  }
  const processors = successfulProcessors()
  processors.platformDutyLapse = async () => lapseResult({ claimed: 2, lapsed: 2 })

  const response = await createWorkerApp(processors, telemetry, operationalLogs()).request(
    '/cron/outbox',
    { headers: { authorization: 'Bearer cron-test-secret' } },
  )

  expect(response.status).toBe(200)
  await expect(response.json()).resolves.toMatchObject({
    platformDuties: { claimed: 2, deadOrDelayed: 0, lapsed: 2 },
  })
  expect(captured).toContainEqual(
    expect.objectContaining({
      properties: expect.objectContaining({
        job: 'platform_duty_lapse',
        outcome: 'completed',
        item_count: 2,
      }),
    }),
  )
})

test('marks individual and aggregate jobs as retrying when work was delayed', async () => {
  const captured: WorkerEvent[] = []
  const telemetry: ServerTelemetryAdapter = {
    capture: (event) => {
      if (event.event === 'worker.job.completed.v1') captured.push(event)
    },
    shutdown: async () => undefined,
  }
  const processors = successfulProcessors()
  processors.accountRecoveryDelivery = async () => recoveryResult({ claimed: 2, deadOrDelayed: 1 })

  const response = await createWorkerApp(processors, telemetry, operationalLogs()).request(
    '/cron/outbox',
    { headers: { authorization: 'Bearer cron-test-secret' } },
  )

  expect(response.status).toBe(200)
  expect(captured.map(({ properties }) => [properties?.job, properties?.outcome])).toEqual([
    ['invitation_delivery', 'completed'],
    ['backoffice_auth_cleanup', 'completed'],
    ['account_recovery_delivery', 'retrying'],
    ['platform_duty_lapse', 'completed'],
    ['privacy_disposition', 'completed'],
    ['correction_proposal_expiry', 'completed'],
    ['history_import_expiry', 'completed'],
    ['pending_subscription_expiry', 'completed'],
    ['subscription_reconciliation', 'completed'],
    ['gateway_token_refresh', 'completed'],
    ['push_delivery', 'completed'],
    ['media_disposal', 'completed'],
    ['outbox_batch', 'retrying'],
  ])
  expect(captured[12]?.properties.item_count).toBe(2)
})

test('emits failed job and aggregate events without unreliable item counts', async () => {
  const captured: WorkerEvent[] = []
  const logged: unknown[] = []
  let recoveryRuns = 0
  const telemetry: ServerTelemetryAdapter = {
    capture: (event) => {
      if (event.event === 'worker.job.completed.v1') captured.push(event)
    },
    shutdown: async () => undefined,
  }
  const processors = successfulProcessors()
  processors.backofficeAuthCleanup = async () => Promise.reject(new Error('provider unavailable'))
  processors.accountRecoveryDelivery = async () => {
    recoveryRuns += 1
    return recoveryResult()
  }

  const response = await createWorkerApp(processors, telemetry, operationalLogs(logged)).request(
    '/cron/outbox',
    { headers: { authorization: 'Bearer cron-test-secret' } },
  )

  expect(response.status).toBe(503)
  expect(recoveryRuns).toBe(0)
  expect(captured.map(({ properties }) => [properties?.job, properties?.outcome])).toEqual([
    ['invitation_delivery', 'completed'],
    ['backoffice_auth_cleanup', 'failed'],
    ['outbox_batch', 'failed'],
  ])
  expect(captured[1]?.properties).not.toHaveProperty('item_count')
  expect(captured[2]?.properties).not.toHaveProperty('item_count')
  expect(logged).toHaveLength(2)
})

test('stops sequential execution when invitation delivery fails and logs both failures', async () => {
  const captured: WorkerEvent[] = []
  const logged: unknown[] = []
  let cleanupRuns = 0
  const telemetry: ServerTelemetryAdapter = {
    capture: (event) => {
      if (event.event === 'worker.job.completed.v1') captured.push(event)
    },
    shutdown: async () => undefined,
  }
  const processors = successfulProcessors()
  processors.invitationDelivery = async () => Promise.reject(new Error('queue unavailable'))
  processors.backofficeAuthCleanup = async () => {
    cleanupRuns += 1
    return backofficeResult()
  }

  const response = await createWorkerApp(processors, telemetry, operationalLogs(logged)).request(
    '/cron/outbox',
    { headers: { authorization: 'Bearer cron-test-secret' } },
  )

  expect(response.status).toBe(503)
  expect(cleanupRuns).toBe(0)
  expect(captured.map(({ properties }) => [properties?.job, properties?.outcome])).toEqual([
    ['invitation_delivery', 'failed'],
    ['outbox_batch', 'failed'],
  ])
  expect(captured.every(({ properties }) => !('item_count' in properties))).toBeTrue()
  expect(logged).toHaveLength(2)
})

function successfulProcessors(): WorkerJobProcessors {
  return {
    invitationDelivery: async () => invitationResult(),
    backofficeAuthCleanup: async () => backofficeResult(),
    accountRecoveryDelivery: async () => recoveryResult(),
    platformDutyLapse: async () => lapseResult(),
    privacyDisposition: async () => dispositionResult(),
    correctionProposalExpiry: async () => expiryResult(),
    historyImportExpiry: async () => expiryResult(),
    pendingSubscriptionExpiry: async () => pendingExpiryResult(),
    subscriptionReconciliation: async () => reconciliationResult(),
    gatewayTokenRefresh: async () => tokenRefreshResult(),
    pushDelivery: async () => pushResult(),
    mediaDisposal: async () => mediaResult(),
    recordJobRun: async () => undefined,
  }
}

// HU-BO-031 c2: the jobs reported to telemetry only, so their failures were visible
// nowhere in the Backoffice. Each run now leaves a row the diagnosis reads.
test('records each job it ran, and the one that failed with its error code', async () => {
  const runs: JobRun[] = []
  const processors = successfulProcessors()
  processors.recordJobRun = async (run) => {
    runs.push(run)
  }
  processors.accountRecoveryDelivery = async () => Promise.reject(new Error('provider down'))

  const response = await createWorkerApp(
    processors,
    { capture: () => undefined, shutdown: async () => undefined },
    operationalLogs([]),
  ).request('/cron/outbox', { headers: { authorization: 'Bearer cron-test-secret' } })

  expect(response.status).toBe(503)
  expect(runs.map((run) => [run.job, run.outcome, run.errorCode])).toEqual([
    ['invitation_delivery', 'succeeded', null],
    ['backoffice_auth_cleanup', 'succeeded', null],
    ['account_recovery_delivery', 'failed', 'account_recovery_delivery_failed'],
  ])
  expect(runs.every((run) => run.startedAt instanceof Date)).toBeTrue()
})

test('a run that cannot be recorded never changes what the batch did', async () => {
  const processors = successfulProcessors()
  processors.recordJobRun = async () => Promise.reject(new Error('database down'))

  const response = await createWorkerApp(
    processors,
    { capture: () => undefined, shutdown: async () => undefined },
    operationalLogs([]),
  ).request('/cron/outbox', { headers: { authorization: 'Bearer cron-test-secret' } })

  expect(response.status).toBe(200)
})

function pushResult(overrides: Partial<PushDeliveryResult> = {}): PushDeliveryResult {
  return { claimed: 0, delivered: 0, deadOrDelayed: 0, unregistered: 0, purged: 0, ...overrides }
}

function mediaResult(overrides: Partial<MediaDisposalResult> = {}): MediaDisposalResult {
  return { claimed: 0, deadOrDelayed: 0, removed: 0, ...overrides }
}

function expiryResult(
  overrides: Partial<CorrectionProposalExpiryResult> = {},
): CorrectionProposalExpiryResult {
  return { claimed: 0, deadOrDelayed: 0, expired: 0, ...overrides }
}

function pendingExpiryResult(
  overrides: Partial<PendingSubscriptionExpiryResult> = {},
): PendingSubscriptionExpiryResult {
  return { claimed: 0, deadOrDelayed: 0, expired: 0, ...overrides }
}

function reconciliationResult(
  overrides: Partial<SubscriptionReconciliationResult> = {},
): SubscriptionReconciliationResult {
  return { claimed: 0, deadOrDelayed: 0, reconciled: 0, ...overrides }
}

function tokenRefreshResult(
  overrides: Partial<GatewayTokenRefreshResult> = {},
): GatewayTokenRefreshResult {
  return { claimed: 0, deadOrDelayed: 0, refreshed: 0, revoked: 0, ...overrides }
}

function dispositionResult(
  overrides: Partial<PrivacyDispositionResult> = {},
): PrivacyDispositionResult {
  return { claimed: 0, deadOrDelayed: 0, lapsed: 0, executed: 0, ...overrides }
}

function lapseResult(overrides: Partial<PlatformDutyLapseResult> = {}): PlatformDutyLapseResult {
  return { claimed: 0, deadOrDelayed: 0, lapsed: 0, ...overrides }
}

function invitationResult(overrides: Partial<InvitationBatchResult> = {}): InvitationBatchResult {
  return { claimed: 0, delivered: 0, deadOrDelayed: 0, skipped: 0, expired: 0, ...overrides }
}

function backofficeResult(
  overrides: Partial<BackofficeAuthBatchResult> = {},
): BackofficeAuthBatchResult {
  return {
    expired: 0,
    sessionsExpired: 0,
    claimed: 0,
    completed: 0,
    deadOrDelayed: 0,
    skipped: 0,
    ...overrides,
  }
}

function recoveryResult(
  overrides: Partial<AccountRecoveryBatchResult> = {},
): AccountRecoveryBatchResult {
  return { claimed: 0, delivered: 0, deadOrDelayed: 0, skipped: 0, ...overrides }
}

function operationalLogs(captured: unknown[] = []): OperationalLogAdapter {
  return {
    emit: (_kind, event) => captured.push(event),
    shutdown: async () => undefined,
  }
}
