// Shared article search helper used by /api/search and the MCP `search_articles` tool.
// Intentionally imports no reader/auth secrets (unlike /api/search's reader lookup).
import { getSearchClient, articleToSearchHit, ARTICLES_INDEX, type SearchEngine, type SearchHit } from '@/lib/search'
import { fetchAllGames, searchArticles } from '@/lib/payload'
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
 * Meilisearch when configured (EN, no game filter), falling back to the CMS (Postgres ILIKE
 * + matched game ids for acronym/title matching).
 */
export async function searchPublishedArticles(params: {
  query: SearchQuery
  limit: number
  locale: Locale
  withFacets?: boolean
  route?: string
}): Promise<ArticleSearchOutput> {
  const { query, limit, locale, withFacets = false, route = '/api/search' } = params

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
    const meili = await viaMeilisearch(query, limit, withFacets, locale)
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
