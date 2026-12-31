// ─── Semantic search, step 2: the three searches side by side (2026-12-22) ────
// Over `article_chunks` (semantic-index.ts), three ways to rank the published
// articles for a query, to be compared on `eval-queries.ts` (step 3) before
// the winner replaces the site's search (step 4):
//   - keywords: Postgres full text (any of the words, `english` on English
//     passages, `french` on French ones, the header's words weigh most) plus
//     the trigram similarity of the query to the headers, for typos;
//   - semantic: the query's Voyage vector (`input_type: query`) against every
//     passage, an article scoring its best passage (exact scan: ~10,000
//     passages, a few milliseconds; no index needed at this size);
//   - hybrid (removed 2026-12-22): both fused; it scored below semantic alone.
// Step 3 (2026-12-22, docs/semantic-search-study.md): semantic found 94 % of the 32 queries in its
// top 3, keywords 72 %, the old ILIKE 25 %. Step 4: the site's search uses
// `siteSearch` below: semantic on the results page, keywords for the
// as-you-type suggestions (no Voyage call a keystroke), keywords too when the
// meaning finds nothing close enough or Voyage fails.
// GET /api/search/articles?q&mode&limit and GET /api/search/eval (editors)
// try one query and score the 32; /api/reader-api/search/articles is the
// site's (READER_API_SECRET). A query vector costs a few tokens: not logged.

import { sql } from '@payloadcms/db-postgres'
import type { Payload, PayloadHandler } from 'payload'
import { isEditorUser } from '../access/roles'
import { checkSecret } from '../lib/readers'
import type { FetchLike } from '../scout/anthropic'
import { EVAL_QUERIES, type EvalKind } from './eval-queries'
import { voyageEmbed } from './semantic-index'

export const SEARCH_MODES = ['keywords', 'semantic', 'site'] as const
export type SearchMode = (typeof SEARCH_MODES)[number]

export interface SearchHitRow {
  id: number
  slug: string
  title: string
  score: number
}

type Db = { drizzle: { execute: (q: unknown) => Promise<unknown> } }
const rowsOf = <T>(res: unknown): T[] =>
  (Array.isArray(res) ? res : ((res as { rows?: unknown[] }).rows ?? [])) as T[]
const dbOf = (payload: Payload) => payload.db as unknown as Db

/**
 * Small words of either language, dropped from keyword queries: each passage
 * is matched in its own language, so "de" (French) would match English text
 * ("Rio de Janeiro") and "the" French text. On 2026-12-22 "recette de crêpes"
 * found 60 articles through its "de".
 */
const STOPWORDS = new Set(
  (
    'a à au aux avec ce ces cet cette d dans de des du elle en est et il ils je l la le les leur lui ma mais me mes ' +
    'mon ne nous on ou où par pas pour qu que qui sa se ses son sur ta te tes ton tu un une vos votre vous y ' +
    'an and are as at be by for from has have in is it its of on or that the their this to was were what when ' +
    'which who will with'
  ).split(' '),
)

/** The query's words for to_tsquery, any of them: "zelda | movie". Empty: no word. Pure, tested. */
export function anyWords(q: string): string {
  const words = (q.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
    .filter((w) => !STOPWORDS.has(w))
    .slice(0, 16)
  return [...new Set(words)].join(' | ')
}

async function withArticles(
  payload: Payload,
  ranked: Array<{ id: number; score: number }>,
  limit: number,
): Promise<SearchHitRow[]> {
  const ids = ranked.slice(0, limit * 2).map((r) => Number(r.id))
  if (!ids.length) return []
  const rows = rowsOf<{ id: number; slug: string; title: string }>(
    await dbOf(payload).drizzle.execute(sql`
      SELECT "id", "slug", "title" FROM "articles"
      WHERE "status" = 'published' AND "id" IN ${ids}`),
  )
  const byId = new Map(rows.map((r) => [Number(r.id), r]))
  return ranked
    .filter((r) => byId.has(Number(r.id)))
    .slice(0, limit)
    .map((r) => ({ ...byId.get(Number(r.id))!, id: Number(r.id), score: Number(r.score) }))
}

/**
 * The site's keywords keep a result scoring at least this: any word in a
 * header scores 1 or more, a header only close to the query (a typo) needs a
 * trigram similarity of 0.5 ("recette de crêpes" met headers at 0.33 to 0.42,
 * 2026-12-22).
 */
export const KEYWORD_MIN_SCORE = 0.25

/**
 * `headersOnly`: the words must be in an article's header (title, excerpt,
 * game, tags), or the header close to the query (typos). The site's fallback
 * and suggestions use it: a word met in passing in a body ("recette" in
 * "recettes", revenue) made off-topic queries list dozens of articles.
 */
export async function searchKeywords(
  payload: Payload,
  q: string,
  limit = 10,
  opts: { headersOnly?: boolean } = {},
): Promise<SearchHitRow[]> {
  const words = anyWords(q)
  if (!words) return []
  const ranked = rowsOf<{ id: number; score: number }>(
    await dbOf(payload).drizzle.execute(sql`
      WITH tq AS (
        SELECT to_tsquery('english', ${words}) AS en, to_tsquery('french', ${words}) AS fr
      ),
      hits AS (
        SELECT c."article_id", max(ts_rank_cd(c."fts", CASE WHEN c."locale" = 'fr' THEN tq.fr ELSE tq.en END)) AS rank
        FROM "article_chunks" c, tq
        WHERE c."fts" @@ (CASE WHEN c."locale" = 'fr' THEN tq.fr ELSE tq.en END)
          AND (${!opts.headersOnly} OR c."position" = 0)
        GROUP BY c."article_id"
      ),
      fuzzy AS (
        SELECT "article_id", max(word_similarity(${q.toLowerCase()}, lower("text"))) AS sim
        FROM "article_chunks"
        WHERE "position" = 0 AND word_similarity(${q.toLowerCase()}, lower("text")) > 0.3
        GROUP BY "article_id"
      )
      SELECT coalesce(h."article_id", f."article_id") AS id,
        coalesce(h.rank, 0) + 0.5 * coalesce(f.sim, 0) AS score
      FROM hits h FULL JOIN fuzzy f ON f."article_id" = h."article_id"
      WHERE coalesce(h.rank, 0) + 0.5 * coalesce(f.sim, 0) >= ${opts.headersOnly ? KEYWORD_MIN_SCORE : 0}
      ORDER BY score DESC
      LIMIT ${Math.max(limit * 3, 50)}`),
  )
  return withArticles(payload, ranked, limit)
}

export async function searchSemantic(
  payload: Payload,
  vector: number[],
  limit = 10,
): Promise<SearchHitRow[]> {
  const ranked = rowsOf<{ id: number; score: number }>(
    await dbOf(payload).drizzle.execute(sql`
      SELECT "article_id" AS id, max(1 - ("embedding" <=> ${`[${vector.join(',')}]`}::vector)) AS score
      FROM "article_chunks"
      GROUP BY "article_id"
      ORDER BY score DESC
      LIMIT ${Math.max(limit * 3, 50)}`),
  )
  return withArticles(payload, ranked, limit)
}

/** The query's vector (Voyage, `input_type: query`). */
export async function queryVector(q: string, deps: { apiKey?: string; fetch?: FetchLike } = {}) {
  const apiKey = deps.apiKey ?? process.env.VOYAGE_API_KEY
  if (!apiKey) throw new Error('no VOYAGE_API_KEY')
  return (await voyageEmbed([q], 'query', { apiKey, fetch: deps.fetch })).vectors[0]
}

export async function searchArticlesBy(
  payload: Payload,
  q: string,
  mode: SearchMode,
  limit = 10,
  deps: { apiKey?: string; fetch?: FetchLike; vector?: number[] } = {},
): Promise<SearchHitRow[]> {
  if (mode === 'keywords') return searchKeywords(payload, q, limit)
  if (mode === 'site') return (await siteRanking(payload, q, 'full', { ...deps, limit })).hits
  const vector = deps.vector ?? (await queryVector(q, deps))
  return searchSemantic(payload, vector, limit)
}

// ─── The site's search (step 4) ──────────────────────────────────────────────

/**
 * A meaning hit is shown when it scores at least this (cosine similarity),
 * and within SCORE_BAND of the best. Calibrated on 2026-12-22: the evaluation
 * queries' best hits score 0.42 to 0.71 (typos lower, rescued by keywords),
 * off-topic queries ("recette de crêpes", "prix iphone 17", "transfert
 * ZywOo": no such article) 0.22 to 0.40.
 */
export const MIN_SCORE = 0.42
export const SCORE_BAND = 0.15
/** At most this many results a query (pages of the site's search). */
export const MAX_RESULTS = 60

/** The meaning hits worth showing: above MIN_SCORE and close to the best. Pure, tested. */
export function keepRelevant<T extends { score: number }>(hits: T[]): T[] {
  const top = hits[0]?.score ?? 0
  const floor = Math.max(MIN_SCORE, top - SCORE_BAND)
  return hits.filter((h) => h.score >= floor)
}

export type SiteEngine = 'semantic' | 'keywords'

async function siteRanking(
  payload: Payload,
  q: string,
  kind: 'full' | 'suggest',
  deps: { apiKey?: string; fetch?: FetchLike; vector?: number[]; limit?: number } = {},
): Promise<{ hits: SearchHitRow[]; engine: SiteEngine }> {
  const limit = deps.limit ?? MAX_RESULTS
  if (kind === 'full') {
    try {
      const vector = deps.vector ?? (await queryVector(q, deps))
      const hits = keepRelevant(await searchSemantic(payload, vector, limit))
      if (hits.length) return { hits, engine: 'semantic' }
    } catch (err) {
      payload.logger.warn({
        msg: '[search] semantic search failed, keywords instead',
        error: String(err),
      })
    }
  }
  return {
    hits: await searchKeywords(payload, q, limit, { headersOnly: true }),
    engine: 'keywords',
  }
}

export interface SiteSearchResult {
  ids: number[]
  total: number
  page: number
  totalPages: number
  engine: SiteEngine
  /** Results per category before the category filter (the /search chips). */
  facets?: Record<string, number>
}

/**
 * The site's search: the ranked articles, filtered by category and game
 * (main game or "also covers"), one page of ids. The website fetches the
 * articles themselves like its other lists.
 */
export async function siteSearch(
  payload: Payload,
  params: {
    q: string
    kind: 'full' | 'suggest'
    category?: string
    game?: string
    page?: number
    limit?: number
    facets?: boolean
  },
  deps: { apiKey?: string; fetch?: FetchLike } = {},
): Promise<SiteSearchResult> {
  const limit = params.limit ?? 20
  const page = Math.max(1, params.page ?? 1)
  const { hits, engine } = await siteRanking(payload, params.q, params.kind, deps)
  const ids = hits.map((h) => h.id)
  if (!ids.length)
    return {
      ids: [],
      total: 0,
      page,
      totalPages: 0,
      engine,
      ...(params.facets ? { facets: {} } : {}),
    }
  const gameFilter = params.game
    ? sql`AND (
        a."game_id" IN (SELECT g."id" FROM "games" g WHERE g."slug" = ${params.game})
        OR EXISTS (
          SELECT 1 FROM "articles_rels" r JOIN "games" g ON g."id" = r."games_id"
          WHERE r."parent_id" = a."id" AND r."path" = 'relatedGames' AND g."slug" = ${params.game}))`
    : sql``
  const rows = rowsOf<{ id: number; category: string | null }>(
    await dbOf(payload).drizzle.execute(sql`
      SELECT a."id", a."category"::text AS category FROM "articles" a
      WHERE a."id" IN ${ids} ${gameFilter}`),
  )
  const category = new Map(rows.map((r) => [Number(r.id), r.category]))
  const inGame = ids.filter((id) => category.has(id))
  const facets: Record<string, number> = {}
  for (const id of inGame) {
    const c = category.get(id)
    if (c) facets[c] = (facets[c] ?? 0) + 1
  }
  const matching = params.category
    ? inGame.filter((id) => category.get(id) === params.category)
    : inGame
  return {
    ids: matching.slice((page - 1) * limit, page * limit),
    total: matching.length,
    page,
    totalPages: Math.ceil(matching.length / limit),
    engine,
    ...(params.facets ? { facets } : {}),
  }
}

// ─── Scoring (step 3) ────────────────────────────────────────────────────────

export interface QueryScore {
  q: string
  kind: EvalKind
  /** 1-based rank of the first expected article in the top 10, null when absent. */
  rank: number | null
  top3: string[]
  ms: number
}

export interface ModeScore {
  mode: SearchMode
  hit1: number
  hit3: number
  hit10: number
  /** Mean reciprocal rank over the top 10. */
  mrr: number
  msMedian: number
  byKind: Record<string, { n: number; hit3: number }>
  queries: QueryScore[]
}

/** The scores of one mode from its per-query results. Pure, tested. */
export function scoreMode(mode: SearchMode, queries: QueryScore[]): ModeScore {
  const n = queries.length || 1
  const ranks = queries.map((x) => x.rank)
  const byKind: ModeScore['byKind'] = {}
  for (const x of queries) {
    const k = (byKind[x.kind] ??= { n: 0, hit3: 0 })
    k.n++
    if (x.rank !== null && x.rank <= 3) k.hit3++
  }
  const ms = queries.map((x) => x.ms).sort((a, b) => a - b)
  const round = (v: number) => Math.round(v * 1000) / 1000
  return {
    mode,
    hit1: round(ranks.filter((r) => r === 1).length / n),
    hit3: round(ranks.filter((r) => r !== null && r <= 3).length / n),
    hit10: round(ranks.filter((r) => r !== null).length / n),
    mrr: round(ranks.reduce<number>((s, r) => s + (r ? 1 / r : 0), 0) / n),
    msMedian: ms[Math.floor(ms.length / 2)] ?? 0,
    byKind,
    queries,
  }
}

export async function runEval(
  payload: Payload,
  deps: { apiKey?: string; fetch?: FetchLike } = {},
): Promise<ModeScore[]> {
  const vectors = new Map<string, number[]>()
  const out: ModeScore[] = []
  for (const mode of SEARCH_MODES) {
    const queries: QueryScore[] = []
    for (const e of EVAL_QUERIES) {
      if (mode !== 'keywords' && !vectors.has(e.q)) vectors.set(e.q, await queryVector(e.q, deps))
      const t0 = performance.now()
      const hits = await searchArticlesBy(payload, e.q, mode, 10, {
        ...deps,
        vector: vectors.get(e.q),
      })
      const ms = Math.round(performance.now() - t0)
      const i = hits.findIndex((h) => e.expect.includes(h.slug))
      queries.push({
        q: e.q,
        kind: e.kind,
        rank: i < 0 ? null : i + 1,
        top3: hits.slice(0, 3).map((h) => h.slug),
        ms,
      })
    }
    out.push(scoreMode(mode, queries))
  }
  return out
}

// ─── Endpoints (editors) ─────────────────────────────────────────────────────

export const searchArticlesHandler: PayloadHandler = async (req) => {
  if (!isEditorUser(req.user)) return Response.json({ error: 'editors only' }, { status: 403 })
  const url = new URL(req.url ?? '', 'http://x')
  const q = (url.searchParams.get('q') ?? '').trim().slice(0, 200)
  const mode = (url.searchParams.get('mode') ?? 'site') as SearchMode
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 10, 1), 50)
  if (!q) return Response.json({ error: 'q is required' }, { status: 400 })
  if (!SEARCH_MODES.includes(mode))
    return Response.json({ error: `mode: ${SEARCH_MODES.join(', ')}` }, { status: 400 })
  const t0 = performance.now()
  const hits = await searchArticlesBy(req.payload, q, mode, limit)
  return Response.json({ q, mode, ms: Math.round(performance.now() - t0), hits })
}

export const searchEvalHandler: PayloadHandler = async (req) => {
  if (!isEditorUser(req.user)) return Response.json({ error: 'editors only' }, { status: 403 })
  return Response.json({ modes: await runEval(req.payload) })
}

/** Whether any passage is indexed. */
export async function indexReady(payload: Payload): Promise<boolean> {
  const rows = rowsOf<{ ready: boolean }>(
    await dbOf(payload).drizzle.execute(
      sql`SELECT EXISTS (SELECT 1 FROM "article_chunks") AS ready`,
    ),
  )
  return Boolean(rows[0]?.ready)
}

/**
 * GET /api/reader-api/search/articles?q&kind=full|suggest&category&game&page&limit&facets=1
 * (READER_API_SECRET): the website's search, ids in rank order.
 */
export const siteSearchHandler: PayloadHandler = async (req) => {
  const denied = checkSecret(req.headers)
  if (denied) return denied
  // Nothing indexed yet (a fresh clone, CI: no VOYAGE_API_KEY): the website
  // falls back to its older search rather than finding nothing.
  if (!(await indexReady(req.payload)))
    return Response.json({ error: 'search index empty' }, { status: 503 })
  const url = new URL(req.url ?? '', 'http://x')
  const q = (url.searchParams.get('q') ?? '').trim().slice(0, 200)
  if (!q) return Response.json({ ids: [], total: 0, page: 1, totalPages: 0, engine: 'keywords' })
  const result = await siteSearch(req.payload, {
    q,
    kind: url.searchParams.get('kind') === 'suggest' ? 'suggest' : 'full',
    category: url.searchParams.get('category') || undefined,
    game: url.searchParams.get('game') || undefined,
    page: Number(url.searchParams.get('page')) || 1,
    limit: Math.min(Math.max(Number(url.searchParams.get('limit')) || 20, 1), 50),
    facets: url.searchParams.get('facets') === '1',
  })
  return Response.json(result)
}

// ─── Step 5: passages for the MCP, "Read next" (2026-12-22) ──────────────────

export interface PassageHit {
  id: number
  slug: string
  title: string
  locale: string
  /** 0 the header, 1… the body's passages. */
  position: number
  text: string
  score: number
}

/**
 * The articles closest in meaning to a query, each with its best passage
 * (the MCP's `semantic_search`, for assistants to quote). Same floor as the
 * site (`keepRelevant`): nothing when nothing is close.
 */
export async function searchPassages(
  payload: Payload,
  q: string,
  limit = 5,
  deps: { apiKey?: string; fetch?: FetchLike; vector?: number[] } = {},
): Promise<PassageHit[]> {
  const vector = deps.vector ?? (await queryVector(q, deps))
  const v = `[${vector.join(',')}]`
  const rows = rowsOf<PassageHit>(
    await dbOf(payload).drizzle.execute(sql`
      SELECT * FROM (
        SELECT DISTINCT ON (c."article_id")
          c."article_id" AS id, a."slug", a."title", c."locale", c."position", c."text",
          1 - (c."embedding" <=> ${v}::vector) AS score
        FROM "article_chunks" c JOIN "articles" a ON a."id" = c."article_id"
        WHERE a."status" = 'published'
        ORDER BY c."article_id", c."embedding" <=> ${v}::vector
      ) best
      ORDER BY score DESC
      LIMIT ${Math.min(limit, 20) * 3}`),
  )
  return keepRelevant(rows.map((r) => ({ ...r, id: Number(r.id), score: Number(r.score) }))).slice(
    0,
    limit,
  )
}

/** "Read next" by meaning: at least this close (headers), calibrated by eye on 2026-12-22. */
export const RELATED_MIN_SCORE = 0.5

/**
 * The published articles whose header is closest in meaning to this one's
 * (English headers, the French when it has no English one). No Voyage call:
 * the vectors are already there. Sorted by `score`, never by `<=>` (here and
 * in closestPublished): the operator alone in ORDER BY goes through the HNSW
 * index, which picks ~40 passages before the filters, headers or not, and
 * could answer nothing (2026-12-31).
 */
export async function relatedArticles(
  payload: Payload,
  articleId: number,
  limit = 3,
): Promise<Array<{ id: number; score: number }>> {
  const rows = rowsOf<{ id: number; score: number }>(
    await dbOf(payload).drizzle.execute(sql`
      WITH me AS (
        SELECT "embedding" FROM "article_chunks"
        WHERE "article_id" = ${articleId} AND "position" = 0
        ORDER BY ("locale" = 'en') DESC LIMIT 1
      )
      SELECT c."article_id" AS id, 1 - (c."embedding" <=> me."embedding") AS score
      FROM "article_chunks" c JOIN "articles" a ON a."id" = c."article_id", me
      WHERE c."position" = 0 AND c."locale" = 'en' AND c."article_id" <> ${articleId}
        AND a."status" = 'published'
      ORDER BY score DESC
      LIMIT ${Math.min(limit, 12)}`),
  )
  return rows
    .map((r) => ({ id: Number(r.id), score: Number(r.score) }))
    .filter((r) => r.score >= RELATED_MIN_SCORE)
}

/** GET /api/reader-api/search/passages?q&limit (READER_API_SECRET): the MCP's semantic_search. */
export const passagesHandler: PayloadHandler = async (req) => {
  const denied = checkSecret(req.headers)
  if (denied) return denied
  const url = new URL(req.url ?? '', 'http://x')
  const q = (url.searchParams.get('q') ?? '').trim().slice(0, 300)
  if (!q) return Response.json({ error: 'q is required' }, { status: 400 })
  if (!(await indexReady(req.payload)))
    return Response.json({ error: 'search index empty' }, { status: 503 })
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 5, 1), 10)
  return Response.json({ hits: await searchPassages(req.payload, q, limit) })
}

/** GET /api/reader-api/search/related?article&limit (READER_API_SECRET): "Read next". */
export const relatedHandler: PayloadHandler = async (req) => {
  const denied = checkSecret(req.headers)
  if (denied) return denied
  const url = new URL(req.url ?? '', 'http://x')
  const articleId = Number(url.searchParams.get('article'))
  if (!Number.isInteger(articleId) || articleId <= 0)
    return Response.json({ error: 'article id' }, { status: 400 })
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 3, 1), 12)
  return Response.json({ related: await relatedArticles(req.payload, articleId, limit) })
}

// ─── Step 5: the scout's duplicates, as a hint (2026-12-22) ──────────────────

/** A draft this close to a published article's header gets a "Déjà traité ?" line on its card. */
export const SIMILAR_MIN_SCORE = 0.75

/**
 * The published article closest in meaning to a draft (its title and
 * excerpt against every published header), when it is SIMILAR_MIN_SCORE or
 * closer. A hint on the Discord card, never a decision: null on any doubt
 * (no key, Voyage down, nothing indexed, nothing close).
 */
export async function closestPublished(
  payload: Payload,
  text: string,
  deps: { apiKey?: string; fetch?: FetchLike } = {},
): Promise<{ id: number; slug: string; title: string; score: number } | null> {
  const apiKey = deps.apiKey ?? process.env.VOYAGE_API_KEY
  if (!apiKey || !text.trim()) return null
  try {
    const [vector] = (await voyageEmbed([text], 'document', { apiKey, fetch: deps.fetch })).vectors
    const v = `[${vector.join(',')}]`
    const rows = rowsOf<{ id: number; slug: string; title: string; score: number }>(
      await dbOf(payload).drizzle.execute(sql`
        SELECT a."id", a."slug", a."title", 1 - (c."embedding" <=> ${v}::vector) AS score
        FROM "article_chunks" c JOIN "articles" a ON a."id" = c."article_id"
        WHERE c."position" = 0 AND a."status" = 'published'
        ORDER BY score DESC
        LIMIT 1`),
    )
    const best = rows[0]
    return best && Number(best.score) >= SIMILAR_MIN_SCORE
      ? { ...best, id: Number(best.id), score: Number(best.score) }
      : null
  } catch (err) {
    payload.logger.warn({ msg: '[search] closest published article skipped', error: String(err) })
    return null
  }
}
