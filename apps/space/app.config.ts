/**
 * The TestFlight variant of the app, on top of `app.json`.
 *
 * Until the company has its own Apple account, the team tests from a member's personal
 * one. Apple only transfers apps that were published, and this one never is, so it takes
 * an identifier of its own: registering `com.dinnartec.allfitspace` there would keep it
 * from the company's account later.
 *
 * Without `APP_VARIANT` the result is `app.json` untouched, so Android and the store
 * build are not affected.
 */

import type { ConfigContext, ExpoConfig } from 'expo/config'

export default function appConfig({ config }: ConfigContext): ExpoConfig {
  const { name, slug } = config
  if (!name || !slug) throw new Error('app.json must declare name and slug')

  if (process.env.APP_VARIANT !== 'testflight') return { ...config, name, slug }

  return {
    ...config,
    name: 'Allfit Space Pruebas',
    slug,
    ios: { ...config.ios, bundleIdentifier: 'com.dinnartec.allfitspace.testflight' },
  }
}
