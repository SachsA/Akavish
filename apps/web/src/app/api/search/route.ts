import { NextRequest, NextResponse } from 'next/server'
import type { GameHit, SearchResponse } from '@/lib/search'
import { searchPublishedArticles } from '@/lib/article-search'
import { fetchGameName, searchCategoryCounts, searchEntities } from '@/lib/payload'
import { readersConfigured, searchReaders } from '@/lib/readers'
import { CATEGORIES } from '@/lib/categories'
import { parseSearchQuery, SEARCH_PAGE_SIZE } from '@/lib/search-query'
import { log } from '@/lib/log'
import type { Locale } from '@/lib/i18n/config'
import { clientIp, publicCache, rateLimit, tooManyRequests } from '@/lib/rate-limit'

// Site search. Since 2026-12-22 the CMS's own search answers first
// (apps/cms/src/search/semantic-search.ts, through READER_API_SECRET): by
// meaning on the results page, by keywords for the header's suggestions
// (`suggest=1`, no AI call a keystroke). If it fails, the older backends:
//
//  1. **Meilisearch** when MEILISEARCH_HOST is set — typo-tolerant, ranked by
//     relevance. Proxied server-side so the API key never reaches the browser.
//  2. **The CMS (Postgres ILIKE)** otherwise — every word of the query in the
//     title, the excerpt, the game's name or a tag's name, newest first. No extra
//     infrastructure, so search works out of the box on a fresh clone and in
//     production without a paid search service.
//
// Meilisearch failures also fall through to the CMS: a degraded search beats a
// broken one, and the search box sits in the global header on every page.
//
// Query params: q, category (CMS value), game (slug), page, limit (≤ 50),
// facets=1 (results per category, for the /search chips), games=1 (matching
// games: the header suggestions, and the games shown first on /search),
// gamesLimit (≤ 24, default 3), lang (fr: results in French).
//
// Games are matched by name and initials ("GTA" → Grand Theft Auto VI,
// lib/game-match.ts), and the articles about the best of them count as
// results too, whatever their title says.

const CATEGORY_VALUES = CATEGORIES.map((c) => c.value)

export async function GET(req: NextRequest) {
  // Search is the one endpoint that runs database queries per distinct input,
  // so it gets its own limit (cached repeats don't count, see publicCache).
  // 60 a minute leaves room for the header suggestions, which fire as you type.
  const limited = rateLimit(`search:${clientIp(req)}`, 60, 60_000)
  if (!limited.ok) {
    log.warn('rate limited', { route: '/api/search' }) // no IP in logs: personal data
    return tooManyRequests(limited.retryAfter)
  }

  const { searchParams } = new URL(req.url)
  const query = parseSearchQuery(searchParams)
  const rawLimit = Number(searchParams.get('limit') ?? SEARCH_PAGE_SIZE)
  const limit =
    Number.isInteger(rawLimit) && rawLimit >= 1 ? Math.min(rawLimit, 50) : SEARCH_PAGE_SIZE
  const withFacets = searchParams.get('facets') === '1'
  const withGames = searchParams.get('games') === '1'
  const rawGamesLimit = Number(searchParams.get('gamesLimit') ?? 3)
  const gamesLimit = Number.isInteger(rawGamesLimit) && rawGamesLimit >= 1 ? Math.min(rawGamesLimit, 24) : 3
  // The page's language (`lang=fr` from /fr pages): results come back in it.
  const locale: Locale = searchParams.get('lang') === 'fr' ? 'fr' : 'en'

  if (!query.q) {
    const empty: SearchResponse = {
      query: '',
      hits: [],
      total: 0,
      page: 1,
      totalPages: 0,
      engine: 'cms',
    }
    return NextResponse.json(empty)
  }

  // Side lookups never break the search itself: no games or no chip label at worst.
  // Consoles and studios the query names: their pages come first.
  const entitiesPromise = withGames ? searchEntities(query.q, 3).catch(() => []) : Promise.resolve(undefined)
  // Readers by their public name (2026-12-21, Alex: "chercher un utilisateur dans la
  // barre de recherche, comme tout le reste"): their profiles, after the pages above.
  const readersPromise =
    withGames && query.q.length >= 2 && readersConfigured()
      ? searchReaders(query.q)
          .then((list) =>
            list.slice(0, 3).map((r) => ({ kind: 'reader' as const, path: `/u/${r.handle}`, name: r.name }))
          )
          .catch(() => [])
      : Promise.resolve([])
  const gameNamePromise = query.game
    ? fetchGameName(query.game).catch(() => null)
    : Promise.resolve(null)

  let searchResult: Awaited<ReturnType<typeof searchPublishedArticles>>
  let facets: Record<string, number> | undefined

  try {
    searchResult = await searchPublishedArticles({
      query,
      limit,
      locale,
      withFacets,
      route: '/api/search',
      // The header's suggestions (suggest=1): keywords, instant; the results page: meaning.
      kind: searchParams.get('suggest') === '1' ? 'suggest' : 'full',
    })
    facets = searchResult.facets
    if (withFacets && !facets) {
      facets = await searchCategoryCounts(query.q, CATEGORY_VALUES, query.game, searchResult.gameIds)
    }
  } catch (error) {
    // Only reachable if the CMS itself is unreachable, in which case the whole
    // site is already degraded.
    log.error('search failed', { route: '/api/search', error })
    return NextResponse.json(
      { message: 'Search failed', status: 502 },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  const games: GameHit[] | undefined = withGames
    ? searchResult.matchedGames.slice(0, gamesLimit).map((g) => ({ slug: g.slug, name: g.name, cover: g.cover }))
    : undefined
  const gameName = await gameNamePromise
  const entities = [...((await entitiesPromise) ?? []), ...(await readersPromise)]
  const body: SearchResponse = {
    query: query.q,
    hits: searchResult.hits,
    total: searchResult.total,
    page: searchResult.page,
    totalPages: searchResult.totalPages,
    engine: searchResult.engine,
    ...(facets ? { facets } : {}),
    ...(games ? { games } : {}),
    ...(entities?.length ? { entities } : {}),
    ...(gameName ? { gameName } : {}),
  }
  return NextResponse.json(body, { headers: publicCache(60) })
}
