import path from 'node:path'

import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // Only the container build sets this; local builds keep the default output.
  ...(process.env.NEXT_OUTPUT === 'standalone'
    ? { output: 'standalone', outputFileTracingRoot: path.resolve(process.cwd(), '../..') }
    : {}),
  distDir: process.env.NEXT_DIST_DIR || '.next',
  poweredByHeader: false,
  // The captures of the landing ask for 90; without it here they are served at 75.
  images: { qualities: [75, 90] },
  // Two root layouts leave no single one for an unmatched address to render in.
  experimental: { globalNotFound: true },
  async headers() {
    const noStore = [{ key: 'Cache-Control', value: 'private, no-store, max-age=0' }]
    return [
      { source: '/organizations/:path*', headers: noStore },
      // The window of the setup is a page made to be framed, by Studio and nobody else.
      {
        source: '/setup/preview',
        headers: [{ key: 'Content-Security-Policy', value: "frame-ancestors 'self'" }],
      },
    ]
  },
}

export default nextConfig
