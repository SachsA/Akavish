// ─── Shared Sentry options ───────────────────────────────────────────────────
// Imported by the client / server / edge init files so the three can't drift.

/**
 * Sentry is **off when no DSN is set** — `Sentry.init({ dsn: undefined })` is a
 * no-op. That keeps local dev and CI builds working with no account, the same
 * way R2, Resend and Meilisearch degrade elsewhere in this repo.
 */
export const SENTRY_DSN = process.env.NEXT_PUBLIC_SENTRY_DSN

const isDev = process.env.NODE_ENV === 'development'

/**
 * Share of requests captured as performance traces.
 *
 * Sentry's free tier allows 5 000 errors + 10 000 performance units a month,
 * and traces burn the latter fast — one page view can emit several spans. 10%
 * in production keeps the quota for errors, which are what actually matter;
 * raise it once there's a paid plan or a reason to profile.
 */
// 2% since 2026-12-01 (10% before): the robots crawling the esport pages
// pushed the organisation past the free plan's 5 million spans in November.
// Errors are always sent, whatever this rate.
export const TRACES_SAMPLE_RATE = isDev ? 1.0 : 0.02

export const SENTRY_ENVIRONMENT =
  process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ?? process.env.NODE_ENV

/**
 * Errors that are noise, not bugs: a reader navigating away mid-fetch, an ad
 * blocker killing a request, a browser extension throwing inside our page.
 * Left unfiltered these drown the real issues and eat the monthly quota.
 */
/**
 * Explicit opt-out of every automatic personal-data collection category.
 *
 * SDK v10's `dataCollection` defaults are permissive — `userInfo` (including
 * `ip_address`), cookies, request/response headers and bodies, and URL query
 * params are all collected unless disabled. The docs are ambiguous about what
 * applies when the option is omitted entirely (the deprecated `sendDefaultPii`
 * defaulted to `false`), and a GDPR question is not the place to rely on an
 * ambiguity.
 *
 * Setting it explicitly means `/privacy` can state exactly what leaves the site,
 * and that statement stays true if Sentry changes its defaults again. We lose
 * nothing: a stack trace and a URL path are enough to debug a public news site.
 *
 * ⚠️ Keep this in sync with the "Error monitoring" section of `/privacy` and
 * `/fr/privacy` — those pages promise this behaviour by name.
 */
// No `as const` here: it would make `httpBodies` a `readonly []`, which Sentry's
// `DataCollection` type rejects — it wants a mutable array.
export const NO_PII_DATA_COLLECTION = {
  userInfo: false,
  httpBodies: [],
  cookies: false,
  httpHeaders: { request: false, response: false },
  urlQueryParams: false,
  // Local variables can hold anything a reader typed. Not worth the risk.
  stackFrameVariables: false,
}

export const IGNORED_ERRORS = [
  'AbortError',
  'ResizeObserver loop limit exceeded',
  'ResizeObserver loop completed with undelivered notifications',
  // Chrome extensions and injected scripts
  /^chrome-extension:\/\//,
  /^moz-extension:\/\//,
  // Network blips that say nothing about our code
  'NetworkError when attempting to fetch resource',
  'Failed to fetch',
  'Load failed',
  // A promise rejected with a bare DOM Event instead of an Error: a script,
  // image or chunk that failed to load in the reader's browser (ad blocker,
  // extension, flaky network, a chunk asked for mid-deploy). No stack, nothing
  // of ours to fix.
  /Event `[^`]*` \(type=[^)]*\) captured as promise rejection/,
  // Clerk (sign-in) in a reader's browser it can't run in: its script blocked
  // or unreachable (a firewall, an ad blocker; AKAVISH-WEB-7), or a browser too
  // old for it (no isSecureContext; AKAVISH-WEB-5). The article still reads,
  // only signing in is unavailable there.
  /Failed to load Clerk/,
  /isSecureContext is not defined/,
  // A tab left open across a deploy calls a Server Action of the old build
  // (Clerk's sign-out, AKAVISH-WEB-8, 2026-12-21): the new server doesn't know
  // it (409). Only a stale tab, a reload fixes it; nothing of ours to fix.
  /UnrecognizedActionError/,
  /Server Action "[0-9a-f]+" was not found on the server/,
  // An MCP client's own mistake on /api/mcp (AKAVISH-WEB-9 and -A,
  // 2026-12-22/23): it gets its 4xx answer; Sentry's MCP integration reported
  // each one as a crash. Our own failures still show ("MCP request failed").
  /Not Acceptable: Client must accept/,
  /Unsupported protocol version/,
  /Invalid _meta envelope/,
]
