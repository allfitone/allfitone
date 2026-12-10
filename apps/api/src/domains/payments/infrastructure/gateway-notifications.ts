/**
 * PostgreSQL access for gateway notifications.
 *
 * The webhook writes as the worker: nobody else may write to the inbox, and the function
 * checks that actor itself. The gym is resolved there from the account the notification
 * names, never here.
 */

import { database } from '../../../platform/db/index.js'
import { measureRequestPhase } from '../../../platform/observability/index.js'
import type {
  GatewayNotificationDatabase,
  GatewayNotificationOutcome,
} from '../domain/gateway-notifications.js'

export function createGatewayNotificationDatabase(): GatewayNotificationDatabase {
  const sql = database()

  return {
    receive: (input) =>
      measureRequestPhase('business-db', async () => {
        const outcome = await sql.begin(async (transaction) => {
          await transaction`
            select set_config('app.actor_kind', 'worker', true),
                   set_config('app.actor_person_id', '', true),
                   set_config('app.request_id', ${input.requestId}, true)
          `
          const [row] = await transaction<
            { receive_gateway_notification: GatewayNotificationOutcome }[]
          >`
            select payments.receive_gateway_notification(
              ${input.provider}, ${input.notificationId}, ${input.topic},
              ${input.resourceRef}, ${input.accountRef}, ${input.payloadHash}
            )
          `
          if (!row) throw new Error('PostgreSQL did not receive the notification')
          return { value: row.receive_gateway_notification }
        })
        return outcome.value
      }),
  }
}
