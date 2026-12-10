import { randomBytes } from 'node:crypto'
import { uuidV7 } from '@allfitone/contracts'
import {
  createPaymentGatewayFromEnv,
  createSealedVaultFromEnv,
  type CredentialVault,
  type PaymentGateway,
} from '@allfitone/payment-gateway'
import { createStoreBillingFromEnv, type StoreBilling } from '@allfitone/store-billing'

import {
  createGatewayConnectionService,
  type GatewayConnectionService,
} from './application/gateway-connections.js'
import {
  createGatewayNotificationService,
  type GatewayNotificationService,
} from './application/gateway-notifications.js'
import { createPlatformPlanService, type PlatformPlanService } from './application/index.js'
import {
  createOrganizationPlanService,
  type OrganizationPlanService,
} from './application/organization-plans.js'
import { createProService, type ProService } from './application/pro.js'
import { createSubscriptionService, type SubscriptionService } from './application/subscriptions.js'
import { createGatewayConnectionDatabase } from './infrastructure/gateway-connections.js'
import { createGatewayNotificationDatabase } from './infrastructure/gateway-notifications.js'
import { createPlatformPlanDatabase } from './infrastructure/index.js'
import { createOrganizationPlanDatabase } from './infrastructure/organization-plans.js'
import { createProDatabase } from './infrastructure/pro.js'
import { createSubscriptionDatabase } from './infrastructure/subscriptions.js'

let cachedPlans: PlatformPlanService | undefined
let cachedPro: ProService | undefined
let cachedBilling: StoreBilling | undefined
let cachedSubscriptions: SubscriptionService | undefined
let cachedOrganizationPlans: OrganizationPlanService | undefined
let cachedGateway: PaymentGateway | undefined
let cachedGatewayNotifications: GatewayNotificationService | undefined
let cachedVault: CredentialVault | undefined
let cachedGatewayConnections: GatewayConnectionService | undefined

function gateway(): PaymentGateway {
  cachedGateway ??= createPaymentGatewayFromEnv(process.env)
  return cachedGateway
}

export function platformPlanService(): PlatformPlanService {
  cachedPlans ??= createPlatformPlanService(createPlatformPlanDatabase())
  return cachedPlans
}

// The stores are read from the environment on first use, so a missing credential fails
// the purchase that needs it rather than every route of the API.
export function proService(): ProService {
  cachedPro ??= createProService(createProDatabase(), () => {
    cachedBilling ??= createStoreBillingFromEnv(process.env)
    return cachedBilling
  })
  return cachedPro
}

// No store and no credential: a gym plan is charged by the gym, so this one needs
// nothing from the environment.
export function subscriptionService(): SubscriptionService {
  cachedSubscriptions ??= createSubscriptionService(createSubscriptionDatabase())
  return cachedSubscriptions
}

// A gym's plans need nothing from the environment either: the prices live in PostgreSQL.
export function organizationPlanService(): OrganizationPlanService {
  cachedOrganizationPlans ??= createOrganizationPlanService(createOrganizationPlanDatabase())
  return cachedOrganizationPlans
}

// The gateway is read on first delivery: with no `MP_*` set nothing verifies, so every
// notification is refused rather than taken.
export function gatewayNotificationService(): GatewayNotificationService {
  cachedGatewayNotifications ??= createGatewayNotificationService(
    createGatewayNotificationDatabase(),
    gateway,
  )
  return cachedGatewayNotifications
}

// Without `GATEWAY_CREDENTIALS_KEY` the vault refuses before the code is spent (ADR-056).
export function gatewayConnectionService(): GatewayConnectionService {
  cachedGatewayConnections ??= createGatewayConnectionService({
    database: createGatewayConnectionDatabase(),
    gateway,
    vault: () => {
      cachedVault ??= createSealedVaultFromEnv(process.env)
      return cachedVault
    },
    newConnectionId: () => uuidV7(randomBytes(16), Date.now()),
  })
  return cachedGatewayConnections
}
