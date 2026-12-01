// ─── Shared Sentry options (CMS) ─────────────────────────────────────────────
// Imported by the server / edge init files so the two can't drift.

/**
 * Off when no DSN is set — `Sentry.init({ dsn: undefined })` is a no-op, so a
 * fresh clone and CI build with no Sentry account, matching how R2, Resend and
 * Meilisearch degrade elsewhere in this repo.
 *
 * Not `NEXT_PUBLIC_` on purpose: the CMS runs **server-side monitoring only**
 * (see `instrumentation.ts`), so the DSN never needs to reach a browser.
 */
export const SENTRY_DSN = process.env.SENTRY_DSN

const isDev = process.env.NODE_ENV === 'development'

/**
 * 2% of the requests traced (50% until 2026-12-01). The CMS isn't only the
 * editor's: every page the site renders asks it several times, the esport
 * syncs run every 10 minutes and the robots crawling thousands of esport
 * pages since 11-27 multiplied it all. November ended at the free plan's 5
 * million spans (the rest dropped). Errors are always sent, whatever this rate.
 */
export const TRACES_SAMPLE_RATE = isDev ? 1.0 : 0.02

export const SENTRY_ENVIRONMENT = process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV

/**
 * Explicit opt-out of automatic personal-data collection, mirroring the web app
 * (`apps/web/src/lib/sentry-shared.ts` — see the longer rationale there).
 *
 * It matters here too even though the CMS has no public visitors: request bodies
 * on this app carry draft article content and editor session data, and stack
 * frame variables can hold database rows.
 */
// No `as const`: it would make `httpBodies` a `readonly []`, which Sentry's
// `DataCollection` type rejects — it wants a mutable array.
export const NO_PII_DATA_COLLECTION = {
  userInfo: false,
  httpBodies: [],
  cookies: false,
  httpHeaders: { request: false, response: false },
  urlQueryParams: false,
  stackFrameVariables: false,
}
