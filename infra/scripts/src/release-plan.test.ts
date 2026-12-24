import { describe, expect, test } from 'bun:test'

import { filesThatShip, shipsToContainers } from './release-plan.js'

describe('shipsToContainers', () => {
  test('a change to the mobile app alone ships nothing', () => {
    expect(
      shipsToContainers([
        'apps/space/app/(tabs)/_layout.tsx',
        'apps/space/src/client/index.ts',
        'apps/space/eas.json',
      ]),
    ).toBe(false)
  })

  test('a change to the other workflows alone ships nothing', () => {
    expect(
      shipsToContainers(['.github/workflows/ci.yml', '.github/workflows/warm-caches.yml']),
    ).toBe(false)
  })

  test('nothing changed since the release ships nothing', () => {
    expect(shipsToContainers([])).toBe(false)
    expect(shipsToContainers(['', '  '])).toBe(false)
  })

  test('a change to a service ships', () => {
    expect(shipsToContainers(['apps/api/src/server.ts'])).toBe(true)
    expect(shipsToContainers(['apps/space-web/src/app/page.tsx'])).toBe(true)
  })

  test('a change to a package ships', () => {
    expect(shipsToContainers(['packages/contracts/openapi/allfit-v1.openapi.yaml'])).toBe(true)
  })

  test('a migration ships, because the migrator carries it', () => {
    expect(shipsToContainers(['packages/db/supabase/migrations/20261222200000_x.sql'])).toBe(true)
  })

  // Terraform registers a task definition and leaves it for the next rollout to put in service.
  test('a change to the infrastructure ships', () => {
    expect(shipsToContainers(['infra/production/main.tf'])).toBe(true)
    expect(shipsToContainers(['infra/docker/next.Dockerfile'])).toBe(true)
  })

  test('a change at the root ships', () => {
    expect(shipsToContainers(['bun.lock'])).toBe(true)
    expect(shipsToContainers(['package.json'])).toBe(true)
    expect(shipsToContainers(['tsconfig.base.json'])).toBe(true)
  })

  // The one file of the mobile app the images are built with: `.dockerignore` keeps it.
  test("the mobile app's manifest ships", () => {
    expect(shipsToContainers(['apps/space/package.json'])).toBe(true)
  })

  test('a change to the release workflow ships, so that it proves itself', () => {
    expect(shipsToContainers(['.github/workflows/deploy-aws.yml'])).toBe(true)
  })

  test('one file that ships is enough among many that do not', () => {
    expect(
      shipsToContainers([
        'apps/space/src/client/index.ts',
        '.github/workflows/ci.yml',
        'apps/worker/src/index.ts',
      ]),
    ).toBe(true)
  })

  test('a path that only starts like the mobile app is not the mobile app', () => {
    expect(shipsToContainers(['apps/space-web/package.json'])).toBe(true)
    expect(shipsToContainers(['apps/spaceship/index.ts'])).toBe(true)
  })
})

describe('filesThatShip', () => {
  test('names the files that force the rollout, in the order given', () => {
    expect(
      filesThatShip([
        'apps/space/eas.json',
        'infra/production/main.tf',
        '.github/workflows/ci.yml',
        'apps/api/src/server.ts',
      ]),
    ).toEqual(['infra/production/main.tf', 'apps/api/src/server.ts'])
  })
})
