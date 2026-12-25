/**
 * The iOS variants the team installs, on top of `app.json`.
 *
 * Until the company has its own Apple account, the team tests from a member's personal
 * one. Apple only transfers apps that were published, and these never are, so each takes
 * an identifier of its own: registering `com.dinnartec.allfitspace` there would keep it
 * from the company's account later. Two identifiers also let both sit on one iPhone: the
 * development build, which loads its code from a computer, and the TestFlight one.
 *
 * Without `APP_VARIANT` the result is `app.json` untouched, so Android and the store
 * build are not affected.
 */

import type { ConfigContext, ExpoConfig } from 'expo/config'

const IOS_VARIANTS = new Map([
  ['development', { name: 'Allfit Space Dev', bundleIdentifier: 'com.dinnartec.allfitspace.dev' }],
  [
    'testflight',
    { name: 'Allfit Space Pruebas', bundleIdentifier: 'com.dinnartec.allfitspace.testflight' },
  ],
])

export default function appConfig({ config }: ConfigContext): ExpoConfig {
  const { name, slug } = config
  if (!name || !slug) throw new Error('app.json must declare name and slug')

  const variant = IOS_VARIANTS.get(process.env.APP_VARIANT ?? '')
  if (!variant) return { ...config, name, slug }

  return {
    ...config,
    name: variant.name,
    slug,
    ios: { ...config.ios, bundleIdentifier: variant.bundleIdentifier },
  }
}
