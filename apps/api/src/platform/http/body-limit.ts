/**
 * How much of a request the API reads (TECH-404).
 *
 * Only the three webhooks used to bound their bodies; every other route read whatever
 * arrived, signing in included. Production runs one API task with 768 MB, so a request
 * of a few hundred megabytes, with no session at all, could take Space, Studio and
 * Backoffice down at once. This runs before any route and answers 413 without reading
 * past the limit: a body that declares its length is refused unread, and one that hides
 * it is read only until it passes the limit.
 *
 * **One megabyte, and room for a photo where a photo travels.** The largest ordinary
 * body is saving a session's results, about 300 KB at the contract's thousand sets.
 * Photos travel as base64 inside JSON, up to the 14 million characters the photo routes
 * accept, so those four take 15 MB. The list is closed here rather than spread across the
 * domains: a route that starts taking a photo has to be named, or it is refused.
 *
 * A webhook keeps its own, smaller limit; the smaller of the two wins.
 */

import type { Context, MiddlewareHandler } from 'hono'
import { bodyLimit } from 'hono/body-limit'

import { problem } from './index.js'

export const MAX_BODY_BYTES = 1024 * 1024
/** 14 million base64 characters, the photo routes' own ceiling, plus the JSON around them. */
export const MAX_PHOTO_BODY_BYTES = 15 * 1024 * 1024

/** The routes whose body carries `photo.content` or `content` as a base64 photo. */
const PHOTO_ROUTES: readonly { readonly method: string; readonly path: RegExp }[] = [
  { method: 'POST', path: /^\/space\/v1\/body-photos$/ },
  { method: 'POST', path: /^\/space\/v1\/nutrition\/meals$/ },
  { method: 'PATCH', path: /^\/space\/v1\/nutrition\/meals\/[^/]+$/ },
  { method: 'POST', path: /^\/space\/v1\/nutrition\/recognitions$/ },
]

const tooLarge = (c: Context) => problem(c, 'payload-too-large')
const ordinary = bodyLimit({ maxSize: MAX_BODY_BYTES, onError: tooLarge })
const photo = bodyLimit({ maxSize: MAX_PHOTO_BODY_BYTES, onError: tooLarge })

function carriesPhoto(method: string, path: string): boolean {
  return PHOTO_ROUTES.some((route) => route.method === method && route.path.test(path))
}

export function requestSizeLimit(): MiddlewareHandler {
  return (c, next) => (carriesPhoto(c.req.method, c.req.path) ? photo : ordinary)(c, next)
}
