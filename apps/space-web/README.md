# Allfit Space — web

Public landing of Allfit Space at `space.allfit.one`, in Spanish (`/es`) and
English (`/en`), and the Allfit Space waitlist (`/es/waitlist`). Accounts are
created only in the app; the one form here is the waitlist.

## Local development

From the repository root:

```bash
bun run dev --filter=@allfitone/space-web
```

The site runs at `http://localhost:3200`. `/` redirects to the language the
browser prefers, Spanish by default.

## Content

- Copy lives in `src/content/es.ts` and `src/content/en.ts`. The English
  dictionary is typed after the Spanish one, and `bun test src` rejects missing
  keys, empty strings and lowercase openings.
- Screens are real captures of the Space app, copied on purpose into
  `public/images` as WebP. A web app never imports from another app, so they are
  duplicated rather than shared with `apps/space`.
- The terms and the privacy policy live on www.allfit.one under `/legal`, one
  set for every Allfit One product. The footer links there, and the former
  `/terms` and `/privacy` pages redirect there (`next.config.ts`).

## Waitlist

The landing's actions lead to `/{lang}/waitlist`; the landing also carries the
form in its `#waitlist` section. The first 100 people to confirm are Founding
Members: they get their number, the early access and the founder price. The list
had referral links, levels and rewards too, until the owner dropped them in
December 2026. The API's waitlist operations (OP-WL-001 to OP-WL-005, ADR-050) are
reached only through this app's server: the browser posts to
`/api/waitlist/<operation>` (`signups`, `email-requests`, `confirmations`,
`link-reads`, `departures`), and `src/lib/waitlist-relay.ts` forwards the
request to `NEXT_PUBLIC_API_URL` with what only the server has:

- `WAITLIST_SPACE_WEB_SECRET`, a runtime secret of the ECS task. Without it the
  API answers 404 to every waitlist route, and the relay answers 503 without
  asking.
- The visitor's address, read from `X-Forwarded-For`: behind CloudFront it is the
  second entry from the right (CloudFront appends the visitor, the load balancer
  appends CloudFront). Entries further left are the visitor's own and never read.

The relay sets no cookie and identifies no device.

The waitlist emails link to three pages, each with its token in the fragment
(`#token=…`), so it never reaches a server log or a `Referer`:

| Page                       | What it does                                                   |
| -------------------------- | -------------------------------------------------------------- |
| `/{lang}/waitlist/confirm` | Confirms the email as soon as it opens                         |
| `/{lang}/waitlist/place`   | The person's place: confirmed or not, and the number they hold |
| `/{lang}/waitlist/leave`   | Asks first, then deletes the sign-up; it cannot be undone      |

The emails link to the person's place as `/{lang}/waitlist/referrals`, its address
while the list had referrals, and `next.config.ts` redirects it to
`/{lang}/waitlist/place`; the browser keeps the fragment across the redirect. The
worker is deployed before this app, so it may only write the new address once a
release that serves it is live.

The page reads the token, takes it off the address bar and keeps it in session
storage for the tab. A link the API does not recognise shows one message
whatever the reason, with a form to ask for the email again. The three pages are
`noindex` and send `Referrer-Policy: no-referrer`.

The e2e suite answers `/api/waitlist/*` in the browser, so it never needs the
API; `src/lib/waitlist-relay.test.ts` covers the relay itself.

The offer and the terms are in the dictionaries (`waitlist`, `form`, `founding`,
`waitlistPage`).

## Store links

Until the app is published, the App Store and Google Play buttons read «Próximamente
en». Set either variable and that button becomes a link, with no code change:

- `NEXT_PUBLIC_APP_STORE_URL`
- `NEXT_PUBLIC_PLAY_STORE_URL`

## Tests

```bash
bun run test        # dictionaries, language negotiation, sitemap and waitlist rules
bun run test:e2e    # production build, routing and axe (WCAG 2.2 AA) on desktop and phone
```

## Deployment

Merging to `main` builds this app's image (served at `www.allfit.one` and `space.allfit.one`) and rolls it out on ECS, behind
CloudFront. See [`infra/README.md`](../../infra/README.md).
