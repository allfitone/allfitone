import { describe, expect, test } from 'bun:test'

import {
  isLandingPath,
  isPublicEntryPath,
  passwordResetPath,
  pathInLocale,
  signInPath,
  signUpPath,
} from './locale'

describe('isLandingPath', () => {
  test('the landing in each language', () => {
    expect(isLandingPath('/es')).toBe(true)
    expect(isLandingPath('/en')).toBe(true)
  })

  test('not the workspace, and not a page that merely starts with a locale', () => {
    expect(isLandingPath('/')).toBe(false)
    expect(isLandingPath('/app')).toBe(false)
    expect(isLandingPath('/invitations')).toBe(false)
    expect(isLandingPath('/es/privacy')).toBe(false)
    expect(isLandingPath('/english')).toBe(false)
    expect(isLandingPath('/es/sign-in')).toBe(false)
  })
})

describe('signInPath', () => {
  test('the sign-in screen lives under each language, named in English', () => {
    expect(signInPath('es')).toBe('/es/sign-in')
    expect(signInPath('en')).toBe('/en/sign-in')
  })
})

describe('signUpPath and passwordResetPath', () => {
  test('creating an account and recovering the password live under each language', () => {
    expect(signUpPath('es')).toBe('/es/sign-up')
    expect(signUpPath('en')).toBe('/en/sign-up')
    expect(passwordResetPath('es')).toBe('/es/password-reset')
    expect(passwordResetPath('en')).toBe('/en/password-reset')
  })
})

describe('pathInLocale', () => {
  test('the same page in the other language', () => {
    expect(pathInLocale('/es', 'en')).toBe('/en')
    expect(pathInLocale('/es/sign-in', 'en')).toBe('/en/sign-in')
    expect(pathInLocale('/en/password-reset', 'es')).toBe('/es/password-reset')
    expect(pathInLocale('/es/sign-up', 'es')).toBe('/es/sign-up')
  })

  test('only the language segment changes', () => {
    expect(pathInLocale('/es/es', 'en')).toBe('/en/es')
  })

  test('an address without a language opens the landing', () => {
    expect(pathInLocale('/', 'en')).toBe('/en')
    expect(pathInLocale('/app', 'en')).toBe('/en')
  })
})

describe('isPublicEntryPath', () => {
  test('the landing and the way-in screens, in each language', () => {
    for (const path of [
      '/es',
      '/en',
      '/es/sign-in',
      '/en/sign-in',
      '/es/sign-up',
      '/en/sign-up',
      '/es/password-reset',
      '/en/password-reset',
    ]) {
      expect(isPublicEntryPath(path)).toBe(true)
    }
  })

  test('nothing else, not even a look-alike', () => {
    for (const path of [
      '/',
      '/app',
      '/invitations',
      '/fr/sign-in',
      '/es/sign-in/x',
      '/sign-in',
      '/sign-up',
      '/fr/sign-up',
      '/es/password-reset/x',
    ]) {
      expect(isPublicEntryPath(path)).toBe(false)
    }
  })
})
