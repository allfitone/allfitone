/**
 * `T-API-LIMIT-01..06` — how much of a request the API reads (TECH-404).
 *
 * Only the three webhooks bounded their bodies. Every other route read whatever arrived,
 * signing in included, so one request of a few hundred megabytes could exhaust the
 * single API task and take Space, Studio and Backoffice down with it. These go through
 * the whole application, because the limit has to hold before any route runs.
 */
import { MAX_HISTORY_CHARACTERS } from '@allfitone/history-import'
import { beforeEach, describe, expect, test } from 'bun:test'

import { createApp } from '../../application.js'
import { MAX_BODY_BYTES, MAX_HISTORY_BODY_BYTES, MAX_PHOTO_BODY_BYTES } from './body-limit.js'

beforeEach(() => {
  process.env.API_PUBLIC_URL = 'https://api.example.test'
  process.env.STUDIO_WEB_URL = 'https://studio.example.test'
  process.env.BACKOFFICE_WEB_URL = 'https://backoffice.example.test'
})

function jsonOfSize(bytes: number): string {
  return JSON.stringify({ padding: 'x'.repeat(bytes) })
}

/** A body that does not say how long it is, sent in pieces. */
function streamOfSize(bytes: number): ReadableStream<Uint8Array> {
  const piece = new Uint8Array(64 * 1024).fill(0x78)
  let sent = 0
  return new ReadableStream({
    pull(controller) {
      if (sent >= bytes) return controller.close()
      controller.enqueue(piece)
      sent += piece.length
    },
  })
}

async function refusal(response: Response): Promise<string | undefined> {
  const body = (await response.json()) as { type?: string }
  return body.type
}

describe('the size of a request', () => {
  test('T-API-LIMIT-01 a body over the limit is refused before any route reads it', async () => {
    const response = await createApp().request('/space/v1/auth/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: jsonOfSize(MAX_BODY_BYTES + 1),
    })

    expect(response.status).toBe(413)
    expect(await refusal(response)).toBe('https://errors.allfit.invalid/payload-too-large')
  })

  test('T-API-LIMIT-02 a photo route takes a photo several times that size', async () => {
    const response = await createApp().request('/space/v1/body-photos', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: jsonOfSize(2 * MAX_BODY_BYTES),
    })

    // Not refused for its size: it reaches the route, which asks for a session first.
    expect(response.status).toBe(401)
  })

  test('T-API-LIMIT-03 and refuses one over the photo limit', async () => {
    const response = await createApp().request('/space/v1/nutrition/recognitions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: jsonOfSize(MAX_PHOTO_BODY_BYTES + 1),
    })

    expect(response.status).toBe(413)
  })

  test('T-API-LIMIT-04 a body that hides its length is cut off once it passes the limit', async () => {
    const request = new Request('http://api.example.test/space/v1/auth/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: streamOfSize(4 * MAX_BODY_BYTES),
      duplex: 'half',
    } as RequestInit)

    const response = await createApp().request(request)

    expect(response.status).toBe(413)
  })

  // ADR-044: four years of training already weigh a megabyte once JSON escapes them.
  test('T-API-LIMIT-05 an exported history travels whole, several times the ordinary limit', async () => {
    const response = await createApp().request('/space/v1/history-imports', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: jsonOfSize(2 * MAX_BODY_BYTES),
    })

    // Not refused for its size: it reaches the route, which asks for a session first.
    expect(response.status).toBe(401)
    // The reader's own ceiling fits, with the quotes and line ends JSON escapes in it.
    expect(MAX_HISTORY_BODY_BYTES).toBeGreaterThanOrEqual(MAX_HISTORY_CHARACTERS * 1.25)
  })

  test('T-API-LIMIT-06 and only where the file travels: over its limit, or committing it', async () => {
    const send = (path: string, bytes: number) =>
      createApp().request(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: jsonOfSize(bytes),
      })
    const over = await send('/space/v1/history-imports', MAX_HISTORY_BODY_BYTES + 1)
    const commit = await send(
      '/space/v1/history-imports/019e4000-0000-7000-8000-000000000601/commit',
      MAX_BODY_BYTES + 1,
    )

    expect([over.status, commit.status]).toEqual([413, 413])
  })
})
