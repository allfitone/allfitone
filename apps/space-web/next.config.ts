import path from 'node:path'

import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // Only the container build sets this; local builds keep the default output.
  ...(process.env.NEXT_OUTPUT === 'standalone'
    ? { output: 'standalone', outputFileTracingRoot: path.resolve(process.cwd(), '../..') }
    : {}),
  distDir: process.env.NEXT_DIST_DIR || '.next',
  poweredByHeader: false,
  // The legal documents moved to www.allfit.one in November 2026, one set for every
  // product. Redirects run before `proxy.ts`, so the unprefixed paths go straight there.
  async redirects() {
    return [
      // The page of a person's place on the list was `/waitlist/referrals` while the list
      // had referrals. The emails still link to it, the ones already sent and the ones the
      // worker writes: the browser keeps their token, which travels in the fragment, across
      // the redirect.
      {
        source: '/:locale(es|en)/waitlist/referrals',
        destination: '/:locale/waitlist/place',
        permanent: true,
      },
      ...['terms', 'privacy'].flatMap((document) => [
        {
          source: `/:locale(es|en)/${document}`,
          destination: `https://www.allfit.one/:locale/legal/${document}`,
          permanent: true,
        },
        {
          source: `/${document}`,
          destination: `https://www.allfit.one/es/legal/${document}`,
          permanent: true,
        },
      ]),
    ]
  },
  // The pages the waitlist emails open hold a person's token, and the account pages are one
  // person's: out of search, and no `Referer` for any link they lead to. Metadata says the same.
  async headers() {
    const headers = [
      { key: 'Referrer-Policy', value: 'no-referrer' },
      { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
    ]
    return [
      '/:locale(es|en)/waitlist/:page(confirm|place|referrals|leave)',
      '/:locale(es|en)/sign-in',
      '/:locale(es|en)/gyms/:path*',
      '/:locale(es|en)/subscriptions',
      '/:locale(es|en)/subscriptions/:path*',
    ].map((source) => ({ source, headers }))
  },
  images: {
    // No AVIF: encoding the landing's photos at once passes the container's 512 MB.
    formats: ['image/webp'],
    // Programme covers and the Pro photo have dark gradients that 75 smears.
    qualities: [75, 88],
  },
}

export default nextConfig
