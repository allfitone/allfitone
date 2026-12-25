/**
 * How much the assistant tells each one, and what it keeps quiet about (ADR-057, decision
 * 4; HU-SP-132, HU-STUDIO-091): a person's level and mutes in Space, and in Studio a
 * professional's level in a gym, whether the assistant emails them about it, the maximum
 * its owner sets and what a coach mutes about one client.
 *
 * Everything that matters here is PostgreSQL's: whose a setting is, who may set the
 * maximum of a gym, whether a level goes above it and who attends whom. This layer names
 * the use cases for each surface and adds nothing to them. Neither surface reaches the
 * other's: Studio has no way to her level or her mutes, nor Space to a gym's.
 */

import type { SettingsDatabase } from '../domain/index.js'

export interface MySettingsService {
  readMyLevel: SettingsDatabase['readMyLevel']
  setMyLevel: SettingsDatabase['setMyLevel']
  listMyMutes: SettingsDatabase['listMyMutes']
  setMyMute: SettingsDatabase['setMyMute']
}

export interface ProfessionalSettingsService {
  professionalLevel: SettingsDatabase['readProfessionalLevel']
  setProfessionalLevel: SettingsDatabase['setProfessionalLevel']
  professionalDailyEmail: SettingsDatabase['readProfessionalDailyEmail']
  setProfessionalDailyEmail: SettingsDatabase['setProfessionalDailyEmail']
  organizationLevel: SettingsDatabase['readOrganizationLevel']
  setOrganizationLevel: SettingsDatabase['setOrganizationLevel']
  clientMutes: SettingsDatabase['listClientMutes']
  setClientMute: SettingsDatabase['setClientMute']
}

export function createMySettingsService(database: SettingsDatabase): MySettingsService {
  return {
    readMyLevel: (input) => database.readMyLevel(input),
    setMyLevel: (input) => database.setMyLevel(input),
    listMyMutes: (input) => database.listMyMutes(input),
    setMyMute: (input) => database.setMyMute(input),
  }
}

export function createProfessionalSettingsService(
  database: SettingsDatabase,
): ProfessionalSettingsService {
  return {
    professionalLevel: (input) => database.readProfessionalLevel(input),
    setProfessionalLevel: (input) => database.setProfessionalLevel(input),
    professionalDailyEmail: (input) => database.readProfessionalDailyEmail(input),
    setProfessionalDailyEmail: (input) => database.setProfessionalDailyEmail(input),
    organizationLevel: (input) => database.readOrganizationLevel(input),
    setOrganizationLevel: (input) => database.setOrganizationLevel(input),
    clientMutes: (input) => database.listClientMutes(input),
    setClientMute: (input) => database.setClientMute(input),
  }
}
