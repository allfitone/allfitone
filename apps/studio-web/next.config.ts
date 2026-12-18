import path from 'node:path'

import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // Only the container build sets this; local builds keep the default output.
  ...(process.env.NEXT_OUTPUT === 'standalone'
    ? { output: 'standalone', outputFileTracingRoot: path.resolve(process.cwd(), '../..') }
    : {}),
  distDir: process.env.NEXT_DIST_DIR || '.next',
  poweredByHeader: false,
  // The landing's captures of the workspace are text: at the default 75 their
  // letters smear, so they ask for 90. Next 16 serves only the qualities listed.
  images: { qualities: [75, 90] },
  // Two root layouts leave no single one for an unmatched address to render in.
  experimental: { globalNotFound: true },
  async headers() {
    const noStore = [{ key: 'Cache-Control', value: 'private, no-store, max-age=0' }]
    return [{ source: '/organizations/:path*', headers: noStore }]
  },
}

export default nextConfig
