// ─── Payload REST helpers ────────────────────────────────────────────────────
// The CMS (standalone Payload) exposes a REST API at CMS_URL/api.
// These helpers fetch from it and normalise Payload's response shape into the
// shared `Article` type the frontend (and mobile) consume.

import type { Article, PaginatedResponse } from '@akavish/types'
import type { RawAchievement } from './achievements'
import type { PlayerStats } from './my-games'
import {
  mapArticle as mapPayloadArticle,
  mediaFit,
  mediaUrl as sharedMediaUrl,
  type MediaSize,
  type PayloadArticle,
  type PayloadListResponse,
  type PayloadMedia,
} from '@akavish/api-client/payload'

import { log } from './log'
import type { Locale } from './i18n/config'
import { localizeArticle, pick } from './i18n/content'
import { getLocale } from './i18n/server'
import { matchGames } from './game-match'
import type { LibraryCompany, LibraryGame, Release } from './game-library'
import { matchEntities } from './entity-match'
import { PLATFORM_FAMILIES, sortPlatforms, type PlatformFamily, type PlatformInfo } from './platforms'
import { CACHE, CMS_TAG, TAGS } from './revalidate'
import { rowOf, type EsportGame, type EsportRow } from './esport'
import { stageOf, type EsportStage } from './esport-tournaments'
import { competitionOf, editionOf, type Competition, type Edition } from './esport-competitions'
import { lineupOf, teamOf, type Lineup, type Team } from './esport-teams'
import { directoryTeamOf, type DirectoryTeam } from './esport-team-directory'
import { directoryPlayerOf, type DirectoryPlayer } from './esport-player-directory'
import { playerOf, teamNow, type Player } from './esport-players'
import { safeUrl, type CalendarEvent, type EventKind } from './events'
import { DESCRIPTION_FIELDS, descriptionOf, type EsportDescription } from './esport-description'

const CMS_URL = process.env.CMS_URL ?? 'http://localhost:3001'

// Fail fast if the CMS is slow or down (esp. during a build), so callers hit
// their try/catch and degrade gracefully instead of hanging the request/build.
// Uses Promise.race (not AbortSignal) to keep Next's fetch cache semantics —
// a `signal` would mark the fetch dynamic and clash with generateStaticParams.
const CMS_FETCH_TIMEOUT_MS = 8000
async function cmsFetch(url: string, init?: RequestInit): Promise<Response> {
  // Every CMS read carries the `cms` cache tag, so /api/revalidate (pinged by
  // the CMS after a change) can drop them all at once.
  init = { ...init, next: { ...init?.next, tags: [CMS_TAG, ...(init?.next?.tags ?? [])] } }
  // Only the path in logs: the query string can carry search terms.
  const path = url.replace(CMS_URL, '').split('?')[0]
  try {
    const res = await Promise.race([
      fetch(url, init),
      new Promise<Response>((_, reject) =>
        setTimeout(
          () => reject(new Error(`CMS fetch timed out after ${CMS_FETCH_TIMEOUT_MS}ms`)),
          CMS_FETCH_TIMEOUT_MS
        )
      ),
    ])
    if (!res.ok && res.status !== 404) log.warn('CMS answered an error', { path, status: res.status })
    return res
  } catch (error) {
    log.error('CMS unreachable', { path, error })
    throw error
  }
}

// The Payload → Article mapping is shared with the mobile app and lives in
// `@akavish/api-client/payload`. These thin wrappers bind it to this app's CMS
// origin, so the call sites below stay one-argument.
// Articles come back in the page's language (setRequestLocale in the page;
// English outside a page, e.g. in an API route that doesn't pass one).
const mapFor = (locale: Locale) => (doc: PayloadArticle): Article =>
  localizeArticle(mapPayloadArticle(doc, CMS_URL), locale)
const mapArticle = (doc: PayloadArticle): Article => mapFor(getLocale())(doc)
const mediaUrl = (m: PayloadMedia, preferred?: MediaSize) =>
  sharedMediaUrl(m, CMS_URL, preferred)

interface ListParams {
  page?: number
  limit?: number
  category?: string
  authorId?: string
  gameId?: string
  tagId?: string
  /** Only articles the editor marked as homepage lead. */
  featured?: boolean
  /** A company's page: articles about its games, or with its tag. */
  company?: { gameIds: string[]; tagId?: string }
  /** About one of these games (main game or Also covers): a reader's followed games. */
  gameIds?: string[]
  /** About this esport competition (`esportLeagues`, ticked by the CMS). */
  competitionId?: string
  /** About this esport team (`esportTeams`, ticked by the CMS). */
  teamId?: string
  /** About this esport player (`esportPlayers`, ticked by the CMS). */
  playerId?: string
  /** About this esport edition (`esportSeries`, ticked by the CMS). */
  editionId?: string
  /** Language of the articles; default: the page's (route handlers pass it). */
  locale?: Locale
  /**
   * Cache tags: an entity page's list goes with its entity (`TAGS.game(slug)`…)
   * so a new article only refreshes the pages it's about. Default: the article lists.
   */
  cacheTags?: string[]
  /** With `cacheTags`: how long it holds without a ping (default an hour; the esport pages a day). */
  revalidate?: number
}

// Fetch a paginated list of *published* articles, newest first.
export async function fetchArticles(
  params: ListParams = {}
): Promise<PaginatedResponse<Article>> {
  const { page = 1, limit = 20, category, authorId, gameId, tagId, featured, company, gameIds } = params
  const qs = new URLSearchParams({
    'where[status][equals]': 'published',
    sort: '-publishedAt',
    depth: '1',
    limit: String(limit),
    page: String(page),
  })
  if (category) qs.set('where[category][equals]', category)
  if (authorId) qs.set('where[author][equals]', authorId)
  if (gameId) {
    // Main game, or one of the others it covers (a conference recap).
    qs.set('where[or][0][game][equals]', gameId)
    qs.set('where[or][1][relatedGames][in]', gameId)
  }
  if (tagId) qs.set('where[tags][in]', tagId)
  if (gameIds) {
    const ids = gameIds.length ? gameIds.join(',') : '0'
    qs.set('where[or][0][game][in]', ids)
    qs.set('where[or][1][relatedGames][in]', ids)
  }
  if (company) {
    // About one of its games, or tagged with the company.
    const ids = company.gameIds.length ? company.gameIds.join(',') : '0'
    qs.set('where[or][0][game][in]', ids)
    qs.set('where[or][1][relatedGames][in]', ids)
    if (company.tagId) qs.set('where[or][2][tags][in]', company.tagId)
  }
  if (featured) qs.set('where[featured][equals]', 'true')
  if (params.competitionId) qs.set('where[esportLeagues][in]', params.competitionId)
  if (params.teamId) qs.set('where[esportTeams][in]', params.teamId)
  if (params.playerId) qs.set('where[esportPlayers][in]', params.playerId)
  if (params.editionId) qs.set('where[esportSeries][in]', params.editionId)

  const res = await cmsFetch(`${CMS_URL}/api/articles?${qs.toString()}`, {
    next: params.cacheTags
      ? { revalidate: params.revalidate ?? CACHE.details, tags: params.cacheTags }
      : { revalidate: CACHE.lists, tags: [TAGS.articles] },
  })

  if (!res.ok) {
    throw new Error(`CMS responded ${res.status}`)
  }

  const json = (await res.json()) as PayloadListResponse<PayloadArticle>

  return {
    data: json.docs.map(params.locale ? mapFor(params.locale) : mapArticle),
    total: json.totalDocs,
    page: json.page,
    perPage: json.limit,
    totalPages: json.totalPages,
  }
}

// Fetch a single published article by slug, or null if not found.
export async function fetchArticleBySlug(slug: string, locale?: Locale): Promise<Article | null> {
  const qs = new URLSearchParams({
    'where[slug][equals]': slug,
    'where[status][equals]': 'published',
    depth: '1',
    limit: '1',
  })

  const res = await cmsFetch(`${CMS_URL}/api/articles?${qs.toString()}`, {
    next: { revalidate: CACHE.details, tags: [TAGS.article(slug)] },
  })

  if (!res.ok) {
    throw new Error(`CMS responded ${res.status}`)
  }

  const json = (await res.json()) as PayloadListResponse<PayloadArticle>
  const doc = json.docs[0]
  return doc ? (locale ? mapFor(locale)(doc) : mapArticle(doc)) : null
}

/**
 * The current slug of the published article that used to live at `oldSlug`,
 * or null. Backs the 308 redirect on the article page: the CMS records a
 * published article's previous slugs whenever it's renamed (`previousSlugs`).
 */
export async function fetchCurrentSlugFor(oldSlug: string): Promise<string | null> {
  const qs = new URLSearchParams({
    'where[previousSlugs.slug][equals]': oldSlug,
    'where[status][equals]': 'published',
    depth: '0',
    limit: '1',
    'select[slug]': 'true',
  })
  const res = await cmsFetch(`${CMS_URL}/api/articles?${qs.toString()}`, {
    next: { revalidate: CACHE.lists, tags: [TAGS.articles] },
  })
  if (!res.ok) throw new Error(`CMS responded ${res.status}`)
  const json = (await res.json()) as PayloadListResponse<{ slug: string }>
  return json.docs[0]?.slug ?? null
}

/**
 * Published articles by id, in the order given (the semantic search's ranking,
 * lib/article-search.ts). An id no longer published is left out.
 */
export async function fetchArticlesByIds(ids: number[], locale: Locale = 'en'): Promise<Article[]> {
  if (!ids.length) return []
  const qs = new URLSearchParams({
    'where[id][in]': ids.join(','),
    'where[status][equals]': 'published',
    depth: '1',
    limit: String(ids.length),
  })
  const res = await cmsFetch(`${CMS_URL}/api/articles?${qs.toString()}`, {
    next: { revalidate: CACHE.lists, tags: [TAGS.articles] },
  })
  if (!res.ok) throw new Error(`CMS responded ${res.status}`)
  const json = (await res.json()) as PayloadListResponse<PayloadArticle>
  const byId = new Map(json.docs.map((d) => [Number(d.id), d]))
  return ids.flatMap((id) => {
    const doc = byId.get(id)
    return doc ? [mapFor(locale)(doc)] : []
  })
}

/**
 * Search published articles through the CMS (i.e. Postgres `ILIKE`).
 *
 * The **fallback** used by /api/search when Meilisearch isn't configured, so
 * site search works with zero extra infrastructure.
 *
 * Payload's `like` splits the query on spaces and requires *every* word to
 * appear in the column, case-insensitively. So "gta 6" matches a title
 * containing both "gta" and "6" in any order — but a query whose words are
 * spread across the title *and* the excerpt won't match, since each branch of
 * the OR is evaluated on a single column.
 *
 * No typo tolerance and no relevance ranking, hence newest-first ordering. Good
 * enough at this article count; set MEILISEARCH_HOST to get the real thing.
 */
export interface ArticleSearch {
  q: string
  limit?: number
  page?: number
  /** CMS category value (`review`, not `reviews`). */
  category?: string
  /** Game slug. */
  game?: string
  /** Language of the results (the search API passes the page's). */
  locale?: Locale
  /** Games the query names: their articles match too. */
  gameIds?: string[]
}

export interface ArticleSearchResult {
  articles: Article[]
  total: number
  page: number
  totalPages: number
}

/**
 * The `where` of a site search. Payload nests an OR group inside the top-level
 * AND so the published filter (and the optional category / game) apply to every
 * branch:
 *   and[0]: status == published
 *   and[1]: title ~ q  OR  excerpt ~ q  OR  game name ~ q  OR  a tag name ~ q
 *   and[2]: category == …   (optional)
 *   and[3]: game slug == …  (optional)
 * Payload's `like` is case-insensitive and needs every word of `q` in the same
 * field, in any order.
 */
export function searchWhere(
  q: string,
  filters: { category?: string; game?: string; gameIds?: string[] } = {}
): URLSearchParams {
  const qs = new URLSearchParams({
    'where[and][0][status][equals]': 'published',
    'where[and][1][or][0][title][like]': q,
    'where[and][1][or][1][excerpt][like]': q,
    'where[and][1][or][2][game.name][like]': q,
    'where[and][1][or][3][tags.name][like]': q,
    // The French versions too: a search finds an article in either language.
    'where[and][1][or][4][fr.title][like]': q,
    'where[and][1][or][5][fr.excerpt][like]': q,
    'where[and][1][or][6][tags.nameFr][like]': q,
  })
  // Articles about the games the query names ("GTA" → Grand Theft Auto VI),
  // even when their title spells the name out.
  if (filters.gameIds?.length) {
    qs.set('where[and][1][or][7][game][in]', filters.gameIds.join(','))
    qs.set('where[and][1][or][8][relatedGames][in]', filters.gameIds.join(','))
  }
  if (filters.category) qs.set('where[and][2][category][equals]', filters.category)
  if (filters.game) qs.set('where[and][3][game.slug][equals]', filters.game)
  return qs
}

export async function searchArticles({
  q,
  limit = 20,
  page = 1,
  category,
  game,
  locale = 'en',
  gameIds,
}: ArticleSearch): Promise<ArticleSearchResult> {
  const qs = searchWhere(q, { category, game, gameIds })
  qs.set('sort', '-publishedAt')
  qs.set('depth', '1')
  qs.set('limit', String(limit))
  qs.set('page', String(page))

  const res = await cmsFetch(`${CMS_URL}/api/articles?${qs.toString()}`, {
    next: { revalidate: CACHE.lists, tags: [TAGS.articles] },
  })
  if (!res.ok) throw new Error(`CMS responded ${res.status}`)

  const json = (await res.json()) as PayloadListResponse<PayloadArticle>
  return {
    articles: json.docs.map(mapFor(locale)),
    total: json.totalDocs,
    page: json.page ?? page,
    totalPages: json.totalPages,
  }
}

/**
 * How many results the query has in each category (ignoring the category
 * filter itself), for the filter chips on /search. One tiny count query per
 * category, in parallel; a category that fails just shows no count.
 */
export async function searchCategoryCounts(
  q: string,
  categories: string[],
  game?: string,
  gameIds?: string[]
): Promise<Record<string, number>> {
  const counts = await Promise.all(
    categories.map(async (category) => {
      const qs = searchWhere(q, { category, game, gameIds })
      qs.set('limit', '1')
      qs.set('depth', '0')
      qs.set('select[id]', 'true')
      try {
        const res = await cmsFetch(`${CMS_URL}/api/articles?${qs.toString()}`, {
          next: { revalidate: CACHE.lists, tags: [TAGS.articles] },
        })
        if (!res.ok) return [category, 0] as const
        const json = (await res.json()) as PayloadListResponse<unknown>
        return [category, json.totalDocs] as const
      } catch {
        return [category, 0] as const
      }
    })
  )
  return Object.fromEntries(counts)
}

export interface GameSearchHit {
  slug: string
  name: string
  cover?: string
}

export interface GameListItem extends LibraryGame {
  id: string
  /** 'card' variant (960w): the /games grid and the search's game cards. */
  cover?: string
  /** First release (search ties). */
  releaseDate?: string
}

type RawRelease = { platforms?: unknown[] | null; date?: string | null; precision?: string | null }

/**
 * Consoles as populated by the CMS ({ slug }) → their slugs. A plain string
 * is already a slug (the CMS before its Platforms migration, during a deploy).
 */
export const platformSlugs = (v: unknown[] | null | undefined): string[] =>
  (v ?? []).flatMap((p) =>
    typeof p === 'string'
      ? [p]
      : p && typeof p === 'object' && 'slug' in p
        ? [String((p as { slug: string }).slug)]
        : [],
  )

/** Releases as the CMS stores them → the library's shape (day, no time, console slugs). */
export function mapReleases(rows: RawRelease[] | null | undefined): Release[] {
  return (rows ?? []).map((r) => {
    const precision = (['day', 'month', 'quarter', 'year', 'tba'] as const).find((p) => p === r.precision) ?? 'tba'
    const date = precision !== 'tba' && r.date ? r.date.slice(0, 10) : null
    return { platforms: platformSlugs(r.platforms), date, precision: date ? precision : 'tba' }
  })
}

export interface PlatformEntity extends PlatformInfo {
  id: string
  aliases: string[]
  /** The console's own release (YYYY-MM-DD + precision), when known. */
  release?: Release
  logo?: string
  tagId?: string
  /** Its tag's slug: an article tagged with it links here (`fetchTagPages`). */
  tagSlug?: string
}

/**
 * Every console (Platforms in the CMS), in the site's order: the library's
 * filter, the labels on game pages, the console pages. Cached 5 min.
 */
export async function fetchAllPlatforms(): Promise<PlatformEntity[]> {
  const qs = new URLSearchParams({ depth: '1', pagination: 'false', sort: 'position' })
  for (const f of ['url', 'filename', 'prefix', 'sizes][square][url']) qs.set(`populate[media][${f}]`, 'true')
  qs.set('populate[tags][slug]', 'true')
  const res = await cmsFetch(`${CMS_URL}/api/platforms?${qs.toString()}`, {
    next: { revalidate: CACHE.details, tags: [TAGS.taxonomy] },
  })
  if (!res.ok) throw new Error(`CMS responded ${res.status}`)
  const json = (await res.json()) as PayloadListResponse<{
    id: string | number
    slug: string
    name: string
    short?: string | null
    family?: string | null
    position?: number | null
    aliases?: string[] | null
    releaseDate?: string | null
    releasePrecision?: string | null
    logo?: PayloadMedia
    tag?: { id: string | number; slug?: string } | string | number | null
  }>
  const list = json.docs.map((d): PlatformEntity => {
    const tag = d.tag && typeof d.tag === 'object' ? d.tag.id : d.tag
    const tagSlug = d.tag && typeof d.tag === 'object' ? d.tag.slug : undefined
    const release = mapReleases([{ date: d.releaseDate, precision: d.releasePrecision }])[0]
    return {
      id: String(d.id),
      value: d.slug,
      label: d.name,
      short: d.short?.trim() || d.name,
      family: (PLATFORM_FAMILIES as readonly string[]).includes(d.family ?? '') ? (d.family as PlatformFamily) : 'other',
      position: Number(d.position ?? 0),
      aliases: d.aliases ?? [],
      ...(release.date ? { release } : {}),
      logo: mediaUrl(d.logo, 'square'),
      tagId: tag ? String(tag) : undefined,
      tagSlug,
    }
  })
  return sortPlatforms(list.map((p) => p.value), list).map((v) => list.find((p) => p.value === v)!)
}

export async function fetchPlatformBySlug(slug: string): Promise<PlatformEntity | null> {
  return (await fetchAllPlatforms()).find((p) => p.value === slug) ?? null
}

const companySlugs = (v: unknown[] | null | undefined) =>
  (v ?? []).flatMap((c) => (c && typeof c === 'object' && 'slug' in c ? [String((c as { slug: string }).slug)] : []))

/**
 * Every game on the site with its releases, A to Z: the games library
 * (/games) and the search's game matching (lib/game-match.ts). One request,
 * only the fields used (the list grows by itself: Next caches up to 2 MB a
 * response, about 3,000 games this way), cached 5 min.
 */
export async function fetchAllGames(): Promise<GameListItem[]> {
  // DLC and expansions (game lists V2) stay on their game's page, out of the library.
  const qs = new URLSearchParams({ depth: '1', pagination: 'false', sort: 'name', 'where[parentGame][exists]': 'false' })
  for (const f of ['name', 'slug', 'cover', 'releases', 'releaseDate', 'developers', 'publishers', 'genre'])
    qs.set(`select[${f}]`, 'true')
  for (const f of ['url', 'filename', 'prefix', 'sizes][card][url', 'sizes][card][filename'])
    qs.set(`populate[media][${f}]`, 'true')
  qs.set('populate[companies][slug]', 'true')
  qs.set('populate[platforms][slug]', 'true')
  const res = await cmsFetch(`${CMS_URL}/api/games?${qs.toString()}`, {
    next: { revalidate: CACHE.details, tags: [TAGS.games] },
  })
  if (!res.ok) throw new Error(`CMS responded ${res.status}`)
  const json = (await res.json()) as PayloadListResponse<{
    id: string | number
    slug: string
    name: string
    cover?: PayloadMedia
    releaseDate?: string | null
    releases?: RawRelease[] | null
    developers?: unknown[] | null
    publishers?: unknown[] | null
    genre?: string[] | null
  }>
  return json.docs.map((doc) => ({
    id: String(doc.id),
    slug: doc.slug,
    name: doc.name,
    cover: mediaUrl(doc.cover, 'card'),
    releaseDate: doc.releaseDate ?? undefined,
    releases: mapReleases(doc.releases),
    developers: companySlugs(doc.developers),
    publishers: companySlugs(doc.publishers),
    genres: doc.genre ?? [],
  }))
}

export interface CompanyEntity extends LibraryCompany {
  id: string
  aliases: string[]
  logo?: string
  tagId?: string
}

export interface CompanyListItem extends LibraryCompany {
  aliases: string[]
  /** Its tag's slug, when it has one. */
  tagSlug?: string
}

/** Every studio and publisher (the library's filter, the search), A to Z, cached 5 min. */
export async function fetchAllCompanies(): Promise<CompanyListItem[]> {
  const qs = new URLSearchParams({ depth: '1', pagination: 'false', sort: 'name' })
  for (const f of ['name', 'slug', 'aliases', 'tag']) qs.set(`select[${f}]`, 'true')
  qs.set('populate[tags][slug]', 'true')
  const res = await cmsFetch(`${CMS_URL}/api/companies?${qs.toString()}`, {
    next: { revalidate: CACHE.details, tags: [TAGS.taxonomy] },
  })
  if (!res.ok) throw new Error(`CMS responded ${res.status}`)
  const json = (await res.json()) as PayloadListResponse<{
    slug: string
    name: string
    aliases?: string[] | null
    tag?: { slug?: string } | number | string | null
  }>
  return json.docs.map((d) => ({
    slug: d.slug,
    name: d.name,
    aliases: d.aliases ?? [],
    tagSlug: d.tag && typeof d.tag === 'object' ? d.tag.slug : undefined,
  }))
}

/** A console's, studio's or esport page (team, player, competition), for the search and the tags. */
export interface EntityLink {
  kind: 'platform' | 'company' | 'team' | 'player' | 'competition'
  path: string
  name: string
  /** Esport: a logo (teams, competitions) and what tells two apart ("CS2", "Vitality"). */
  image?: string | null
  detail?: string | null
}

/**
 * The tags that stand for a console or a studio ("PS5", "Rockstar Games") →
 * that page: an article's tag chip and the tag page link there.
 */
export async function fetchTagPages(): Promise<Map<string, EntityLink>> {
  const [platforms, companies] = await Promise.all([
    fetchAllPlatforms().catch(() => [] as PlatformEntity[]),
    fetchAllCompanies().catch(() => [] as CompanyListItem[]),
  ])
  const out = new Map<string, EntityLink>()
  for (const c of companies)
    if (c.tagSlug) out.set(c.tagSlug, { kind: 'company', path: `/company/${c.slug}`, name: c.name })
  for (const p of platforms)
    if (p.tagSlug) out.set(p.tagSlug, { kind: 'platform', path: `/platform/${p.value}`, name: p.label })
  return out
}

/** Consoles, then studios, the query names ("ps5", "rockstar"), for the search. */
const GAME_SHORT: Record<string, string> = { cs2: 'CS2', valorant: 'Valorant', lol: 'LoL', r6: 'R6 Siege', rl: 'Rocket League', dota2: 'Dota 2' }

/**
 * Esport teams, players and competitions the query names (2026-11-30): name,
 * acronym or alias containing every word, the most recent first, an exact
 * name before the others. The ones that played in the last three years.
 */
export async function searchEsport(q: string, limit = 3): Promise<EntityLink[]> {
  const query = q.trim()
  if (query.length < 2) return []
  const since = new Date(Date.now() - 3 * 365 * 86_400_000).toISOString().slice(0, 10)
  const list = (collection: string, fields: string[], extra: Record<string, string>) => {
    const qs = new URLSearchParams({ limit: '8', depth: '1', sort: '-lastAt', ...extra })
    fields.forEach((f, i) => qs.set(`where[and][0][or][${i}][${f}][like]`, query))
    qs.set('where[and][1][lastAt][greater_than]', since)
    return cmsDocs(collection, qs, [TAGS.esport]).catch(() => [] as Array<Record<string, unknown>>)
  }
  const [teams, players, leagues] = await Promise.all([
    list('esport-teams', ['name', 'acronym', 'aliases'], { 'select[slug]': 'true', 'select[name]': 'true', 'select[game]': 'true', 'select[logoUrl]': 'true', 'select[lastAt]': 'true' }),
    list('esport-players', ['name', 'aliases'], {
      'select[slug]': 'true',
      'select[name]': 'true',
      'select[game]': 'true',
      'select[lastAt]': 'true',
      'select[currentTeam]': 'true',
      'select[lastTeam]': 'true',
      'populate[esport-teams][name]': 'true',
    }),
    list('esport-leagues', ['name', 'aliases'], { 'select[slug]': 'true', 'select[name]': 'true', 'select[game]': 'true', 'select[logoUrl]': 'true', 'select[lastAt]': 'true' }),
  ])
  const exact = (n: unknown) => typeof n === 'string' && n.toLowerCase() === query.toLowerCase()
  const teamName = (v: unknown) => (v && typeof v === 'object' ? ((v as { name?: string }).name ?? null) : null)
  const hits: Array<EntityLink & { exact: boolean; at: string }> = [
    ...teams.map((d) => ({
      kind: 'team' as const,
      path: `/esport/teams/${d.slug}`,
      name: String(d.name),
      image: (d.logoUrl as string) ?? null,
      detail: GAME_SHORT[String(d.game)] ?? null,
      exact: exact(d.name),
      at: String(d.lastAt ?? ''),
    })),
    ...players.map((d) => ({
      kind: 'player' as const,
      path: `/esport/players/${d.slug}`,
      name: String(d.name),
      detail: [teamName(d.currentTeam) ?? teamName(d.lastTeam), GAME_SHORT[String(d.game)]].filter(Boolean).join(' · ') || null,
      exact: exact(d.name),
      at: String(d.lastAt ?? ''),
    })),
    ...leagues.map((d) => ({
      kind: 'competition' as const,
      path: `/esport/competitions/${d.slug}`,
      name: String(d.name),
      image: (d.logoUrl as string) ?? null,
      detail: GAME_SHORT[String(d.game)] ?? null,
      exact: exact(d.name),
      at: String(d.lastAt ?? ''),
    })),
  ].filter((h) => h.path && !h.path.endsWith('/undefined'))
  return hits
    .sort((a, b) => Number(b.exact) - Number(a.exact) || b.at.localeCompare(a.at))
    .slice(0, limit)
    .map(({ exact: _e, at: _a, ...h }) => h)
}

export async function searchEntities(q: string, limit = 3): Promise<EntityLink[]> {
  const [platforms, companies] = await Promise.all([
    fetchAllPlatforms().catch(() => [] as PlatformEntity[]),
    fetchAllCompanies().catch(() => [] as CompanyListItem[]),
  ])
  const consoles = matchEntities(
    platforms.map((p) => ({ ...p, names: [p.label, p.short, p.value, ...p.aliases] })),
    q,
    limit,
  ).map((p): EntityLink => ({ kind: 'platform', path: `/platform/${p.value}`, name: p.label }))
  const studios = matchEntities(
    companies.map((c) => ({ ...c, names: [c.name, ...c.aliases] })),
    q,
    limit,
  ).map((c): EntityLink => ({ kind: 'company', path: `/company/${c.slug}`, name: c.name }))
  // Esport pages next (2026-11-30): "vitality", "zywoo", "worlds".
  const esport = await searchEsport(q, limit).catch(() => [] as EntityLink[])
  return [...consoles, ...studios, ...esport].slice(0, limit + 2)
}

export async function fetchCompanyBySlug(slug: string): Promise<CompanyEntity | null> {
  const doc = await fetchOneBySlug<{
    id: string | number
    slug: string
    name: string
    aliases?: string[] | null
    logo?: PayloadMedia
    tag?: { id: string | number } | string | number | null
  }>('companies', slug)
  if (!doc) return null
  const tag = doc.tag && typeof doc.tag === 'object' ? doc.tag.id : doc.tag
  return {
    id: String(doc.id),
    slug: doc.slug,
    name: doc.name,
    aliases: doc.aliases ?? [],
    logo: mediaUrl(doc.logo, 'square'),
    tagId: tag ? String(tag) : undefined,
  }
}

/**
 * Games matching a query, best first: "GTA" finds Grand Theft Auto VI, "cod"
 * Call of Duty (initials, numbers, starts of words: lib/game-match.ts).
 */
export async function searchGames(q: string, limit = 3): Promise<GameSearchHit[]> {
  return matchGames(await fetchAllGames(), q, limit).map((g) => ({
    slug: g.slug,
    name: g.name,
    cover: g.cover,
  }))
}

/** Name of a game from its slug, for the "Game: …" filter chip on /search. */
export async function fetchGameName(slug: string): Promise<string | null> {
  const qs = new URLSearchParams({
    'where[slug][equals]': slug,
    depth: '0',
    limit: '1',
    'select[name]': 'true',
  })
  const res = await cmsFetch(`${CMS_URL}/api/games?${qs.toString()}`, {
    next: { revalidate: CACHE.details, tags: [TAGS.games] },
  })
  if (!res.ok) return null
  const json = (await res.json()) as PayloadListResponse<{ name: string }>
  return json.docs[0]?.name ?? null
}

// ─── Article page: related + previous/next ───────────────────────────────────

/** Run an articles query and map the results. Shared by the helpers below. */
async function fetchArticleList(qs: URLSearchParams): Promise<Article[]> {
  // Not the article lists' tag: a new article doesn't rebuild every article
  // page for its "Read next" and prev / next links (they catch up within the
  // hour). Their own tag goes when a cover changes (lib/revalidate-web.ts).
  const res = await cmsFetch(`${CMS_URL}/api/articles?${qs.toString()}`, {
    next: { revalidate: CACHE.details, tags: [TAGS.extras] },
  })
  if (!res.ok) throw new Error(`CMS responded ${res.status}`)
  const json = (await res.json()) as PayloadListResponse<PayloadArticle>
  return json.docs.map(mapArticle)
}

/** Published + "not this article" — the base of every query on this page. */
function baseParams(excludeId: string): URLSearchParams {
  const qs = new URLSearchParams({
    'where[and][0][status][equals]': 'published',
    'where[and][1][id][not_equals]': excludeId,
    depth: '1',
  })
  return qs
}

/** The published articles closest in meaning to this one (CMS, READER_API_SECRET), in order. */
async function fetchRelatedByMeaning(articleId: string, limit: number): Promise<Article[]> {
  const secret = process.env.READER_API_SECRET
  if (!secret) return []
  const qs = new URLSearchParams({ article: articleId, limit: String(limit) })
  const res = await cmsFetch(`${CMS_URL}/api/reader-api/search/related?${qs.toString()}`, {
    headers: { authorization: `Bearer ${secret}` },
    next: { revalidate: CACHE.lists, tags: [TAGS.articles] },
  })
  if (!res.ok) return []
  const { related } = (await res.json()) as { related: Array<{ id: number }> }
  return fetchArticlesByIds(related.map((r) => r.id))
}

/**
 * Articles to suggest at the end of `article`.
 *
 * Closest in meaning first (since 2026-12-22), then the same game, then
 * topped up with the same category so the section is never half-empty. Returns fewer than `limit` — or nothing — rather than padding
 * with unrelated content.
 */
export async function fetchRelatedArticles(article: Article, limit = 3): Promise<Article[]> {
  const collected: Article[] = []
  const seen = new Set<string>([article.id])

  const push = (articles: Article[]) => {
    for (const a of articles) {
      if (collected.length >= limit) return
      if (seen.has(a.id)) continue
      seen.add(a.id)
      collected.push(a)
    }
  }

  // Closest in meaning first (2026-12-22, the CMS's article vectors: no AI
  // call, apps/cms/src/search/semantic-search.ts). Then the same game, then
  // the same category, as before, for an article not indexed yet.
  push(await fetchRelatedByMeaning(article.id, limit).catch(() => []))

  if (collected.length < limit && article.game?.id) {
    const qs = baseParams(article.id)
    qs.set('where[and][2][game][equals]', article.game.id)
    qs.set('sort', '-publishedAt')
    qs.set('limit', String(limit))
    push(await fetchArticleList(qs))
  }

  if (collected.length < limit) {
    const qs = baseParams(article.id)
    qs.set('where[and][2][category][equals]', article.category)
    qs.set('sort', '-publishedAt')
    // Over-fetch a little: some results may already be in `collected`.
    qs.set('limit', String(limit * 2))
    push(await fetchArticleList(qs))
  }

  return collected
}

/**
 * The articles published immediately before and after this one, for the
 * prev/next footer. `previous` is older, `next` is newer — reading order.
 *
 * Unpublished articles have no `publishedAt` to compare against, so they get no
 * neighbours.
 */
export async function fetchAdjacentArticles(
  article: Article
): Promise<{ next: Article | null; previous: Article | null }> {
  if (!article.publishedAt) return { next: null, previous: null }

  const olderParams = baseParams(article.id)
  olderParams.set('where[and][2][publishedAt][less_than]', article.publishedAt)
  olderParams.set('sort', '-publishedAt')
  olderParams.set('limit', '1')

  const newerParams = baseParams(article.id)
  newerParams.set('where[and][2][publishedAt][greater_than]', article.publishedAt)
  newerParams.set('sort', 'publishedAt')
  newerParams.set('limit', '1')

  const [older, newer] = await Promise.all([
    fetchArticleList(olderParams),
    fetchArticleList(newerParams),
  ])

  return { next: newer[0] ?? null, previous: older[0] ?? null }
}

// ─── Entity fetchers (author / game / tag) ───────────────────────────────────

export interface AuthorEntity {
  id: string
  slug: string
  name: string
  avatar?: string
  bio?: string
  twitter?: string
}

export interface GameEntity {
  id: string
  slug: string
  name: string
  cover?: string
  /** Every console of its releases, in the site's order. */
  platforms: string[]
  releases: Release[]
  genre: string[]
  developers: LibraryCompany[]
  publishers: LibraryCompany[]
  /** Ours, written from IGDB and Steam (CMS lib/game-details.ts), in the page's language. */
  description?: string
  /** A DLC or an expansion (game lists V2): its game. */
  parent?: { slug: string; name: string }
  /** Hours, from IGDB players' times; only with enough players (TTB_MIN_COUNT). */
  timeToBeat?: { main: number | null; extras: number | null; complete: number | null; count: number }
}

/**
 * Fewer players than this behind a time to beat: not shown (CMS TTB_MIN_COUNT).
 * 1 since 2026-12-21 (Alex: a game with one Akavish playthrough and nothing on
 * IGDB showed no time; "si jamais mon site commence a exploser on mettra a 3").
 */
export const TTB_MIN_COUNT = 1

/**
 * The CMS's `plausibleTtb` (lib/game-details.ts), its numbers only: IGDB's
 * averages wrecked by absurd submissions (12-10: "34004.5 h") aren't shown,
 * even before the CMS takes them away. Pure, tested.
 */
export function plausibleTtb(t: { main?: number | null; extras?: number | null; complete?: number | null }): boolean {
  const main = t.main ?? 0
  const extras = t.extras ?? 0
  const complete = t.complete ?? 0
  if (!main || main > 100 || extras > 200 || complete > 400) return false
  if (extras && (extras < main * 0.95 || extras > main * 5)) return false
  if (complete && (complete < Math.max(main, extras) * 0.95 || complete > main * 10)) return false
  return true
}

export interface TagEntity {
  id: string
  slug: string
  name: string
}

const ENTITY_TAG: Record<string, (slug: string) => string> = {
  authors: TAGS.author,
  games: TAGS.game,
  tags: TAGS.tag,
  companies: TAGS.company,
}

// Generic helper: fetch one doc from a collection by slug.
async function fetchOneBySlug<T>(collection: string, slug: string): Promise<T | null> {
  const qs = new URLSearchParams({
    'where[slug][equals]': slug,
    depth: '1',
    limit: '1',
  })
  const res = await cmsFetch(`${CMS_URL}/api/${collection}?${qs.toString()}`, {
    next: { revalidate: CACHE.details, tags: ENTITY_TAG[collection] ? [ENTITY_TAG[collection](slug)] : [] },
  })
  if (!res.ok) throw new Error(`CMS responded ${res.status}`)
  const json = (await res.json()) as PayloadListResponse<T>
  return json.docs[0] ?? null
}

export async function fetchAuthorBySlug(slug: string): Promise<AuthorEntity | null> {
  const doc = await fetchOneBySlug<{
    id: string | number
    slug: string
    name: string
    avatar?: { url?: string } | string | null
    bio?: string
    bioFr?: string | null
    twitter?: string
  }>('authors', slug)
  if (!doc) return null
  return {
    id: String(doc.id),
    slug: doc.slug,
    name: doc.name,
    avatar: mediaUrl(doc.avatar, 'square'),
    bio: doc.bio ? pick(getLocale(), doc.bio, doc.bioFr) : doc.bio,
    twitter: doc.twitter,
  }
}

/** An image of a recap's biggest announcements (lib/recap.ts), as its card shows it. */
export interface HighlightImage {
  url: string
  alt: string
  fit?: 'contain'
}

/** The images of a recap's biggest announcements, by media id. Never throws: no image, no picture. */
export async function fetchHighlightImages(ids: number[]): Promise<Record<number, HighlightImage>> {
  if (!ids.length) return {}
  try {
    const qs = new URLSearchParams({
      'where[id][in]': ids.join(','),
      depth: '0',
      limit: String(ids.length),
    })
    const res = await cmsFetch(`${CMS_URL}/api/media?${qs.toString()}`, {
      next: { revalidate: CACHE.details, tags: [TAGS.games] },
    })
    if (!res.ok) return {}
    const json = (await res.json()) as PayloadListResponse<Exclude<PayloadMedia, string | null | undefined> & { id: number }>
    const out: Record<number, HighlightImage> = {}
    for (const m of json.docs) {
      const url = mediaUrl(m, 'card')
      if (url) out[Number(m.id)] = { url, alt: pick(getLocale(), m.alt ?? '', m.altFr), fit: mediaFit(m) }
    }
    return out
  } catch {
    return {}
  }
}

export async function fetchGameBySlug(slug: string, locale?: Locale): Promise<GameEntity | null> {
  const doc = await fetchOneBySlug<{
    id: string | number
    slug: string
    name: string
    cover?: { url?: string } | string | null
    platforms?: unknown[] | null
    releases?: RawRelease[] | null
    genre?: string[] | null
    developers?: Array<{ slug: string; name: string } | number> | null
    publishers?: Array<{ slug: string; name: string } | number> | null
    description?: string | null
    descriptionFr?: string | null
    timeToBeat?: { main?: number | null; extras?: number | null; complete?: number | null; count?: number | null } | null
    parentGame?: { slug?: string; name?: string } | number | null
  }>('games', slug)
  if (!doc) return null
  const ttb = doc.timeToBeat
  const description = doc.description?.trim() ? pick(locale ?? getLocale(), doc.description.trim(), doc.descriptionFr) : undefined
  const companies = (v: typeof doc.developers) =>
    (v ?? []).flatMap((c) => (typeof c === 'object' && c ? [{ slug: c.slug, name: c.name }] : []))
  return {
    id: String(doc.id),
    slug: doc.slug,
    name: doc.name,
    // Game covers render at ~320 CSS px → 'card' (960w) is plenty at 2x.
    cover: mediaUrl(doc.cover, 'card'),
    platforms: sortPlatforms(platformSlugs(doc.platforms), await fetchAllPlatforms().catch(() => [])),
    releases: mapReleases(doc.releases).sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999')),
    genre: doc.genre ?? [],
    developers: companies(doc.developers),
    publishers: companies(doc.publishers),
    ...(description ? { description } : {}),
    ...(doc.parentGame && typeof doc.parentGame === 'object' && doc.parentGame.slug
      ? { parent: { slug: doc.parentGame.slug, name: doc.parentGame.name ?? doc.parentGame.slug } }
      : {}),
    ...(ttb && (ttb.count ?? 0) >= TTB_MIN_COUNT && plausibleTtb(ttb)
      ? {
          timeToBeat: {
            main: ttb.main ?? null,
            extras: ttb.extras ?? null,
            complete: ttb.complete ?? null,
            count: ttb.count ?? 0,
          },
        }
      : {}),
  }
}

/**
 * What Akavish's players say about a game (CMS `game-stats`, game lists V2):
 * their rating and hours, cached with the game's page (its hourly timer: a
 * playthrough never pings the site).
 */
export async function fetchGameStats(gameId: string, slug: string): Promise<PlayerStats | null> {
  const qs = new URLSearchParams({ 'where[game][equals]': gameId, limit: '1', depth: '0' })
  const res = await cmsFetch(`${CMS_URL}/api/game-stats?${qs.toString()}`, {
    next: { revalidate: CACHE.details, tags: [TAGS.game(slug)] },
  })
  if (!res.ok) throw new Error(`CMS responded ${res.status}`)
  const json = (await res.json()) as PayloadListResponse<PlayerStats>
  return json.docs[0] ?? null
}

/** A game's DLC and expansions (their `parentGame`), first release first. */
export async function fetchGameDlcs(gameId: string, slug: string): Promise<Array<{ slug: string; name: string; releaseDate?: string | null }>> {
  const qs = new URLSearchParams({
    'where[parentGame][equals]': gameId,
    depth: '0',
    limit: '50',
    sort: 'releaseDate',
    'select[slug]': 'true',
    'select[name]': 'true',
    'select[releaseDate]': 'true',
  })
  const res = await cmsFetch(`${CMS_URL}/api/games?${qs.toString()}`, {
    next: { revalidate: CACHE.details, tags: [TAGS.game(slug), TAGS.games] },
  })
  if (!res.ok) throw new Error(`CMS responded ${res.status}`)
  const json = (await res.json()) as PayloadListResponse<{ slug: string; name: string; releaseDate?: string | null }>
  return json.docs.map((d) => ({ slug: d.slug, name: d.name, releaseDate: d.releaseDate ?? null }))
}

/** A game's Steam achievements (CMS game-achievements), cached with the game's page. */
export async function fetchGameAchievements(gameId: string, slug: string): Promise<RawAchievement[]> {
  const qs = new URLSearchParams({ 'where[game][equals]': gameId, limit: '1', depth: '0' })
  const res = await cmsFetch(`${CMS_URL}/api/game-achievements?${qs.toString()}`, {
    next: { revalidate: CACHE.details, tags: [TAGS.game(slug)] },
  })
  if (!res.ok) throw new Error(`CMS responded ${res.status}`)
  const json = (await res.json()) as PayloadListResponse<{ items?: RawAchievement[] | null }>
  return Array.isArray(json.docs[0]?.items) ? json.docs[0].items : []
}

/** The ids of the games with these slugs (missing ones skipped), cached with the games. */
export async function fetchGameIdsBySlugs(slugs: string[]): Promise<string[]> {
  if (!slugs.length) return []
  const qs = new URLSearchParams({
    'where[slug][in]': slugs.join(','),
    depth: '0',
    limit: String(slugs.length),
    'select[slug]': 'true',
  })
  const res = await cmsFetch(`${CMS_URL}/api/games?${qs.toString()}`, {
    next: { revalidate: CACHE.details, tags: [TAGS.games] },
  })
  if (!res.ok) throw new Error(`CMS responded ${res.status}`)
  const json = (await res.json()) as PayloadListResponse<{ id: string | number }>
  return json.docs.map((d) => String(d.id))
}

export async function fetchTagBySlug(slug: string): Promise<TagEntity | null> {
  const doc = await fetchOneBySlug<{ id: string | number; slug: string; name: string; nameFr?: string | null }>(
    'tags',
    slug
  )
  if (!doc) return null
  return { id: String(doc.id), slug: doc.slug, name: pick(getLocale(), doc.name, doc.nameFr) }
}

// ─── Live showcase pages ─────────────────────────────────────────────────────

/**
 * Ids of the articles covering a showcase live right now (the scout's live
 * mode). They stay in English until the live ends, then get translated
 * (apps/cms/src/lib/translate.ts); the French page says so meanwhile.
 * Nothing on error: the page then just says "not translated yet".
 */
export async function fetchLiveArticleIds(): Promise<string[]> {
  try {
    // A live starting or ending doesn't ping the site: 5 min at most.
    const res = await cmsFetch(`${CMS_URL}/api/live-articles`, { next: { revalidate: CACHE.lists } })
    if (!res.ok) return []
    const json = (await res.json()) as { ids?: Array<number | string> }
    return (json.ids ?? []).map(String)
  } catch {
    return []
  }
}

// ─── Sitemap helpers ─────────────────────────────────────────────────────────

export interface SlugEntry {
  slug: string
  updatedAt?: string
  /** Articles: the French version exists (the sitemap only lists /fr then). */
  translated?: boolean
}

// All published article slugs (+ last-modified) for the sitemap.
export async function fetchAllArticleSlugs(): Promise<SlugEntry[]> {
  const qs = new URLSearchParams({
    'where[status][equals]': 'published',
    depth: '0',
    limit: '1000',
    sort: '-publishedAt',
  })
  const res = await cmsFetch(`${CMS_URL}/api/articles?${qs.toString()}`, {
    next: { revalidate: CACHE.sitemap, tags: [TAGS.sitemap] },
  })
  if (!res.ok) throw new Error(`CMS responded ${res.status}`)
  const json = (await res.json()) as PayloadListResponse<{
    slug: string
    updatedAt?: string
    fr?: { title?: string | null } | null
  }>
  return json.docs.map((d) => ({ slug: d.slug, updatedAt: d.updatedAt, translated: Boolean(d.fr?.title) }))
}

/** Articles published since `sinceIso` (the Google News sitemap), newest first. */
export async function fetchRecentArticles(
  sinceIso: string
): Promise<Array<{ slug: string; title: string; publishedAt: string; frTitle?: string }>> {
  const qs = new URLSearchParams({
    'where[status][equals]': 'published',
    'where[publishedAt][greater_than]': sinceIso,
    depth: '0',
    limit: '1000',
    sort: '-publishedAt',
    'select[slug]': 'true',
    'select[title]': 'true',
    'select[publishedAt]': 'true',
    'select[fr]': 'true',
  })
  const res = await cmsFetch(`${CMS_URL}/api/articles?${qs.toString()}`, {
    next: { revalidate: CACHE.lists, tags: [TAGS.articles] },
  })
  if (!res.ok) throw new Error(`CMS responded ${res.status}`)
  const json = (await res.json()) as PayloadListResponse<{
    slug: string
    title: string
    publishedAt?: string | null
    fr?: { title?: string | null } | null
  }>
  return json.docs.flatMap((d) =>
    d.publishedAt
      ? [{ slug: d.slug, title: d.title, publishedAt: d.publishedAt, ...(d.fr?.title ? { frTitle: d.fr.title } : {}) }]
      : []
  )
}

// All slugs of a simple collection (authors / games / tags) for the sitemap.
export async function fetchAllEntitySlugs(
  collection: 'authors' | 'games' | 'tags' | 'companies' | 'platforms',
  /** Extra REST filters (`where[description][exists]`…). */
  where: Record<string, string> = {}
): Promise<(SlugEntry & { id: string })[]> {
  const qs = new URLSearchParams({
    depth: '0',
    pagination: 'false',
    'select[slug]': 'true',
    'select[updatedAt]': 'true',
    ...where,
  })
  const res = await cmsFetch(`${CMS_URL}/api/${collection}?${qs.toString()}`, {
    // The sitemap's list: an hour, never pinged (TAGS.sitemap).
    next: { revalidate: CACHE.sitemap, tags: [TAGS.sitemap] },
  })
  if (!res.ok) throw new Error(`CMS responded ${res.status}`)
  const json = (await res.json()) as PayloadListResponse<{
    id: string | number
    slug: string
    updatedAt?: string
  }>
  return json.docs.map((d) => ({ id: String(d.id), slug: d.slug, updatedAt: d.updatedAt }))
}

/**
 * IDs of the authors, games and tags that at least one *published* article
 * points to. The sitemap uses this to leave out taxonomy pages that would only
 * say "no articles yet" — thin pages that dilute a small site in search results.
 * One request, relationship IDs only (`depth: 0` + `select`).
 */
export async function fetchUsedTaxonomyIds(): Promise<{
  authors: Set<string>
  games: Set<string>
  tags: Set<string>
}> {
  const qs = new URLSearchParams({
    'where[status][equals]': 'published',
    depth: '0',
    limit: '1000',
    'select[author]': 'true',
    'select[game]': 'true',
    'select[tags]': 'true',
  })
  const res = await cmsFetch(`${CMS_URL}/api/articles?${qs.toString()}`, {
    next: { revalidate: CACHE.sitemap, tags: [TAGS.sitemap] },
  })
  if (!res.ok) throw new Error(`CMS responded ${res.status}`)
  const json = (await res.json()) as PayloadListResponse<{
    author?: string | number | null
    game?: string | number | null
    tags?: (string | number)[] | null
  }>

  const used = { authors: new Set<string>(), games: new Set<string>(), tags: new Set<string>() }
  for (const doc of json.docs) {
    if (doc.author != null) used.authors.add(String(doc.author))
    if (doc.game != null) used.games.add(String(doc.game))
    for (const t of doc.tags ?? []) used.tags.add(String(t))
  }
  return used
}

// ─── Esport matches (PandaScore, synced by the CMS) ──────────────────────────

const ESPORT_FIELDS = [
  'pandaId', 'game', 'status', 'name', 'scheduledAt', 'beginAt', 'endAt', 'bestOf',
  'team1', 'team2', 'score1', 'score2', 'winner', 'forfeit', 'streamUrl', 'tournament',
]

/**
 * The results (finished in the last 3 days) or the calendar (on now and the
 * next 7 days). The window moves once a day (midnight UTC), so the URL, and
 * the cache with it, holds all day; the sync's new rows show within 5 min.
 */
export async function fetchEsportMatches(kind: 'results' | 'calendar'): Promise<EsportRow[]> {
  const DAY = 24 * 3600 * 1000
  const today = new Date()
  today.setUTCHours(0, 0, 0, 0)
  const t0 = today.getTime()
  const qs = new URLSearchParams()
  if (kind === 'results') {
    qs.set('where[status][equals]', 'finished')
    qs.set('where[endAt][greater_than_equal]', new Date(t0 - 3 * DAY).toISOString())
    qs.set('sort', '-endAt')
  } else {
    qs.set('where[status][in]', 'not_started,running')
    qs.set('where[beginAt][greater_than_equal]', new Date(t0 - DAY).toISOString())
    qs.set('where[beginAt][less_than]', new Date(t0 + 8 * DAY).toISOString())
    qs.set('sort', 'beginAt')
  }
  qs.set('limit', '1000')
  qs.set('depth', '1')
  for (const f of ESPORT_FIELDS) qs.set(`select[${f}]`, 'true')
  for (const f of ['pandaId', 'name', 'league', 'serie', 'tier', 'slug']) qs.set(`populate[esport-tournaments][${f}]`, 'true')
  const res = await cmsFetch(`${CMS_URL}/api/esport-matches?${qs.toString()}`, {
    next: { revalidate: CACHE.lists, tags: [TAGS.esport] },
  })
  if (!res.ok) throw new Error(`CMS esport matches: ${res.status}`)
  const json = (await res.json()) as { docs?: Array<Record<string, unknown>> }
  return (json.docs ?? []).map(rowOf).filter((r): r is EsportRow => r !== null)
}

// ─── Esport tournaments (/esport/tournaments) ────────────────────────────────

const STAGE_FIELDS = ['pandaId', 'slug', 'game', 'name', 'league', 'leagueLogoUrl', 'serie', 'tier', 'beginAt', 'endAt', 'serieId', 'hasBracket']

/**
 * The stages on now or lately (ended in the last 3 days, starting within 8),
 * without their brackets. Same daily window as the matches, so the cache holds.
 */
export async function fetchEsportStages(): Promise<EsportStage[]> {
  const DAY = 24 * 3600 * 1000
  const today = new Date()
  today.setUTCHours(0, 0, 0, 0)
  const t0 = today.getTime()
  const qs = new URLSearchParams({ limit: '500', depth: '0', sort: '-beginAt' })
  qs.set('where[and][0][or][0][endAt][greater_than_equal]', new Date(t0 - 3 * DAY).toISOString())
  qs.set('where[and][0][or][1][endAt][exists]', 'false')
  qs.set('where[and][1][beginAt][less_than]', new Date(t0 + 8 * DAY).toISOString())
  qs.set('where[and][2][slug][exists]', 'true')
  for (const f of STAGE_FIELDS) qs.set(`select[${f}]`, 'true')
  const res = await cmsFetch(`${CMS_URL}/api/esport-tournaments?${qs.toString()}`, {
    next: { revalidate: CACHE.lists, tags: [TAGS.esport] },
  })
  if (!res.ok) throw new Error(`CMS esport tournaments: ${res.status}`)
  const json = (await res.json()) as { docs?: Array<Record<string, unknown>> }
  return (json.docs ?? []).map(stageOf).filter((s): s is EsportStage => s !== null)
}

/** One stage with its bracket, and the other stages of its event (without theirs). */
export async function fetchEsportStage(slug: string): Promise<{ stage: EsportStage; siblings: EsportStage[] } | null> {
  const one = new URLSearchParams({ 'where[slug][equals]': slug, limit: '1', depth: '0' })
  const res = await cmsFetch(`${CMS_URL}/api/esport-tournaments?${one.toString()}`, {
    // Its own tag too: the CMS pings it when the bracket changes (sync.ts).
    next: { revalidate: CACHE.lists, tags: [TAGS.esport, TAGS.esportStage(slug)] },
  })
  if (!res.ok) throw new Error(`CMS esport tournament: ${res.status}`)
  const doc = ((await res.json()) as { docs?: Array<Record<string, unknown>> }).docs?.[0]
  const stage = doc ? stageOf(doc) : null
  if (!stage) return null
  if (stage.serieId === null) return { stage, siblings: [stage] }
  const qs = new URLSearchParams({ 'where[serieId][equals]': String(stage.serieId), limit: '50', depth: '0', sort: 'beginAt' })
  for (const f of STAGE_FIELDS) qs.set(`select[${f}]`, 'true')
  const sib = await cmsFetch(`${CMS_URL}/api/esport-tournaments?${qs.toString()}`, {
    next: { revalidate: CACHE.lists, tags: [TAGS.esport] },
  })
  const siblings = sib.ok
    ? (((await sib.json()) as { docs?: Array<Record<string, unknown>> }).docs ?? [])
        .map(stageOf)
        .filter((s): s is EsportStage => s !== null)
    : [stage]
  return { stage, siblings: siblings.length ? siblings : [stage] }
}

// ─── Esport competitions (/esport/competitions, 2026-11-27) ───────────────────

const COMPETITION_FIELDS = ['slug', 'name', 'game', 'tier', 'logoUrl', 'lastAt', 'latest']
const EDITION_FIELDS = ['pandaId', 'game', 'name', 'beginAt', 'endAt', 'tier', 'winner', 'prizePool', 'country', 'stages', 'league', 'path']
const TEAM_FIELDS = ['pandaId', 'name', 'acronym', 'logoUrl', 'slug']

async function cmsDocs(path: string, qs: URLSearchParams, tags: string[], revalidate: number = CACHE.lists) {
  const res = await cmsFetch(`${CMS_URL}/api/${path}?${qs.toString()}`, { next: { revalidate, tags } })
  if (!res.ok) throw new Error(`CMS ${path}: ${res.status}`)
  return ((await res.json()) as { docs?: Array<Record<string, unknown>> }).docs ?? []
}

const editionQuery = (qs: URLSearchParams) => {
  qs.set('depth', '1')
  for (const f of EDITION_FIELDS) qs.set(`select[${f}]`, 'true')
  for (const f of TEAM_FIELDS) qs.set(`populate[esport-teams][${f}]`, 'true')
  for (const f of ['slug', 'name', 'game', 'logoUrl']) qs.set(`populate[esport-leagues][${f}]`, 'true')
  return qs
}

/** Every competition (tier S / A / B), with its latest winner. */
export async function fetchEsportCompetitions(): Promise<Competition[]> {
  const qs = new URLSearchParams({ limit: '1000', depth: '0', sort: '-lastAt' })
  for (const f of COMPETITION_FIELDS) qs.set(`select[${f}]`, 'true')
  return (await cmsDocs('esport-leagues', qs, [TAGS.esport])).map(competitionOf).filter((c): c is Competition => c !== null)
}

/**
 * The editions on now, coming and over in the last 45 days. The window moves
 * once a day (midnight UTC), so the URL and its cache hold all day.
 */
export async function fetchEsportEditionsAround(): Promise<Edition[]> {
  const today = new Date()
  today.setUTCHours(0, 0, 0, 0)
  const qs = editionQuery(new URLSearchParams({ limit: '600', sort: '-beginAt' }))
  qs.set('where[or][0][endAt][greater_than_equal]', new Date(today.getTime() - 46 * 86_400_000).toISOString())
  qs.set('where[or][1][endAt][exists]', 'false')
  return (await cmsDocs('esport-series', qs, [TAGS.esport])).map(editionOf).filter((e): e is Edition => e !== null)
}

/** One competition with all its editions. */
export async function fetchEsportCompetition(
  slug: string
): Promise<{ competition: Competition; editions: Edition[]; description: EsportDescription | null } | null> {
  const one = new URLSearchParams({ 'where[slug][equals]': slug, limit: '1', depth: '0' })
  for (const f of [...COMPETITION_FIELDS, ...DESCRIPTION_FIELDS]) one.set(`select[${f}]`, 'true')
  // A day, pinged on any change to it or its editions (TAGS.esportCompetition, 2026-12-07).
  const tags = [TAGS.esportCompetition(slug)]
  const doc = (await cmsDocs('esport-leagues', one, tags, CACHE.entity))[0]
  const competition = doc ? competitionOf(doc) : null
  if (!competition) return null
  const qs = editionQuery(new URLSearchParams({ 'where[league][equals]': competition.id, limit: '500', sort: '-beginAt' }))
  const editions = (await cmsDocs('esport-series', qs, tags, CACHE.entity))
    .map(editionOf)
    .filter((e): e is Edition => e !== null)
  return { competition, editions, description: descriptionOf(doc) }
}

/** The edition a stage belongs to (PandaScore serie id), with its competition: the stage page's way up. */
export async function fetchEditionOfSerie(serieId: number): Promise<Edition | null> {
  const qs = editionQuery(new URLSearchParams({ 'where[pandaId][equals]': String(serieId), limit: '1' }))
  const doc = (await cmsDocs('esport-series', qs, [TAGS.esport]))[0]
  return doc ? editionOf(doc) : null
}

// ─── Esport teams (/esport/teams/<slug>, 2026-11-27) ──────────────────────────

/**
 * One team: its doc, the editions it played with its lineups (latest first),
 * the editions it won, its matches (the sync's: a few days back, a week ahead).
 */
export async function fetchEsportTeam(slug: string): Promise<{
  team: Team
  lineups: Lineup[]
  titles: Edition[]
  matches: EsportRow[]
  description: EsportDescription | null
} | null> {
  const one = new URLSearchParams({ 'where[slug][equals]': slug, limit: '1', depth: '0' })
  // Two days, pinged when the team, its lineups or its titles change (TAGS.esportTeam, CACHE.roster).
  const tags = [TAGS.esportTeam(slug)]
  const doc = (await cmsDocs('esport-teams', one, tags, CACHE.roster))[0]
  const team = doc ? teamOf(doc) : null
  if (!team) return null
  const lq = lineupQuery(['where[team][equals]', team.id])
  const tq = editionQuery(new URLSearchParams({ 'where[winner][equals]': team.id, limit: '200', sort: '-beginAt' }))
  const [lineups, titles, matches] = await Promise.all([
    cmsDocs('esport-lineups', lq, tags, CACHE.roster).then((d) => d.map(lineupOf).filter((l): l is Lineup => l !== null)),
    cmsDocs('esport-series', tq, tags, CACHE.roster).then((d) => d.map(editionOf).filter((e): e is Edition => e !== null)),
    teamMatches(team.pandaId),
  ])
  return { team, lineups, titles, matches, description: descriptionOf(doc) }
}

/** The lineups query: each with its edition, the edition's competition and winner, and its team. */
function lineupQuery(where: [string, string]) {
  const q = new URLSearchParams({ [where[0]]: where[1], limit: '500', sort: '-beginAt', depth: '2' })
  for (const f of ['series', 'players', 'beginAt', 'team']) q.set(`select[${f}]`, 'true')
  for (const f of EDITION_FIELDS) q.set(`populate[esport-series][${f}]`, 'true')
  for (const f of ['slug', 'name', 'game', 'logoUrl']) q.set(`populate[esport-leagues][${f}]`, 'true')
  for (const f of TEAM_FIELDS) q.set(`populate[esport-teams][${f}]`, 'true')
  return q
}

/** A team's matches the sync has (a few days back, a week ahead): two days, pinged when one changes. */
async function teamMatches(pandaId: number): Promise<EsportRow[]> {
  const mq = new URLSearchParams({ limit: '60', depth: '1', sort: '-beginAt' })
  mq.set('where[or][0][team1.pandaId][equals]', String(pandaId))
  mq.set('where[or][1][team2.pandaId][equals]', String(pandaId))
  for (const f of ESPORT_FIELDS) mq.set(`select[${f}]`, 'true')
  for (const f of ['pandaId', 'name', 'league', 'serie', 'tier', 'slug']) mq.set(`populate[esport-tournaments][${f}]`, 'true')
  return (await cmsDocs('esport-matches', mq, [TAGS.esportTeamMatches(pandaId)], CACHE.roster))
    .map(rowOf)
    .filter((r): r is EsportRow => r !== null)
}

// ─── Esport players (/esport/players/<slug>, 2026-11-27) ─────────────────────

/** One player: its doc, its lineups (latest first), its team's matches. */
export async function fetchEsportPlayer(slug: string): Promise<{
  player: Player
  lineups: Lineup[]
  matches: EsportRow[]
  description: EsportDescription | null
} | null> {
  const one = new URLSearchParams({ 'where[slug][equals]': slug, limit: '1', depth: '1' })
  for (const f of TEAM_FIELDS) one.set(`populate[esport-teams][${f}]`, 'true')
  // Not cached (CACHE.none, 2026-12-15): the page is built on each visit.
  const tags = [TAGS.esportPlayer(slug)]
  const doc = (await cmsDocs('esport-players', one, tags, CACHE.none))[0]
  const player = doc ? playerOf(doc) : null
  if (!player) return null
  const team = teamNow(player)?.team ?? null
  const [lineups, matches] = await Promise.all([
    cmsDocs('esport-lineups', lineupQuery(['where[members][in]', player.id]), tags, CACHE.none).then((d) =>
      d.map(lineupOf).filter((l): l is Lineup => l !== null)
    ),
    team?.pandaId != null ? teamMatches(team.pandaId).catch(() => []) : Promise.resolve([] as EsportRow[]),
  ])
  return { player, lineups, matches, description: descriptionOf(doc) }
}

/** How an esport page caches a helper read: its own tags, a day (2026-12-07). Default: 5 minutes. */
export type EsportCache = { tags: string[]; revalidate: number }

/** PandaScore player id → its page's slug (links on the team pages). */
export async function fetchPlayerPages(pandaIds: number[], cache?: EsportCache): Promise<Record<number, string>> {
  const ids = [...new Set(pandaIds)].filter((n) => Number.isFinite(n))
  const out: Record<number, string> = {}
  for (let i = 0; i < ids.length; i += 150) {
    const batch = ids.slice(i, i + 150)
    const qs = new URLSearchParams({ limit: String(batch.length), depth: '0', 'select[slug]': 'true', 'select[pandaId]': 'true' })
    qs.set('where[pandaId][in]', batch.join(','))
    for (const d of await cmsDocs('esport-players', qs, cache?.tags ?? [TAGS.esport], cache?.revalidate))
      if (typeof d.pandaId === 'number' && typeof d.slug === 'string') out[d.pandaId] = d.slug
  }
  return out
}

/**
 * The current slug of a team or player page asked for by an old one: a slug
 * with the PandaScore id appended ("cs2-vitality-3455", given by mistake on
 * 2026-11-27 and repaired) → "cs2-vitality". Null when there's none.
 */
export async function fetchMovedSlug(collection: 'esport-teams' | 'esport-players', slug: string): Promise<string | null> {
  const m = slug.match(/-(\d+)$/)
  if (!m) return null
  const qs = new URLSearchParams({ 'where[pandaId][equals]': m[1], limit: '1', depth: '0', 'select[slug]': 'true' })
  const tag = collection === 'esport-teams' ? TAGS.esportTeam(slug) : TAGS.esportPlayer(slug)
  const doc = (await cmsDocs(collection, qs, [tag], CACHE.roster))[0]
  // Only that same page without the id: "zywoo-999" isn't player 999's.
  return doc?.slug === slug.slice(0, -m[0].length) ? (doc.slug as string) : null
}

/** PandaScore team id → its page's slug, for these teams (links on the match lists). */
export async function fetchTeamPages(pandaIds: number[], cache?: EsportCache): Promise<Record<number, string>> {
  const ids = [...new Set(pandaIds)].filter((n) => Number.isFinite(n))
  const out: Record<number, string> = {}
  for (let i = 0; i < ids.length; i += 150) {
    const batch = ids.slice(i, i + 150)
    const qs = new URLSearchParams({ limit: String(batch.length), depth: '0', 'select[slug]': 'true', 'select[pandaId]': 'true' })
    qs.set('where[pandaId][in]', batch.join(','))
    for (const d of await cmsDocs('esport-teams', qs, cache?.tags ?? [TAGS.esport], cache?.revalidate))
      if (typeof d.pandaId === 'number' && typeof d.slug === 'string') out[d.pandaId] = d.slug
  }
  return out
}

/** The teams that played in the last two years (the sitemap). */
export async function fetchEsportTeamSlugs(): Promise<Array<{ slug: string; lastAt: string | null }>> {
  const qs = new URLSearchParams({ limit: '5000', depth: '0', 'select[slug]': 'true', 'select[lastAt]': 'true' })
  qs.set('where[lastAt][greater_than]', new Date(Date.now() - 730 * 86_400_000).toISOString().slice(0, 10))
  // Tier S to B only: the tier C pages (since 2026-11-30) are thinner.
  qs.set('where[tier][in]', 's,a,b')
  return (await cmsDocs('esport-teams', qs, [TAGS.esport], CACHE.details)).flatMap((d) =>
    typeof d.slug === 'string' ? [{ slug: d.slug, lastAt: typeof d.lastAt === 'string' ? d.lastAt : null }] : []
  )
}

/**
 * The Teams tab (/esport/teams[/<game>]): the teams of a tier S to C
 * competition in the last 13 months, with their roster's nicknames.
 */
export async function fetchEsportTeamDirectory(game: EsportGame | null): Promise<DirectoryTeam[]> {
  const qs = new URLSearchParams({ limit: '3000', depth: '0', sort: 'name' })
  for (const f of ['slug', 'name', 'acronym', 'game', 'tier', 'logoUrl', 'location', 'players', 'aliases'])
    qs.set(`select[${f}]`, 'true')
  qs.set('where[and][0][lastAt][greater_than]', new Date(Date.now() - 400 * 86_400_000).toISOString().slice(0, 10))
  qs.set('where[and][1][tier][in]', 's,a,b,c')
  if (game) qs.set('where[and][2][game][equals]', game)
  return (await cmsDocs('esport-teams', qs, [TAGS.esport])).flatMap((d) => {
    const team = directoryTeamOf(d)
    return team ? [team] : []
  })
}

/**
 * The Players tab (/esport/players[/<game>]): the players of a tier S to C
 * competition in the last 13 months, with their team now (else their latest).
 */
export async function fetchEsportPlayerDirectory(game: EsportGame | null): Promise<DirectoryPlayer[]> {
  const qs = new URLSearchParams({ limit: '6000', depth: '1' })
  for (const f of ['slug', 'name', 'firstName', 'lastName', 'nationality', 'role', 'game', 'aliases', 'currentTeam', 'lastTeam'])
    qs.set(`select[${f}]`, 'true')
  for (const f of ['name', 'slug', 'tier']) qs.set(`populate[esport-teams][${f}]`, 'true')
  qs.set('where[and][0][lastAt][greater_than]', new Date(Date.now() - 400 * 86_400_000).toISOString().slice(0, 10))
  if (game) qs.set('where[and][1][game][equals]', game)
  return (await cmsDocs('esport-players', qs, [TAGS.esport])).flatMap((d) => {
    const p = directoryPlayerOf(d)
    return p ? [p] : []
  })
}

/** One edition (/esport/competitions/<competition>/<edition>): it, its competition, who played it. */
export async function fetchEsportEdition(
  league: string,
  edition: string
): Promise<{ competition: Competition; edition: Edition; lineups: Lineup[]; description: EsportDescription | null } | null> {
  const qs = editionQuery(new URLSearchParams({ 'where[path][equals]': `${league}/${edition}`, limit: '1' }))
  for (const f of DESCRIPTION_FIELDS) qs.set(`select[${f}]`, 'true')
  // A day, pinged when the edition, its stages or lineups change (TAGS.esportEdition, 2026-12-07).
  const tags = [TAGS.esportEdition(`${league}/${edition}`)]
  const doc = (await cmsDocs('esport-series', qs, tags, CACHE.entity))[0]
  const e = doc ? editionOf(doc) : null
  if (!e || !doc) return null
  const one = new URLSearchParams({ 'where[slug][equals]': league, limit: '1', depth: '0' })
  for (const f of COMPETITION_FIELDS) one.set(`select[${f}]`, 'true')
  const lDoc = (await cmsDocs('esport-leagues', one, [TAGS.esportCompetition(league)], CACHE.entity))[0]
  const competition = lDoc ? competitionOf(lDoc) : null
  if (!competition) return null
  const lineups = await cmsDocs('esport-lineups', lineupQuery(['where[series][equals]', String(doc.id)]), tags, CACHE.entity)
    .then((d) => d.map(lineupOf).filter((l): l is Lineup => l !== null))
    .catch(() => [] as Lineup[])
  return {
    competition,
    edition: { ...e, competition: e.competition ?? competition },
    lineups,
    description: descriptionOf(doc),
  }
}

/** The editions of the last three years with a page (the sitemap). */
export async function fetchEsportEditionPaths(): Promise<Array<{ path: string; endAt: string | null }>> {
  const qs = new URLSearchParams({
    limit: '5000',
    depth: '0',
    'select[path]': 'true',
    'select[endAt]': 'true',
  })
  qs.set('where[and][0][path][exists]', 'true')
  qs.set('where[and][1][beginAt][greater_than]', new Date(Date.now() - 3 * 365 * 86_400_000).toISOString().slice(0, 10))
  qs.set('where[and][2][tier][in]', 's,a,b')
  return (await cmsDocs('esport-series', qs, [TAGS.esport], CACHE.details)).flatMap((d) =>
    typeof d.path === 'string' ? [{ path: d.path, endAt: typeof d.endAt === 'string' ? d.endAt : null }] : []
  )
}

/** The competitions' slugs and last edition dates (the sitemap). */
export async function fetchEsportCompetitionSlugs(): Promise<Array<{ slug: string; lastAt: string | null }>> {
  const qs = new URLSearchParams({ limit: '2000', depth: '0', 'select[slug]': 'true', 'select[lastAt]': 'true' })
  qs.set('where[tier][in]', 's,a,b')
  return (await cmsDocs('esport-leagues', qs, [TAGS.esport], CACHE.details)).flatMap((d) =>
    typeof d.slug === 'string' ? [{ slug: d.slug, lastAt: typeof d.lastAt === 'string' ? d.lastAt : null }] : []
  )
}

/** Which of these stage slugs have a tournament page (the sync keeps the recent ones). */
export async function fetchStagePages(slugs: string[], cache?: EsportCache): Promise<Set<string>> {
  if (!slugs.length) return new Set()
  const qs = new URLSearchParams({ limit: String(slugs.length), depth: '0', 'select[slug]': 'true' })
  qs.set('where[slug][in]', slugs.join(','))
  const docs = await cmsDocs('esport-tournaments', qs, cache?.tags ?? [TAGS.esport], cache?.revalidate)
  return new Set(docs.flatMap((d) => (typeof d.slug === 'string' ? [d.slug] : [])))
}

// ─── Events calendar (/conferences/calendar) ─────────────────────────────────

const EVENT_KINDS: EventKind[] = ['showcase', 'awards', 'expo', 'conference', 'other']
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)

/** Every event, with its recap's slug and titles (published recaps only). */
export async function fetchEvents(): Promise<CalendarEvent[]> {
  const qs = new URLSearchParams({ limit: '500', depth: '1', sort: 'startAt' })
  for (const f of ['slug', 'title', 'fr', '_status']) qs.set(`populate[articles][${f}]`, 'true')
  const res = await cmsFetch(`${CMS_URL}/api/events?${qs.toString()}`, {
    next: { revalidate: CACHE.details, tags: [TAGS.events] },
  })
  if (!res.ok) throw new Error(`CMS events: ${res.status}`)
  const json = (await res.json()) as { docs?: Array<Record<string, unknown>> }
  return (json.docs ?? []).flatMap((d): CalendarEvent[] => {
    const name = str(d.name)
    const startAt = str(d.startAt)
    if (!name || !startAt || !str(d.slug)) return []
    const a = d.article as { slug?: string; title?: string; fr?: { title?: string | null } | null; _status?: string } | null
    const article =
      a && typeof a === 'object' && a.slug && a.title && a._status !== 'draft'
        ? { slug: a.slug, title: a.title, titleFr: str(a.fr?.title) }
        : null
    return [
      {
        slug: String(d.slug),
        name,
        kind: EVENT_KINDS.includes(d.kind as EventKind) ? (d.kind as EventKind) : 'other',
        startAt,
        timeKnown: d.timeKnown !== false,
        endAt: str(d.endAt),
        location: str(d.location),
        streamUrl: safeUrl(d.streamUrl),
        officialUrl: safeUrl(d.officialUrl),
        summary: str(d.summary),
        summaryFr: str(d.summaryFr),
        article,
      },
    ]
  })
}

/**
 * An article's share image (og:image), drawn by the CMS: its cover with the
 * headline (apps/cms `src/social/card.tsx`). `v` changes the URL when the
 * article does, so Facebook and the others don't keep an old one.
 */
export function articleShareImage(article: { id: string | number; updatedAt?: string }, fr = false): string {
  const v = Date.parse(article.updatedAt ?? '') || 0
  return `${CMS_URL}/api/social/og/${article.id}${fr ? '-fr' : ''}.jpg?v=${v}`
}
