// The site's own audience measurement (2026-12-25): what a page is, and where
// a visit comes from. Pure and client-safe: the tracker (analytics-client.ts)
// and the tests use it. The numbers are kept by the CMS (apps/cms/src/analytics).

import { stripLocale } from './i18n/config'

/** What kind of page a path is, for the "pages by section" and "came from" counts. Pure, tested. */
export function pageKind(path: string): string {
  const bare = stripLocale(path.split(/[?#]/)[0] || '/')
  const [first = '', second = ''] = bare.split('/').filter(Boolean)
  if (!first) return 'home'
  if (first === 'article') return 'article'
  if (first === 'search') return 'search'
  if (first === 'game') return 'game'
  if (first === 'games' || first === 'platform') return 'games'
  if (first === 'conferences') return second ? 'conference' : 'category'
  if (first === 'esport') return second ? 'esport' : 'category'
  if (['news', 'leaks', 'reviews', 'previews'].includes(first)) return 'category'
  if (first === 'account') return 'account'
  if (first === 'u') return 'profile'
  if (first === 'tag' || first === 'author' || first === 'company') return 'tag'
  return 'other'
}

const SOURCES: Array<[RegExp, string]> = [
  [/(^|\.)news\.google\./, 'google-news'],
  [/(^|\.)google\./, 'google'],
  [/(^|\.)(bing|duckduckgo|qwant|ecosia|yahoo|brave|startpage|yandex)\./, 'search-engine'],
  [/(^|\.)(discord|discordapp)\.(com|gg)$/, 'discord'],
  [/(^|\.)instagram\.com$/, 'instagram'],
  [/(^|\.)(facebook|fb|messenger)\.com$/, 'facebook'],
  [/(^|\.)tiktok\.com$/, 'tiktok'],
  [/(^|\.)(x|twitter)\.com$|^t\.co$/, 'x'],
  [/(^|\.)reddit\.com$/, 'reddit'],
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'youtube'],
  [/(^|\.)(chatgpt\.com|openai\.com|perplexity\.ai|claude\.ai|gemini\.google\.com|copilot\.microsoft\.com)$/, 'ai'],
]

const UTM: Record<string, string> = {
  discord: 'discord',
  instagram: 'instagram',
  ig: 'instagram',
  facebook: 'facebook',
  fb: 'facebook',
  tiktok: 'tiktok',
  x: 'x',
  twitter: 'x',
  reddit: 'reddit',
  newsletter: 'newsletter',
  email: 'newsletter',
  youtube: 'youtube',
}

/**
 * Where a visit comes from: the `utm_source` we put on our own links first,
 * then the referrer's host, else "direct". Pure, tested.
 */
export function refSource(referrer: string, ownHost: string, utmSource?: string | null): string {
  const utm = (utmSource ?? '').trim().toLowerCase()
  if (utm) return UTM[utm] ?? 'other'
  if (!referrer) return 'direct'
  let host: string
  try {
    host = new URL(referrer).hostname.toLowerCase()
  } catch {
    return 'direct'
  }
  if (host === ownHost || host === `www.${ownHost}` || `www.${host}` === ownHost) return 'internal'
  return SOURCES.find(([re]) => re.test(host))?.[1] ?? 'other'
}

/** "Read to the end" needs at least this share of the estimated reading time. */
export const READ_MIN_SHARE = 1 / 3
/** And never less than this. */
export const READ_MIN_MS = 15_000

/** Is this reading done? The end reached, after enough time. Pure, tested. */
export function readDone(sawEnd: boolean, activeMs: number, minutes: number): boolean {
  if (!sawEnd) return false
  return activeMs >= Math.max(READ_MIN_MS, minutes * 60_000 * READ_MIN_SHARE)
}

const BOT = /bot|crawl|spider|slurp|headless|lighthouse|preview|fetch|monitor|uptime|curl|wget|python|axios/i

/** A robot or a script, by its User-Agent (the server drops their events). Pure, tested. */
export function isBot(userAgent: string | null): boolean {
  return !userAgent || BOT.test(userAgent)
}

/** The tools a JSON-RPC body calls (one message or a batch), for the MCP's counts. Pure, tested. */
export function mcpToolsCalled(body: unknown): string[] {
  const messages = Array.isArray(body) ? body : [body]
  return messages
    .map((m) => {
      const msg = m as { method?: unknown; params?: { name?: unknown } } | null
      return msg && msg.method === 'tools/call' && typeof msg.params?.name === 'string' ? msg.params.name : null
    })
    .filter((n): n is string => !!n && /^[a-z0-9_-]{1,40}$/i.test(n))
}
