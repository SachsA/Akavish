// Shared article search helper used by /api/search and the MCP `search_articles` tool.
// Intentionally imports no reader/auth secrets (unlike /api/search's reader lookup).
import { getSearchClient, articleToSearchHit, ARTICLES_INDEX, type SearchEngine, type SearchHit } from '@/lib/search'
import { fetchAllGames, fetchArticlesByIds, searchArticles } from '@/lib/payload'
import type { LibraryGame } from '@/lib/game-library'
import { matchGames } from '@/lib/game-match'
import type { SearchQuery } from '@/lib/search-query'
import { log } from '@/lib/log'
import type { Locale } from '@/lib/i18n/config'

export interface ArticleSearchPage {
  hits: SearchHit[]
  total: number
  page: number
  totalPages: number
}

export interface ArticleSearchOutput extends ArticleSearchPage {
  engine: SearchEngine
  facets?: Record<string, number>
  /** Games matched in memory ("GTA" → Grand Theft Auto VI). */
  matchedGames: LibraryGame[]
  /** Top 5 matched game ids used on the CMS path (empty when narrowed to one game). */
  gameIds: string[]
}

async function viaCms(
  query: SearchQuery,
  limit: number,
  locale: Locale,
  gameIds: string[]
): Promise<ArticleSearchPage> {
  const res = await searchArticles({ ...query, limit, locale, gameIds })
  return {
    hits: res.articles.map(articleToSearchHit),
    total: res.total,
    page: res.page,
    totalPages: res.totalPages,
  }
}

const CMS_URL = process.env.CMS_URL ?? 'http://localhost:3001'

/**
 * The CMS's search (2026-12-22, apps/cms/src/search/semantic-search.ts): by
 * meaning for a results page, by keywords for the as-you-type suggestions
 * (and when nothing is close enough in meaning). Ids in rank order, then the
 * articles fetched like any list. Null when READER_API_SECRET isn't set (a
 * fresh clone): the old search answers.
 */
async function viaSemantic(
  query: SearchQuery,
  limit: number,
  locale: Locale,
  kind: 'full' | 'suggest',
  withFacets: boolean
): Promise<(ArticleSearchPage & { engine: SearchEngine; facets?: Record<string, number> }) | null> {
  const secret = process.env.READER_API_SECRET
  if (!secret) return null
  const qs = new URLSearchParams({ q: query.q, kind, page: String(query.page), limit: String(limit) })
  if (query.category) qs.set('category', query.category)
  if (query.game) qs.set('game', query.game)
  if (withFacets) qs.set('facets', '1')
  const res = await fetch(`${CMS_URL}/api/reader-api/search/articles?${qs.toString()}`, {
    headers: { authorization: `Bearer ${secret}` },
    // Same query, same answer for a minute (the route's CDN cache does the rest).
    next: { revalidate: 60 },
    signal: AbortSignal.timeout(8_000),
  })
  if (!res.ok) throw new Error(`CMS search responded ${res.status}`)
  const body = (await res.json()) as {
    ids: number[]
    total: number
    page: number
    totalPages: number
    engine: 'semantic' | 'keywords'
    facets?: Record<string, number>
  }
  const articles = await fetchArticlesByIds(body.ids, locale)
  return {
    hits: articles.map(articleToSearchHit),
    total: body.total,
    page: body.page,
    totalPages: Math.max(1, body.totalPages),
    engine: body.engine,
    ...(body.facets ? { facets: body.facets } : {}),
  }
}

/** One article and its passage closest in meaning to a query (the MCP's semantic_search). */
export interface PassageHit {
  id: number
  slug: string
  title: string
  locale: string
  position: number
  text: string
  score: number
}

/**
 * The articles closest in meaning to `q`, each with its best passage (the
 * CMS's /reader-api/search/passages). Throws when the CMS's search is
 * unavailable (no READER_API_SECRET, nothing indexed, Voyage down).
 */
export async function searchPassages(q: string, limit = 5): Promise<PassageHit[]> {
  const secret = process.env.READER_API_SECRET
  if (!secret) throw new Error('READER_API_SECRET is not set')
  const qs = new URLSearchParams({ q, limit: String(limit) })
  const res = await fetch(`${CMS_URL}/api/reader-api/search/passages?${qs.toString()}`, {
    headers: { authorization: `Bearer ${secret}` },
    next: { revalidate: 60 },
    signal: AbortSignal.timeout(8_000),
  })
  if (!res.ok) throw new Error(`CMS passages responded ${res.status}`)
  return ((await res.json()) as { hits: PassageHit[] }).hits
}

async function viaMeilisearch(
  query: SearchQuery,
  limit: number,
  withFacets: boolean,
  locale: Locale
): Promise<(ArticleSearchPage & { facets?: Record<string, number> }) | null> {
  const client = getSearchClient()
  // The index only stores the game's name, not its slug: a game filter goes
  // to the CMS, which has both. Same for French: the index is English only.
  if (!client || query.game || locale !== 'en') return null
  const res = await client.index(ARTICLES_INDEX).search(query.q, {
    limit,
    offset: (query.page - 1) * limit,
    filter: query.category ? `category = "${query.category}"` : undefined,
    facets: withFacets ? ['category'] : undefined,
    attributesToRetrieve: ['id', 'slug', 'title', 'excerpt', 'category', 'author', 'game', 'coverImage'],
  })
  const total = res.estimatedTotalHits ?? res.hits.length
  return {
    hits: res.hits as SearchHit[],
    total,
    page: query.page,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    // With a category filter the distribution only covers that category, so
    // the chips would lie: let the CMS count instead.
    facets: withFacets && !query.category ? res.facetDistribution?.category : undefined,
  }
}

/**
 * Search published articles using the exact same backend resolution as /api/search:
 * the CMS's semantic search (`kind: 'full'`, the default) or keyword search
 * (`'suggest'`, the header's suggestions); if it's unavailable, Meilisearch when
 * configured (EN, no game filter), else the CMS's Postgres ILIKE + matched game ids.
 */
export async function searchPublishedArticles(params: {
  query: SearchQuery
  limit: number
  locale: Locale
  withFacets?: boolean
  route?: string
  kind?: 'full' | 'suggest'
}): Promise<ArticleSearchOutput> {
  const { query, limit, locale, withFacets = false, route = '/api/search', kind = 'full' } = params

  // Side lookup never breaks search itself.
  const matchedGames = await fetchAllGames()
    .then((all) => matchGames(all, query.q, 24))
    .catch(() => [])
  // The articles about the 5 best-matching games count as results (not when
  // the search is already narrowed to one game).
  const gameIds = query.game ? [] : matchedGames.slice(0, 5).map((g) => g.id)

  let page: ArticleSearchPage | null = null
  let facets: Record<string, number> | undefined
  let engine: SearchEngine = 'cms'

  try {
    const semantic = await viaSemantic(query, limit, locale, kind, withFacets)
    if (semantic) {
      const { facets: distribution, engine: used, ...rest } = semantic
      page = rest
      facets = distribution
      engine = used
    }
  } catch (error) {
    log.warn('semantic search failed, falling back', { route, error })
  }

  try {
    const meili = page ? null : await viaMeilisearch(query, limit, withFacets, locale)
    if (meili) {
      const { facets: distribution, ...rest } = meili
      page = rest
      facets = distribution
      engine = 'meilisearch'
    }
  } catch (error) {
    // Index missing (never reindexed), instance down, bad key… — don't fail
    // the request, just use the CMS below.
    log.warn('meilisearch failed, falling back to the CMS', { route, error })
  }

  if (!page) {
    page = await viaCms(query, limit, locale, gameIds)
  }

  return {
    ...page,
    engine,
    ...(facets ? { facets } : {}),
    matchedGames,
    gameIds,
  }
}
