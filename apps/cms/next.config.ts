import { withPayload } from '@payloadcms/next/withPayload'
import { withSentryConfig } from '@sentry/nextjs/config'
import path from 'node:path'
import type { NextConfig } from 'next'
// `NEXT_OUTPUT=standalone` (set only by the Dockerfile) emits a self-contained
// server in .next/standalone. Vercel/Railway builds don't set it and are
// unchanged. The tracing root is the monorepo root so workspace packages and
// the hoisted pnpm store are included.
const standalone =
  process.env.NEXT_OUTPUT === 'standalone'
    ? { output: 'standalone' as const, outputFileTracingRoot: path.resolve(process.cwd(), '../..') }
    : {}

const nextConfig: NextConfig = {
  ...standalone,
  // Saving an article in /admin is a Server Action: the whole document goes up
  // in one body. The TGA live page (115 announcements, English and French,
  // ~450 KB of JSON) went over Next's 1 MB default (AKAVISH-CMS-2, 2026-12-11).
  experimental: {
    serverActions: { bodySizeLimit: '10mb' },
  },
  images: {
    localPatterns: [
      {
        pathname: '/api/media/file/**',
      },
    ],
  },
  webpack: (webpackConfig) => {
    webpackConfig.resolve.extensionAlias = {
      '.cjs': ['.cts', '.cjs'],
      '.js': ['.ts', '.tsx', '.js', '.jsx'],
      '.mjs': ['.mts', '.mjs'],
    }

    return webpackConfig
  },
}

// Order matters: Payload wraps the config first (it owns the admin routes and
// the server-package bundling), then Sentry wraps the result.
//
// No `tunnelRoute` here, unlike the web app — the CMS has no browser SDK, so
// there are no client requests for an ad blocker to intercept.
export default withSentryConfig(
  withPayload(nextConfig, { devBundleServerPackages: false }),
  {
    org: process.env.SENTRY_ORG,
    project: process.env.SENTRY_PROJECT_CMS,
    authToken: process.env.SENTRY_AUTH_TOKEN,
    silent: !process.env.CI,
    bundleSizeOptimizations: { excludeDebugStatements: true },
  }
)
