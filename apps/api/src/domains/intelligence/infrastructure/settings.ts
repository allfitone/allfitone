/**
 * PostgreSQL access for how much the assistant tells each one (`OP-ITL-013`, `OP-ITL-014`,
 * `OP-ITL-015`, `OP-ITL-018`, `OP-ITL-020` and `OP-ITL-026`).
 *
 * Each call is one closed function that reads or writes only what the caller set: a
 * person's own level and mutes, a professional's level in one gym and whether they are
 * emailed about it, the maximum of a gym for whoever may set it, and what a coach muted
 * about one client he attends. Whether a
 * level goes above the maximum, and who attends whom, are decided there.
 *
 * A command answers how the setting now stands together with whether it had been answered
 * before; the two are told apart here, so no caller reads `replayed` as part of a level.
 */

import { database } from '../../../platform/db/index.js'
import type {
  IntelligenceLevel,
  IntelligenceMute,
  ProfessionalDailyEmail,
  ProfessionalLevel,
  SettingsDatabase,
} from '../domain/index.js'
import { transact } from './transaction.js'

type Document<T> = { document: T | null }[]
interface LevelRow {
  level: IntelligenceLevel
}
interface MutesRow {
  mutes: IntelligenceMute[]
}
type Replayed<T> = T & { replayed: boolean }

export function createSettingsDatabase(
  sql: ReturnType<typeof database> = database(),
): SettingsDatabase {
  return {
    readMyLevel: (input) =>
      transact(sql, input.personId, '', async (transaction) => {
        const [row] = await transaction<Document<LevelRow>>`
          select intelligence.read_my_level(${input.personId}::uuid) as document
        `
        return answered(row?.document).level
      }),

    setMyLevel: (input) =>
      transact(sql, input.personId, '', async (transaction) => {
        const [row] = await transaction<Document<Replayed<LevelRow>>>`
          select intelligence.set_my_level(
            ${input.personId}::uuid, ${input.level}::text,
            ${input.idempotencyKey}::uuid, ${input.commandId}::uuid, ${input.requestHash}
          ) as document
        `
        const { level, replayed } = answered(row?.document)
        return { value: level, replayed }
      }),

    listMyMutes: (input) =>
      transact(sql, input.personId, '', async (transaction) => {
        const [row] = await transaction<Document<MutesRow>>`
          select intelligence.list_my_mutes(${input.personId}::uuid) as document
        `
        return answered(row?.document).mutes
      }),

    setMyMute: (input) =>
      transact(sql, input.personId, '', async (transaction) => {
        const [row] = await transaction<Document<Replayed<MutesRow>>>`
          select intelligence.set_my_mute(
            ${input.personId}::uuid, ${input.signalKind}::text, ${input.muted}::boolean,
            ${input.idempotencyKey}::uuid, ${input.commandId}::uuid, ${input.requestHash}
          ) as document
        `
        const { mutes, replayed } = answered(row?.document)
        return { value: mutes, replayed }
      }),

    readProfessionalLevel: (input) =>
      transact(sql, input.personId, '', async (transaction) => {
        const [row] = await transaction<Document<ProfessionalLevel>>`
          select intelligence.read_professional_level(
            ${input.personId}::uuid, ${input.organizationId}::uuid
          ) as document
        `
        return answered(row?.document)
      }),

    setProfessionalLevel: (input) =>
      transact(sql, input.personId, '', async (transaction) => {
        const [row] = await transaction<Document<Replayed<ProfessionalLevel>>>`
          select intelligence.set_professional_level(
            ${input.personId}::uuid, ${input.organizationId}::uuid, ${input.level}::text,
            ${input.idempotencyKey}::uuid, ${input.commandId}::uuid, ${input.requestHash}
          ) as document
        `
        const { replayed, ...value } = answered(row?.document)
        return { value, replayed }
      }),

    readProfessionalDailyEmail: (input) =>
      transact(sql, input.personId, '', async (transaction) => {
        const [row] = await transaction<Document<ProfessionalDailyEmail>>`
          select intelligence.read_professional_daily_email(
            ${input.personId}::uuid, ${input.organizationId}::uuid
          ) as document
        `
        return answered(row?.document)
      }),

    setProfessionalDailyEmail: (input) =>
      transact(sql, input.personId, '', async (transaction) => {
        const [row] = await transaction<Document<Replayed<ProfessionalDailyEmail>>>`
          select intelligence.set_professional_daily_email(
            ${input.personId}::uuid, ${input.organizationId}::uuid, ${input.enabled}::boolean,
            ${input.idempotencyKey}::uuid, ${input.commandId}::uuid, ${input.requestHash}
          ) as document
        `
        const { replayed, ...value } = answered(row?.document)
        return { value, replayed }
      }),

    readOrganizationLevel: (input) =>
      transact(sql, input.personId, '', async (transaction) => {
        const [row] = await transaction<Document<LevelRow>>`
          select intelligence.read_organization_level(
            ${input.personId}::uuid, ${input.organizationId}::uuid
          ) as document
        `
        return answered(row?.document).level
      }),

    setOrganizationLevel: (input) =>
      transact(sql, input.personId, '', async (transaction) => {
        const [row] = await transaction<Document<Replayed<LevelRow>>>`
          select intelligence.set_organization_level(
            ${input.personId}::uuid, ${input.organizationId}::uuid, ${input.level}::text,
            ${input.idempotencyKey}::uuid, ${input.commandId}::uuid, ${input.requestHash}
          ) as document
        `
        const { level, replayed } = answered(row?.document)
        return { value: level, replayed }
      }),

    listClientMutes: (input) =>
      transact(sql, input.personId, '', async (transaction) => {
        const [row] = await transaction<Document<MutesRow>>`
          select intelligence.list_client_mutes(
            ${input.personId}::uuid, ${input.organizationId}::uuid,
            ${input.subjectPersonId}::uuid
          ) as document
        `
        return answered(row?.document).mutes
      }),

    setClientMute: (input) =>
      transact(sql, input.personId, '', async (transaction) => {
        const [row] = await transaction<Document<Replayed<MutesRow>>>`
          select intelligence.set_client_mute(
            ${input.personId}::uuid, ${input.organizationId}::uuid,
            ${input.subjectPersonId}::uuid, ${input.signalKind}::text, ${input.muted}::boolean,
            ${input.idempotencyKey}::uuid, ${input.commandId}::uuid, ${input.requestHash}
          ) as document
        `
        const { mutes, replayed } = answered(row?.document)
        return { value: mutes, replayed }
      }),
  }
}

/** Every one of these functions answers a document: none is a failure, not a default. */
function answered<T>(document: T | null | undefined): T {
  if (!document) throw new Error('PostgreSQL did not answer the setting')
  return document
}
