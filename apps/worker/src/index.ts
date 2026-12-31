import {
  constantTimeBearerMatches,
  createExpoPushSender,
  emailBrandAssetUrl,
} from '@allfitone/notifications'
import {
  createAccountErasureIdentityFromEnv,
  createAccountRecoveryDeliveryFromEnv,
  createEmailChangeIdentityFromEnv,
  createPasswordChangeIdentityFromEnv,
  createBackofficeAuthMaintenanceFromEnv,
} from '@allfitone/auth-provider'
import { createObjectStoreFromEnv, type ObjectStore } from '@allfitone/object-store'
import {
  PaymentGatewayError,
  createPaymentGatewayFromEnv,
  createSealedVaultFromEnv,
  type CredentialVault,
} from '@allfitone/payment-gateway'
import { createPostgresQueue } from '@allfitone/queue'
import type { TelemetryEventFor } from '@allfitone/telemetry'
import { telemetryEnvironmentFromRuntime } from '@allfitone/telemetry/node'
import type { ServerTelemetryAdapter } from '@allfitone/telemetry/posthog-node'
import type { OperationalLogAdapter } from '@allfitone/telemetry/posthog-otlp-logs'
import { Hono, type Context } from 'hono'
import postgres from 'postgres'

import {
  createContactMessageBatchProcessor,
  createContactMessageDatabase,
} from './contact-messages.js'
import {
  createInvitationBatchProcessor,
  createInvitationDeliveryDatabase,
  type InvitationBatchResult,
} from './invitations.js'
import {
  createOwnershipInvitationBatchProcessor,
  createOwnershipInvitationDeliveryDatabase,
} from './ownership-invitations.js'
import { createResignationBatchProcessor } from './membership-resignations.js'
import { createReassignmentBatchProcessor } from './professional-reassignments.js'
import { createSubscriptionNoticeBatchProcessor } from './subscription-notices.js'
import {
  createCheckoutPreparationDatabase,
  createCheckoutPreparationProcessor,
} from './checkout-preparation.js'
import {
  createGatewayNotificationDatabase,
  createGatewayNotificationProcessor,
} from './gateway-notifications.js'
import {
  createPendingSubscriptionExpiryDatabase,
  createPendingSubscriptionExpiryProcessor,
  type PendingSubscriptionExpiryResult,
} from './pending-subscription-expiry.js'
import {
  createSubscriptionReconciliationDatabase,
  createSubscriptionReconciliationProcessor,
  type SubscriptionReconciliationResult,
} from './subscription-reconciliation.js'
import {
  createGatewayTokenRefreshDatabase,
  createGatewayTokenRefreshProcessor,
  type GatewayTokenRefreshResult,
} from './gateway-token-refresh.js'
import { createSubstitutionBatchProcessor } from './substitution-proposals.js'
import {
  createAssistantDailyEmailBatchProcessor,
  createDailyEmailDay,
} from './assistant-daily-email.js'
import {
  createActivationBatchProcessor,
  createActivationNoticeLookup,
} from './organization-activations.js'
import { createAssistantNoticeBatchProcessor } from './assistant-notices.js'
import { createCorrectionProposalBatchProcessor } from './correction-proposals.js'
import {
  createCorrectionProposalExpiryProcessor,
  type CorrectionProposalExpiryResult,
} from './correction-proposal-expiry.js'
import {
  createHistoryImportExpiryProcessor,
  type HistoryImportExpiryResult,
} from './history-import-expiry.js'
import {
  createClientInvitationBatchProcessor,
  createClientInvitationDeliveryDatabase,
} from './client-invitations.js'
import {
  createWaitlistAccountLinkBatchProcessor,
  createWaitlistAccountLinkDatabase,
} from './waitlist-account-links.js'
import {
  createWaitlistEmailBatchProcessor,
  createWaitlistEmailDeliveryDatabase,
} from './waitlist-emails.js'
import {
  createWaitlistFoundingEmailBatchProcessor,
  createWaitlistFoundingEmailDatabase,
} from './waitlist-founding-emails.js'
import {
  createWaitlistTeamNoticeBatchProcessor,
  createWaitlistTeamNoticeDatabase,
} from './waitlist-team-notices.js'
import {
  createBackofficeAuthBatchProcessor,
  createBackofficeAuthCleanupDatabase,
  type BackofficeAuthBatchResult,
} from './backoffice-auth.js'
import {
  createAccountRecoveryBatchProcessor,
  createAccountRecoveryDeliveryDatabase,
  type AccountRecoveryBatchResult,
} from './account-recovery.js'
import {
  createPlatformDutyLapseProcessor,
  type PlatformDutyLapseResult,
} from './platform-duties.js'
import {
  createPrivacyDispositionProcessor,
  type PrivacyDispositionResult,
} from './privacy-dispositions.js'
import {
  createMediaDisposalDatabase,
  createMediaDisposalProcessor,
  type MediaDisposalResult,
} from './media-disposals.js'
import { createEmailSenderFromEnvironment } from './email.js'
import { foundersChannelFromEnvironment } from './founders-channel.js'
import { createAccountErasureBatchProcessor } from './account-erasure.js'
import { switchedOn } from './switched-on.js'
import { createEmailChangeBatchProcessor, createEmailChangeDatabase } from './email-change.js'
import {
  createPasswordChangeBatchProcessor,
  createPasswordChangeDatabase,
} from './password-change.js'
import { createJobRunRecorder, type JobRun } from './job-runs.js'
import { createEmailContact } from './email-contact.js'
import { createEmailGate } from './email-gate.js'
import { createEmailLocale } from './email-locale.js'
import {
  createPushDeliveryDatabase,
  createPushDeliveryProcessor,
  type PushDeliveryResult,
} from './push-deliveries.js'
import { workerOperationalLogs, workerTelemetry } from './telemetry.js'

export type { JobRun } from './job-runs.js'

export interface WorkerJobProcessors {
  invitationDelivery(): Promise<InvitationBatchResult>
  backofficeAuthCleanup(): Promise<BackofficeAuthBatchResult>
  accountRecoveryDelivery(): Promise<AccountRecoveryBatchResult>
  platformDutyLapse(): Promise<PlatformDutyLapseResult>
  privacyDisposition(): Promise<PrivacyDispositionResult>
  correctionProposalExpiry(): Promise<CorrectionProposalExpiryResult>
  historyImportExpiry(): Promise<HistoryImportExpiryResult>
  pendingSubscriptionExpiry(): Promise<PendingSubscriptionExpiryResult>
  subscriptionReconciliation(): Promise<SubscriptionReconciliationResult>
  gatewayTokenRefresh(): Promise<GatewayTokenRefreshResult>
  pushDelivery(): Promise<PushDeliveryResult>
  mediaDisposal(): Promise<MediaDisposalResult>
  /** Leaves the run behind for the Backoffice diagnosis (HU-BO-031 c2). */
  recordJobRun(run: JobRun): Promise<void>
}

export interface WorkerBatchResult {
  invitations: InvitationBatchResult
  backofficeAuthentication: BackofficeAuthBatchResult
  accountRecovery: AccountRecoveryBatchResult
  platformDuties: PlatformDutyLapseResult
  privacyDispositions: PrivacyDispositionResult
  correctionProposals: CorrectionProposalExpiryResult
  historyImports: HistoryImportExpiryResult
  pendingSubscriptions: PendingSubscriptionExpiryResult
  reconciledSubscriptions: SubscriptionReconciliationResult
  refreshedGatewayTokens: GatewayTokenRefreshResult
  pushDeliveries: PushDeliveryResult
  mediaDisposals: MediaDisposalResult
}

type WorkerJob =
  | 'account_recovery_delivery'
  | 'backoffice_auth_cleanup'
  | 'correction_proposal_expiry'
  | 'gateway_token_refresh'
  | 'history_import_expiry'
  | 'invitation_delivery'
  | 'media_disposal'
  | 'outbox_batch'
  | 'pending_subscription_expiry'
  | 'platform_duty_lapse'
  | 'privacy_disposition'
  | 'push_delivery'
  | 'subscription_reconciliation'

let cachedProcessors: WorkerJobProcessors | undefined

export function createWorkerApp(
  injectedProcessors?: WorkerJobProcessors,
  injectedTelemetry?: ServerTelemetryAdapter,
  injectedLogs?: OperationalLogAdapter,
): Hono {
  const app = new Hono()
  const cron = async (c: Context) => {
    c.header('Cache-Control', 'no-store')
    const secret = process.env.CRON_SECRET
    if (!secret || !constantTimeBearerMatches(c.req.header('authorization'), secret)) {
      return c.json({ error: { code: 'unauthenticated' } }, 401)
    }
    const telemetry = injectedTelemetry ?? workerTelemetry()
    const logs = injectedLogs ?? workerOperationalLogs()
    const processors = injectedProcessors ?? processorsFromEnvironment()
    const batchStartedAt = performance.now()
    try {
      const record = processors.recordJobRun
      const invitations = await runJob(
        telemetry,
        logs,
        record,
        'invitation_delivery',
        processors.invitationDelivery,
      )
      const backofficeAuthentication = await runJob(
        telemetry,
        logs,
        record,
        'backoffice_auth_cleanup',
        processors.backofficeAuthCleanup,
      )
      const accountRecovery = await runJob(
        telemetry,
        logs,
        record,
        'account_recovery_delivery',
        processors.accountRecoveryDelivery,
      )
      const platformDuties = await runJob(
        telemetry,
        logs,
        record,
        'platform_duty_lapse',
        processors.platformDutyLapse,
      )
      const privacyDispositions = await runJob(
        telemetry,
        logs,
        record,
        'privacy_disposition',
        processors.privacyDisposition,
      )
      const correctionProposals = await runJob(
        telemetry,
        logs,
        record,
        'correction_proposal_expiry',
        processors.correctionProposalExpiry,
      )
      const historyImports = await runJob(
        telemetry,
        logs,
        record,
        'history_import_expiry',
        processors.historyImportExpiry,
      )
      const pendingSubscriptions = await runJob(
        telemetry,
        logs,
        record,
        'pending_subscription_expiry',
        processors.pendingSubscriptionExpiry,
      )
      const reconciledSubscriptions = await runJob(
        telemetry,
        logs,
        record,
        'subscription_reconciliation',
        processors.subscriptionReconciliation,
      )
      const refreshedGatewayTokens = await runJob(
        telemetry,
        logs,
        record,
        'gateway_token_refresh',
        processors.gatewayTokenRefresh,
      )
      const pushDeliveries = await runJob(
        telemetry,
        logs,
        record,
        'push_delivery',
        processors.pushDelivery,
      )
      // Last: the only job that needs the store, so a store it cannot reach stops nothing else.
      const mediaDisposals = await runJob(
        telemetry,
        logs,
        record,
        'media_disposal',
        processors.mediaDisposal,
      )

      const result: WorkerBatchResult = {
        invitations,
        backofficeAuthentication,
        accountRecovery,
        platformDuties,
        privacyDispositions,
        correctionProposals,
        historyImports,
        pendingSubscriptions,
        reconciledSubscriptions,
        refreshedGatewayTokens,
        pushDeliveries,
        mediaDisposals,
      }
      const jobs = [
        invitations,
        backofficeAuthentication,
        accountRecovery,
        platformDuties,
        privacyDispositions,
        correctionProposals,
        historyImports,
        pendingSubscriptions,
        reconciledSubscriptions,
        refreshedGatewayTokens,
        pushDeliveries,
        mediaDisposals,
      ]
      const aggregateOutcome = jobs.some((job) => job.deadOrDelayed > 0) ? 'retrying' : 'completed'
      captureJob(
        telemetry,
        logs,
        'outbox_batch',
        aggregateOutcome,
        batchStartedAt,
        jobs.reduce((total, job) => total + job.claimed, 0),
      )
      console.info(
        JSON.stringify({
          kind: 'counter',
          name: 'worker.outbox.batch',
          value: 1,
          dimensions: { outcome: aggregateOutcome },
        }),
      )
      return c.json(result)
    } catch {
      captureJob(telemetry, logs, 'outbox_batch', 'failed', batchStartedAt)
      console.error('[worker-outbox] batch failed')
      return c.json({ error: { code: 'upstream-unavailable' } }, 503)
    }
  }
  app.get('/cron/outbox', cron)
  return app
}

/** Jobs run one after another: a failed job stops the batch and is reported as its own. */
async function runJob<T extends { claimed: number; deadOrDelayed: number }>(
  telemetry: ServerTelemetryAdapter,
  logs: OperationalLogAdapter,
  record: (run: JobRun) => Promise<void>,
  job: Exclude<WorkerJob, 'outbox_batch'>,
  processor: () => Promise<T>,
): Promise<T> {
  const startedAt = performance.now()
  const startedAtInstant = new Date()
  let result: T
  try {
    result = await processor()
  } catch {
    captureJob(telemetry, logs, job, 'failed', startedAt)
    await keepRun(record, {
      job,
      startedAt: startedAtInstant,
      outcome: 'failed',
      errorCode: `${job}_failed`,
    })
    throw new Error(`${job}_failed`)
  }
  captureJob(telemetry, logs, job, outcomeForResult(result), startedAt, result.claimed)
  await keepRun(record, { job, startedAt: startedAtInstant, outcome: 'succeeded', errorCode: null })
  return result
}

/** The run is a trace for the diagnosis; failing to write it never changes the batch. */
async function keepRun(record: (run: JobRun) => Promise<void>, run: JobRun): Promise<void> {
  try {
    await record(run)
  } catch {
    console.error(`[worker-outbox] ${run.job} run not recorded`)
  }
}

function captureJob(
  telemetry: ServerTelemetryAdapter,
  logs: OperationalLogAdapter,
  job: WorkerJob,
  outcome: 'completed' | 'failed' | 'retrying',
  startedAt: number,
  itemCount?: number,
): void {
  const event: TelemetryEventFor<'worker.job.completed.v1'> = {
    event: 'worker.job.completed.v1',
    properties: {
      surface: 'system',
      service: 'allfit-worker',
      environment: telemetryEnvironmentFromRuntime(),
      release: telemetryRelease(),
      platform: 'node',
      job,
      outcome,
      duration_ms: Math.round(Math.max(0, performance.now() - startedAt) * 10) / 10,
      ...(itemCount === undefined ? {} : { item_count: itemCount }),
    },
  }
  telemetry.capture(event)
  if (outcome === 'failed') logs.emit('failure', event)
}

function outcomeForResult(result: { deadOrDelayed: number }): 'completed' | 'retrying' {
  return result.deadOrDelayed > 0 ? 'retrying' : 'completed'
}

function telemetryRelease(): string {
  const raw = process.env.RELEASE ?? 'local'
  return raw.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 80) || 'local'
}

function processorsFromEnvironment(): WorkerJobProcessors {
  if (cachedProcessors) return cachedProcessors
  const databaseUrl = required('DATABASE_URL')
  const sql = postgres(databaseUrl, {
    prepare: false,
    max: 3,
    idle_timeout: 20,
    connect_timeout: 10,
  })
  const queue = createPostgresQueue(sql, { visibilityTimeoutMs: 120_000, maxAttempts: 5 })
  // Her email preference, asked of the database for every email that carries a notice.
  const emailAllowed = createEmailGate(sql)
  // Her language, asked of the database for every email written to a person.
  const emailLocale = createEmailLocale(sql)
  // Every email rides this switch: without a sender, they all wait unclaimed.
  const sender = switchedOn(
    'email delivery',
    process.env.STAFF_INVITATION_DELIVERY_ENABLED === 'true',
    () => createEmailSenderFromEnvironment(process.env),
  )
  const deliveryEnabled = sender !== undefined
  const email = sender ?? {
    send: async () => {
      throw new Error('Invitation delivery is disabled')
    },
  }
  const publicBaseUrl = required('STAFF_INVITATION_PUBLIC_BASE_URL')
  /*
   * The brand lockup the invitation emails already use. It is a URL on the same
   * trusted base, not a new setting: a second place to configure the same image
   * is a second place for it to be wrong.
   */
  const brandAssetUrl = emailBrandAssetUrl(publicBaseUrl)
  const teamInvitations = createInvitationBatchProcessor({
    queue,
    database: createInvitationDeliveryDatabase(sql),
    email,
    publicBaseUrl,
    deliveryEnabled,
  })
  const ownershipInvitations = createOwnershipInvitationBatchProcessor({
    queue,
    database: createOwnershipInvitationDeliveryDatabase(sql),
    email,
    publicBaseUrl,
    deliveryEnabled,
  })
  // Off by default: the link lands on space-web's page, which hands it to the app.
  // While off, the event stays unclaimed and nothing is lost.
  const clientInvitationBase = switchedOn(
    'client invitations',
    deliveryEnabled && process.env.CLIENT_INVITATION_DELIVERY_ENABLED === 'true',
    () => required('CLIENT_INVITATION_PUBLIC_BASE_URL'),
  )
  const clientInvitations = clientInvitationBase
    ? createClientInvitationBatchProcessor({
        queue,
        database: createClientInvitationDeliveryDatabase(sql),
        email,
        publicBaseUrl: clientInvitationBase,
        brandAssetUrl,
        emailAllowed,
        emailLocale,
      })
    : async () => ({ claimed: 0, delivered: 0, deadOrDelayed: 0, skipped: 0 })
  const reassignments = createReassignmentBatchProcessor({
    queue,
    email,
    brandAssetUrl,
    deliveryEnabled,
    emailAllowed,
    emailLocale,
  })
  const resignations = createResignationBatchProcessor({
    queue,
    email,
    brandAssetUrl,
    deliveryEnabled,
  })
  const substitutions = createSubstitutionBatchProcessor({
    queue,
    email,
    brandAssetUrl,
    deliveryEnabled,
    emailAllowed,
    emailLocale,
  })
  const correctionProposals = createCorrectionProposalBatchProcessor({
    queue,
    email,
    brandAssetUrl,
    deliveryEnabled,
    emailAllowed,
    emailLocale,
  })
  const assistantNotices = createAssistantNoticeBatchProcessor({
    queue,
    email,
    brandAssetUrl,
    deliveryEnabled,
    emailAllowed,
    emailContact: createEmailContact(sql),
    emailLocale,
  })
  // To a professional, in Studio: the same base the team's invitations link to.
  const assistantDailyEmails = createAssistantDailyEmailBatchProcessor({
    queue,
    email,
    day: createDailyEmailDay(sql),
    publicBaseUrl,
    brandAssetUrl,
    deliveryEnabled,
  })
  const activations = createActivationBatchProcessor({
    queue,
    email,
    notice: createActivationNoticeLookup(sql),
    publicBaseUrl,
    brandAssetUrl,
    deliveryEnabled,
  })
  const backofficeAuthentication = createBackofficeAuthBatchProcessor({
    queue,
    database: createBackofficeAuthCleanupDatabase(sql),
    provider: createBackofficeAuthMaintenanceFromEnv(),
  })
  // Off until the environment has the Space key: requests stay "initiated" meanwhile.
  const recoveryProvider = switchedOn(
    'account recovery',
    process.env.ACCOUNT_RECOVERY_DELIVERY_ENABLED === 'true',
    () => createAccountRecoveryDeliveryFromEnv(),
  )
  const accountRecovery = createAccountRecoveryBatchProcessor({
    queue,
    database: createAccountRecoveryDeliveryDatabase(sql),
    provider: recoveryProvider ?? {
      sendRecovery: async () => {
        throw new Error('Account recovery delivery is disabled')
      },
    },
    // Off with its provider, or every request would spend its attempts on the stub.
    deliveryEnabled: recoveryProvider !== undefined,
  })
  // Off until the environment says so: requests wait as «initiated», and nothing moves.
  const emailChangeIdentity = switchedOn(
    'email changes',
    deliveryEnabled && process.env.EMAIL_CHANGE_DELIVERY_ENABLED === 'true',
    () => createEmailChangeIdentityFromEnv(),
  )
  const emailChanges = emailChangeIdentity
    ? createEmailChangeBatchProcessor({
        queue,
        database: createEmailChangeDatabase(sql),
        identity: emailChangeIdentity,
        email,
        brandAssetUrl,
        emailLocale,
      })
    : async () => ({ claimed: 0, delivered: 0, deadOrDelayed: 0, skipped: 0 })
  // Off until the environment says so: the change is in force, and the sessions wait.
  const passwordChangeIdentity = switchedOn(
    'password changes',
    deliveryEnabled && process.env.PASSWORD_CHANGE_DELIVERY_ENABLED === 'true',
    () => createPasswordChangeIdentityFromEnv(),
  )
  const passwordChanges = passwordChangeIdentity
    ? createPasswordChangeBatchProcessor({
        queue,
        database: createPasswordChangeDatabase(sql),
        identity: passwordChangeIdentity,
        email,
        brandAssetUrl,
        emailLocale,
      })
    : async () => ({ claimed: 0, delivered: 0, deadOrDelayed: 0, skipped: 0 })
  // Off until the environment says so: the account is closed, and the provider user waits.
  const accountErasureIdentity = switchedOn(
    'account erasures',
    deliveryEnabled && process.env.ACCOUNT_ERASURE_DELIVERY_ENABLED === 'true',
    () => createAccountErasureIdentityFromEnv(),
  )
  const accountErasures = accountErasureIdentity
    ? createAccountErasureBatchProcessor({ queue, identity: accountErasureIdentity })
    : async () => ({ claimed: 0, delivered: 0, deadOrDelayed: 0, skipped: 0 })
  let store: ObjectStore | undefined
  const mediaDisposal = createMediaDisposalProcessor({
    database: createMediaDisposalDatabase(sql),
    store: () => (store ??= createObjectStoreFromEnv(process.env)),
  })
  const subscriptionNotices = createSubscriptionNoticeBatchProcessor({
    queue,
    email,
    brandAssetUrl,
    deliveryEnabled,
    emailAllowed,
    emailLocale,
  })
  /*
   * Off until the environment has a Mercado Pago application and a vault (TECH-307): pending
   * subscriptions wait unclaimed. Turned on without them, it stays off and says so.
   */
  const noVault: CredentialVault = {
    seal: () => {
      throw new PaymentGatewayError('not-configured')
    },
    open: () => {
      throw new PaymentGatewayError('not-configured')
    },
  }
  const payments = switchedOn(
    'checkout preparation',
    process.env.CHECKOUT_PREPARATION_ENABLED === 'true',
    () => ({
      vault: createSealedVaultFromEnv(process.env),
      gateway: createPaymentGatewayFromEnv(process.env),
      returnBase: required('SPACE_WEB_PUBLIC_BASE_URL'),
    }),
  )
  const credentialVault = payments?.vault ?? noVault
  const paymentGateway = payments?.gateway
  const checkoutPreparations = payments
    ? createCheckoutPreparationProcessor({
        queue,
        database: createCheckoutPreparationDatabase(sql),
        gateway: payments.gateway,
        vault: payments.vault,
        returnUrl: (subscriptionId) =>
          new URL(`es/subscriptions/${subscriptionId}/return`, payments.returnBase).toString(),
      })
    : async () => ({ claimed: 0, delivered: 0, deadOrDelayed: 0, skipped: 0 })
  // OP-PAY-016 rides the same switch: without the gateway and the vault, notifications wait.
  const gatewayNotifications = paymentGateway
    ? createGatewayNotificationProcessor({
        queue,
        database: createGatewayNotificationDatabase(sql),
        gateway: paymentGateway,
        vault: credentialVault,
      })
    : async () => ({ claimed: 0, delivered: 0, deadOrDelayed: 0, skipped: 0 })
  // Same switch: without the gateway nothing can be cancelled, so nothing pending expires.
  const pendingSubscriptionExpiry = paymentGateway
    ? createPendingSubscriptionExpiryProcessor({
        database: createPendingSubscriptionExpiryDatabase(sql),
        gateway: paymentGateway,
        vault: credentialVault,
      })
    : async () => ({ claimed: 0, deadOrDelayed: 0, expired: 0 })
  // Same switch. Runs every minute, but PostgreSQL hands over each agreement once a day.
  const subscriptionReconciliation = paymentGateway
    ? createSubscriptionReconciliationProcessor({
        database: createSubscriptionReconciliationDatabase(sql),
        gateway: paymentGateway,
        vault: credentialVault,
      })
    : async () => ({ claimed: 0, deadOrDelayed: 0, reconciled: 0 })
  // Same switch. Runs every minute, but PostgreSQL hands over a connection only when due.
  const gatewayTokenRefresh = paymentGateway
    ? createGatewayTokenRefreshProcessor({
        database: createGatewayTokenRefreshDatabase(sql),
        gateway: paymentGateway,
        vault: credentialVault,
      })
    : async () => ({ claimed: 0, deadOrDelayed: 0, refreshed: 0, revoked: 0 })
  // Off until space-web serves the pages these emails link to (TECH-296). Until then the
  // events wait unclaimed, and the waitlist routes are closed anyway without their secret.
  const waitlistBase = switchedOn(
    'waitlist emails',
    deliveryEnabled && process.env.WAITLIST_EMAIL_DELIVERY_ENABLED === 'true',
    () => required('WAITLIST_PUBLIC_BASE_URL'),
  )
  const waitlistEmails = waitlistBase
    ? createWaitlistEmailBatchProcessor({
        queue,
        database: createWaitlistEmailDeliveryDatabase(sql),
        email,
        publicBaseUrl: waitlistBase,
        brandAssetUrl,
      })
    : async () => ({ claimed: 0, delivered: 0, deadOrDelayed: 0, skipped: 0 })
  // «Eres Founding Member» links to the same pages, so it rides the same switch.
  const waitlistFoundingEmails = waitlistBase
    ? createWaitlistFoundingEmailBatchProcessor({
        queue,
        database: createWaitlistFoundingEmailDatabase(sql),
        email,
        publicBaseUrl: waitlistBase,
        brandAssetUrl,
      })
    : async () => ({ claimed: 0, delivered: 0, deadOrDelayed: 0, skipped: 0 })
  // Not an email, so no delivery switch: the founders' channel address is what turns it on.
  const waitlistTeamNotices = createWaitlistTeamNoticeBatchProcessor({
    queue,
    database: createWaitlistTeamNoticeDatabase(sql),
    channel: foundersChannelFromEnvironment(process.env),
  })
  // Sends nothing to anybody, so no switch: it only joins a sign-up to its account.
  const waitlistAccountLinks = createWaitlistAccountLinkBatchProcessor({
    queue,
    database: createWaitlistAccountLinkDatabase(sql),
  })
  // Goes to the team and not to a person, so every email's switch is the only one it has.
  const contactMessages = createContactMessageBatchProcessor({
    queue,
    database: createContactMessageDatabase(sql),
    email,
    deliveryEnabled,
  })
  // Off until the project has APNs and FCM credentials: pushes wait, pending, meanwhile.
  const pushDelivery = createPushDeliveryProcessor({
    database: createPushDeliveryDatabase(sql),
    push: createExpoPushSender(
      process.env.EXPO_ACCESS_TOKEN ? { accessToken: process.env.EXPO_ACCESS_TOKEN } : {},
    ),
    enabled: process.env.PUSH_DELIVERY_ENABLED === 'true',
  })
  cachedProcessors = {
    // One delivery job for every kind: the same switch and the same expiry, which the
    // team batch already runs for every pending invitation whatever it proposes.
    invitationDelivery: async () => {
      const team = await teamInvitations()
      const ownership = await ownershipInvitations()
      const client = await clientInvitations()
      /*
       * Reassignment and resignation notices, substitution questions, correction proposals,
       * what the assistant left, subscription notices, email and password changes, the team's waitlist notices and what visitors write to it
       * ride the same job rather than a cron each: the same claim against the same outbox,
       * and a separate schedule would be another thing to notice when it stops running.
       *
       * Summed by a fold and not by hand. With seven processors and four counters the
       * written-out version was twenty-four terms, and a sixth kind added to three of
       * them would have under-reported for as long as nobody checked the number.
       */
      const batches = [
        team,
        ownership,
        client,
        await reassignments(),
        await resignations(),
        await substitutions(),
        await correctionProposals(),
        await assistantNotices(),
        await assistantDailyEmails(),
        await activations(),
        await subscriptionNotices(),
        await checkoutPreparations(),
        await gatewayNotifications(),
        await emailChanges(),
        await passwordChanges(),
        await accountErasures(),
        // First: a link may confirm a sign-up, and the emails below then go out now.
        await waitlistAccountLinks(),
        await waitlistEmails(),
        await waitlistFoundingEmails(),
        await waitlistTeamNotices(),
        await contactMessages(),
      ]
      return {
        ...batches.reduce(
          (total, batch) => ({
            claimed: total.claimed + batch.claimed,
            delivered: total.delivered + batch.delivered,
            deadOrDelayed: total.deadOrDelayed + batch.deadOrDelayed,
            skipped: total.skipped + batch.skipped,
          }),
          { claimed: 0, delivered: 0, deadOrDelayed: 0, skipped: 0 },
        ),
        expired: team.expired,
      }
    },
    backofficeAuthCleanup: backofficeAuthentication,
    accountRecoveryDelivery: accountRecovery,
    platformDutyLapse: createPlatformDutyLapseProcessor(sql),
    privacyDisposition: createPrivacyDispositionProcessor(sql),
    correctionProposalExpiry: createCorrectionProposalExpiryProcessor(sql),
    historyImportExpiry: createHistoryImportExpiryProcessor(sql),
    pendingSubscriptionExpiry,
    subscriptionReconciliation,
    gatewayTokenRefresh,
    pushDelivery,
    mediaDisposal,
    recordJobRun: createJobRunRecorder(sql),
  }
  return cachedProcessors
}

function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`${name} is not set`)
  return value
}

export const app = createWorkerApp()
