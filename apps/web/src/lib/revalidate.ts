// ─── On-demand revalidation ──────────────────────────────────────────────────
// Pages and CMS reads are cached (ISR). The CMS pings /api/revalidate after
// every public change with the cache tags of what changed (an article, its
// game, its tags…): only those drop, so a translation or a scout update
// doesn't rebuild the 1,600 other pages (2026-11-19: Vercel ISR writes and
// CPU, Neon transfer). The timers are only a safety net if a ping is lost:
// 5 min for lists, 1 h for the rest (`CACHE`).

import { timingSafeEqual } from 'node:crypto'

/** Cache tag on every CMS fetch (lib/payload.ts): dropping it flushes everything. */
export const CMS_TAG = 'cms'

/**
 * The cache tags a CMS read carries, besides CMS_TAG. Shared with the CMS's
 * hook (apps/cms/src/lib/revalidate-web.ts builds the same strings).
 */
export const TAGS = {
  /** Article lists: home, sections, feeds, sitemaps, search. */
  articles: 'articles',
  article: (slug: string) => `article:${slug}`,
  /** The games list: the library, the search, company and console pages. */
  games: 'games',
  game: (slug: string) => `game:${slug}`,
  /** Consoles, companies and tags lists (labels, filters, tag → page links). */
  taxonomy: 'taxonomy',
  tag: (slug: string) => `tag:${slug}`,
  author: (slug: string) => `author:${slug}`,
  company: (slug: string) => `company:${slug}`,
  platform: (slug: string) => `platform:${slug}`,
  /**
   * The sitemap's reads: never pinged, an hour (2026-12-10). It's 2.4 MB, and
   * on the articles tag every publication rewrote it at the next robot's visit;
   * new articles reach Google first through the news sitemap (5 min).
   */
  sitemap: 'sitemap',
  /** An article's "Read next" and previous / next cards: only an image change drops them. */
  extras: 'article-extras',
  /** Esport matches (PandaScore sync every 10 min, no ping: the 5 min timer). */
  esport: 'esport',
  /** The events calendar (/conferences/calendar), pinged on every event change. */
  events: 'events',
  /** One tournament page: pinged when the sync reads its bracket again (2026-11-25). */
  esportStage: (slug: string) => `esport-stage:${slug}`,
  /**
   * One esport page and its news block (2026-12-07): pinged by the CMS when
   * that player, team, competition or edition changes, or an article naming
   * it is saved. Before, these pages read the global `articles` tag, so every
   * article save made the 33,000 player and team pages stale and each robot
   * visit rebuilt one: ~95 % of the Vercel ISR writes.
   */
  esportPlayer: (slug: string) => `esport-player:${slug}`,
  esportTeam: (slug: string) => `esport-team:${slug}`,
  esportCompetition: (slug: string) => `esport-competition:${slug}`,
  /** An edition by its path, "<competition>/<edition>". */
  esportEdition: (path: string) => `esport-edition:${path}`,
  /** A team's matches (its page and its players'), by PandaScore team id: pinged when one changes. */
  esportTeamMatches: (pandaId: number | string) => `esport-team-matches:${pandaId}`,
} as const

/** How long a CMS read stays fresh without a ping, in seconds. */
export const CACHE = {
  /** Lists that change with every new article. */
  lists: 300,
  /** One document, or data a ping always refreshes. */
  details: 3600,
  /**
   * The esport pages (players, teams, competitions, editions): a day, as every
   * change to them is pinged (`TAGS.esportPlayer`…). The timer only catches a lost ping.
   */
  entity: 86_400,
  /**
   * Team and player pages: two days (2026-12-10). Robots crawl ~30,000 of them
   * a day, mostly unchanged since the last visit: ~90 % of the ISR writes at a
   * day. Every change is pinged; what depends on the date server-side (a match
   * never started leaving "next matches", a 60-day spoiler veil, "former team"
   * after a year) can lag up to two days. Dates are drawn in the browser.
   */
  roster: 172_800,
  /**
   * Not cached at all: a player's page (2026-12-15). Robots read ~23,000 of
   * them a day, each about once, so each read rebuilt and stored a page that
   * nobody read again (56 % of the ISR writes). Built on each visit instead,
   * from the CMS: a fraction of a second more on the first view, always fresh.
   */
  none: 0,
  /** The sitemap (TAGS.sitemap). */
  sitemap: 3600,
} as const

/** More tags than this in one ping: the CMS asks for a full refresh instead. */
export const MAX_TAGS = 100

/**
 * The tags a ping asks to drop, checked: short strings of the shapes above.
 * Anything else is ignored (a full flush happens when none is valid).
 */
export function cleanTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return [
    ...new Set(
      raw.filter(
        (t): t is string =>
          typeof t === 'string' &&
          /^(articles|article-extras|games|taxonomy|events|(article|game|tag|author|company|platform|esport-stage|esport-player|esport-team|esport-competition|esport-team-matches):[\w.~%-]{1,200}|esport-edition:[\w.~%-]{1,160}\/[\w.~%-]{1,160})$/i.test(t),
      ),
    ),
  ].slice(0, MAX_TAGS)
}

/** Constant-time check of the shared secret. False when no secret is configured. */
export function isValidSecret(given: string | null, expected: string | undefined): boolean {
  if (!expected || !given) return false
  const a = Buffer.from(given)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}
