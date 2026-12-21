// MCP tools for Akavish games: search_games, get_game, list_upcoming_releases.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { formatRelease, period, type Release } from '@/lib/game-library'
import { matchGames } from '@/lib/game-match'
import { log } from '@/lib/log'
import { blendTtb } from '@/lib/my-games'
import {
  fetchAllGames,
  fetchAllPlatforms,
  fetchArticles,
  fetchGameBySlug,
  fetchGameStats,
  TTB_MIN_COUNT,
} from '@/lib/payload'
import { sortPlatforms, type PlatformInfo } from '@/lib/platforms'
import { onPlatform, releaseRows } from '@/lib/release-calendar'
import { TAGS } from '@/lib/revalidate'
import {
  categoryLabel,
  langSchema,
  publicUrl,
  READ_ONLY_ANNOTATIONS,
  slugSchema,
  toolError,
  toolSuccess,
} from './shared'

export const GAME_SEARCH_LIMIT_DEFAULT = 10
export const GAME_SEARCH_LIMIT_MAX = 25
export const RELEASES_LIMIT_DEFAULT = 25
export const RELEASES_LIMIT_MAX = 50
export const RELEASES_DEFAULT_DAYS = 30
export const RELEASES_MAX_DAYS = 366

const DAY_MS = 86_400_000
// Release dates come from official announcements (the scout's merges) and IGDB.com, which must stay credited.
export const RELEASE_SOURCE = 'Akavish (official announcements) + IGDB.com'

/** Console names for the text summary ("PS5, Switch 2"); the structured output keeps the slugs. */
export function platformNames(slugs: readonly string[], allPlatforms: readonly PlatformInfo[]): string {
  return slugs.map((slug) => allPlatforms.find((p) => p.value === slug)?.short ?? slug).join(', ')
}
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const PLATFORM_SLUG_RE = /^[a-z0-9-]{1,40}$/
const PRECISION_RANK: Record<Release['precision'], number> = { day: 0, month: 1, quarter: 2, year: 3, tba: 4 }

const gameSummarySchema = z.object({
  slug: z.string(),
  name: z.string(),
  cover: z.string().nullable(),
  releaseDate: z.string().nullable(),
  platforms: z.array(z.string()),
  url: z.string(),
})

const searchGamesOutputSchema = z.object({
  query: z.string(),
  lang: z.enum(['en', 'fr']),
  games: z.array(gameSummarySchema),
})

const getGameOutputSchema = z.object({
  slug: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  genre: z.array(z.string()),
  developers: z.array(z.object({ slug: z.string(), name: z.string() })),
  publishers: z.array(z.object({ slug: z.string(), name: z.string() })),
  releases: z.array(
    z.object({
      date: z.string().nullable(),
      precision: z.enum(['day', 'month', 'quarter', 'year', 'tba']),
      platforms: z.array(z.string()),
    })
  ),
  releaseSource: z.string().nullable(),
  timeToBeat: z
    .object({
      main: z.number().nullable(),
      extras: z.number().nullable(),
      complete: z.number().nullable(),
      withDlc: z.number().nullable(),
      count: z.number(),
      igdbCount: z.number(),
      akavishRuns: z.number(),
      source: z.string(),
    })
    .nullable(),
  parentGame: z.object({ slug: z.string(), name: z.string() }).nullable(),
  recentArticles: z.array(
    z.object({
      slug: z.string(),
      title: z.string(),
      category: z.string(),
      publishedAt: z.string().nullable(),
      url: z.string(),
    })
  ),
  url: z.string(),
})

const upcomingReleaseItemSchema = z.object({
  name: z.string(),
  slug: z.string(),
  date: z.string(),
  precision: z.enum(['day', 'month', 'quarter', 'year']),
  platforms: z.array(z.string()),
  url: z.string(),
})

const listUpcomingReleasesOutputSchema = z.object({
  from: z.string(),
  to: z.string(),
  platform: z.string().nullable(),
  lang: z.enum(['en', 'fr']),
  total: z.number(),
  source: z.string(),
  releases: z.array(upcomingReleaseItemSchema),
})

/** Validate a strict calendar date (`YYYY-MM-DD`) and return UTC midnight timestamp. */
export function parseIsoDate(raw: string): { date: string; ms: number } | null {
  const value = raw.trim().slice(0, 10)
  if (!ISO_DATE_RE.test(value)) return null
  const [y, m, d] = value.split('-').map(Number)
  const ms = Date.UTC(y, m - 1, d)
  const check = new Date(ms).toISOString().slice(0, 10)
  return check === value ? { date: value, ms } : null
}

/** Resolve `[from, to]` for `list_upcoming_releases` (default: next 30 days, max 1 year). */
export function resolveReleaseWindow(
  fromInput?: string,
  toInput?: string,
  todayIso: string = new Date().toISOString().slice(0, 10)
): { ok: true; from: string; to: string } | { ok: false; error: string } {
  const fromParsed = fromInput ? parseIsoDate(fromInput) : parseIsoDate(todayIso)
  if (!fromParsed) {
    return { ok: false, error: 'Invalid "from" date. Use ISO format YYYY-MM-DD (e.g. 2027-01-01).' }
  }

  let toParsed: { date: string; ms: number } | null
  if (toInput) {
    toParsed = parseIsoDate(toInput)
    if (!toParsed) {
      return { ok: false, error: 'Invalid "to" date. Use ISO format YYYY-MM-DD (e.g. 2027-01-31).' }
    }
  } else {
    const defaultTo = new Date(fromParsed.ms + RELEASES_DEFAULT_DAYS * DAY_MS).toISOString().slice(0, 10)
    toParsed = parseIsoDate(defaultTo)
  }

  if (!toParsed) {
    return { ok: false, error: 'Unable to compute release window.' }
  }
  if (toParsed.ms < fromParsed.ms) {
    return { ok: false, error: '"to" date must be on or after "from" date.' }
  }
  const spanDays = Math.round((toParsed.ms - fromParsed.ms) / DAY_MS)
  if (spanDays > RELEASES_MAX_DAYS) {
    return { ok: false, error: `Date range cannot exceed 1 year (${RELEASES_MAX_DAYS} days).` }
  }

  return { ok: true, from: fromParsed.date, to: toParsed.date }
}

/**
 * Filter and sort non-DLC releases whose possible date window overlaps `[from, to]`.
 * Reuses `period()` from `lib/game-library.ts` and `releaseRows`/`onPlatform` from
 * `lib/release-calendar.ts` (matching the site's sort order: firm dates before vague
 * periods around them).
 */
export function filterReleasesInWindow(
  games: Parameters<typeof releaseRows>[0],
  from: string,
  to: string,
  platform: string | undefined,
  locale: 'en' | 'fr',
  allPlatforms: PlatformInfo[]
) {
  const rows = onPlatform(releaseRows(games), platform)
  return rows
    .flatMap((row) => {
      const p = period(row.release)
      if (!p || !row.release.date || row.release.precision === 'tba') return []
      // Window overlap: release starts on/before `to` and ends on/after `from`.
      if (p[0] > to || p[1] < from) return []
      return [{ row, period: p }]
    })
    .sort(
      (a, b) =>
        a.period[1].localeCompare(b.period[1]) ||
        PRECISION_RANK[a.row.release.precision] - PRECISION_RANK[b.row.release.precision] ||
        (a.row.release.date ?? '').localeCompare(b.row.release.date ?? '') ||
        a.row.game.name.localeCompare(b.row.game.name, locale)
    )
    .map(({ row }) => ({
      name: row.game.name,
      slug: row.game.slug,
      date: row.release.date!,
      precision: row.release.precision as 'day' | 'month' | 'quarter' | 'year',
      platforms: sortPlatforms(row.release.platforms, allPlatforms),
      url: publicUrl(locale, `/game/${row.game.slug}`),
    }))
}

export function registerGameTools(server: McpServer): void {
  server.registerTool(
    'search_games',
    {
      title: 'Search games',
      description:
        'Find video games on akavish.gg by name or acronym (e.g. "GTA", "LoL", "CS2", "BOTW"). DLCs are excluded, matching the site library. Read-only.',
      inputSchema: {
        query: z.string().trim().min(1).max(100).describe('Game title or acronym to search for.'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(GAME_SEARCH_LIMIT_MAX)
          .default(GAME_SEARCH_LIMIT_DEFAULT)
          .describe(
            `Maximum number of games to return (default ${GAME_SEARCH_LIMIT_DEFAULT}, max ${GAME_SEARCH_LIMIT_MAX}).`
          ),
        lang: langSchema,
      },
      outputSchema: searchGamesOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ query, limit, lang }) => {
      try {
        const [allGames, allPlatforms] = await Promise.all([
          fetchAllGames(),
          fetchAllPlatforms().catch(() => [] as PlatformInfo[]),
        ])
        const matched = matchGames(allGames, query, limit)
        const games = matched.map((g) => ({
          slug: g.slug,
          name: g.name,
          cover: g.cover ?? null,
          releaseDate: g.releaseDate ?? null,
          platforms: sortPlatforms([...new Set(g.releases.flatMap((r) => r.platforms))], allPlatforms),
          url: publicUrl(lang, `/game/${g.slug}`),
        }))

        const text = games.length
          ? [
              `Found ${games.length} game(s) matching "${query}":`,
              '',
              ...games.map((g, i) => {
                const meta = [g.releaseDate?.slice(0, 10), platformNames(g.platforms, allPlatforms)]
                  .filter(Boolean)
                  .join(' · ')
                return `${i + 1}. ${g.name}${meta ? ` (${meta})` : ''}\n   Slug: ${g.slug} | URL: ${g.url}`
              }),
            ].join('\n')
          : `No games found matching "${query}".`

        return toolSuccess(text, { query, lang, games })
      } catch (error) {
        log.error('MCP tool failed', { tool: 'search_games', error })
        return toolError('Unable to search games right now. Please try again later.')
      }
    }
  )

  server.registerTool(
    'get_game',
    {
      title: 'Get game',
      description:
        'Get the full page details of a game on akavish.gg by slug: description, genre, developers, publishers, per-platform releases, blended time to beat (IGDB + Akavish players when shown on the site), parent game if DLC, and the 5 latest articles covering it. Read-only.',
      inputSchema: {
        slug: slugSchema.describe('Game slug (the part after /game/ in an akavish.gg URL).'),
        lang: langSchema,
      },
      outputSchema: getGameOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ slug, lang }) => {
      try {
        const game = await fetchGameBySlug(slug, lang)
        if (!game) {
          return toolError(`No game found with slug "${slug}".`)
        }

        const [stats, allPlatforms, articleRes] = await Promise.all([
          fetchGameStats(game.id, slug).catch(() => null),
          fetchAllPlatforms().catch(() => [] as PlatformInfo[]),
          fetchArticles({ gameId: game.id, limit: 5, page: 1, locale: lang, cacheTags: [TAGS.game(slug)] }).catch(
            () => null
          ),
        ])

        const igdbCount = game.timeToBeat?.count ?? 0
        const akavishRuns = (stats?.mainRuns ?? 0) + (stats?.extrasRuns ?? 0) + (stats?.completeRuns ?? 0)
        const blended = blendTtb(game.timeToBeat ?? null, stats)
        const withDlc = stats?.withDlcRuns ? (stats.withDlc ?? null) : null
        const showTtb = Boolean((blended && blended.count >= TTB_MIN_COUNT) || withDlc)
        const ttbSource =
          igdbCount > 0 && akavishRuns > 0
            ? 'IGDB.com + Akavish players'
            : igdbCount > 0
              ? 'IGDB.com'
              : 'Akavish players'

        const timeToBeat = showTtb
          ? {
              main: blended && blended.count >= TTB_MIN_COUNT ? blended.main : null,
              extras: blended && blended.count >= TTB_MIN_COUNT ? blended.extras : null,
              complete: blended && blended.count >= TTB_MIN_COUNT ? blended.complete : null,
              withDlc,
              count: blended && blended.count >= TTB_MIN_COUNT ? blended.count : akavishRuns,
              igdbCount,
              akavishRuns,
              source: ttbSource,
            }
          : null

        const releases = game.releases.map((r) => ({
          date: r.date,
          precision: r.precision,
          platforms: sortPlatforms(r.platforms, allPlatforms),
        }))

        const recentArticles = (articleRes?.data ?? []).map((a) => ({
          slug: a.slug,
          title: a.title,
          category: a.category,
          publishedAt: a.publishedAt ?? null,
          url: publicUrl(lang, `/article/${a.slug}`),
        }))

        const url = publicUrl(lang, `/game/${game.slug}`)
        const releaseSource = releases.length > 0 ? RELEASE_SOURCE : null

        const lines: string[] = [`# ${game.name}`, `URL: ${url}`]
        if (game.parent)
          lines.push(`DLC / expansion of: ${game.parent.name} (${publicUrl(lang, `/game/${game.parent.slug}`)})`)
        if (game.genre.length) lines.push(`Genre: ${game.genre.join(', ')}`)
        if (game.developers.length) lines.push(`Developers: ${game.developers.map((c) => c.name).join(', ')}`)
        if (game.publishers.length) lines.push(`Publishers: ${game.publishers.map((c) => c.name).join(', ')}`)
        if (game.description) lines.push(`\n${game.description}`)
        if (releases.length) {
          lines.push(`\nReleases (source: ${RELEASE_SOURCE}):`)
          for (const r of releases) {
            lines.push(`- ${formatRelease(r, lang)}: ${platformNames(r.platforms, allPlatforms)}`)
          }
        }
        if (timeToBeat) {
          const parts = [
            timeToBeat.main != null ? `Main: ${timeToBeat.main} h` : null,
            timeToBeat.extras != null ? `Main + Extras: ${timeToBeat.extras} h` : null,
            timeToBeat.complete != null ? `Completionist: ${timeToBeat.complete} h` : null,
            timeToBeat.withDlc != null ? `With DLC: ${timeToBeat.withDlc} h` : null,
          ].filter(Boolean)
          lines.push(`\nTime to beat (${parts.join(' · ')}; source: ${timeToBeat.source})`)
        }
        if (recentArticles.length) {
          lines.push(`\nLatest articles:`)
          for (const a of recentArticles) {
            lines.push(
              `- ${a.title} (${categoryLabel(a.category)}, ${a.publishedAt?.slice(0, 10) ?? 'date unknown'}): ${a.url}`
            )
          }
        }

        return toolSuccess(lines.join('\n'), {
          slug: game.slug,
          name: game.name,
          description: game.description ?? null,
          genre: game.genre,
          developers: game.developers,
          publishers: game.publishers,
          releases,
          releaseSource,
          timeToBeat,
          parentGame: game.parent ? { slug: game.parent.slug, name: game.parent.name } : null,
          recentArticles,
          url,
        })
      } catch (error) {
        log.error('MCP tool failed', { tool: 'get_game', error })
        return toolError('Unable to load this game right now. Please try again later.')
      }
    }
  )

  server.registerTool(
    'list_upcoming_releases',
    {
      title: 'List upcoming releases',
      description:
        'List video game releases within a date range (default: next 30 days, max 1 year), optionally filtered by platform slug (e.g. "ps5", "switch-2", "pc", "xbox-series"). Excludes DLCs, matching the site release calendar. Sorted by release period (firm dates before vaguer periods). Read-only.',
      inputSchema: {
        from: z.string().trim().optional().describe('Start date in ISO format YYYY-MM-DD (default: today UTC).'),
        to: z
          .string()
          .trim()
          .optional()
          .describe(
            `End date in ISO format YYYY-MM-DD (default: ${RELEASES_DEFAULT_DAYS} days after "from", max 1 year).`
          ),
        platform: z
          .string()
          .trim()
          .toLowerCase()
          .regex(PLATFORM_SLUG_RE, 'Platform must be a valid console slug (e.g. "ps5", "pc", "switch-2").')
          .optional()
          .describe('Optional console slug filter (e.g. "ps5", "pc", "switch-2", "xbox-series").'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(RELEASES_LIMIT_MAX)
          .default(RELEASES_LIMIT_DEFAULT)
          .describe(
            `Maximum number of releases to return (default ${RELEASES_LIMIT_DEFAULT}, max ${RELEASES_LIMIT_MAX}).`
          ),
        lang: langSchema,
      },
      outputSchema: listUpcomingReleasesOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ from, to, platform, limit, lang }) => {
      const window = resolveReleaseWindow(from, to)
      if (!window.ok) {
        return toolError(window.error)
      }

      try {
        const [allGames, allPlatforms] = await Promise.all([
          fetchAllGames(),
          fetchAllPlatforms().catch(() => [] as PlatformInfo[]),
        ])
        const allMatches = filterReleasesInWindow(allGames, window.from, window.to, platform, lang, allPlatforms)
        const releases = allMatches.slice(0, limit)

        const header = `Releases from ${window.from} to ${window.to}${platform ? ` on ${platform}` : ''} (showing ${releases.length} of ${allMatches.length}, source: ${RELEASE_SOURCE}):`
        const text = releases.length
          ? [
              header,
              '',
              ...releases.map((r, i) => {
                const label = formatRelease({ date: r.date, precision: r.precision, platforms: r.platforms }, lang)
                return `${i + 1}. ${r.name}: ${label} (${platformNames(r.platforms, allPlatforms)})\n   URL: ${r.url}`
              }),
            ].join('\n')
          : `${header}\n\nNo releases found in this period.`

        return toolSuccess(text, {
          from: window.from,
          to: window.to,
          platform: platform ?? null,
          lang,
          total: allMatches.length,
          source: RELEASE_SOURCE,
          releases,
        })
      } catch (error) {
        log.error('MCP tool failed', { tool: 'list_upcoming_releases', error })
        return toolError('Unable to list upcoming releases right now. Please try again later.')
      }
    }
  )
}
