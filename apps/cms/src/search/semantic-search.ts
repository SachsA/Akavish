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
//   - hybrid: both rankings fused (reciprocal rank fusion, k = 60).
// GET /api/search/articles?q&mode&limit (editors, for now) answers one query;
// GET /api/search/eval (editors) runs the 32 evaluation queries in the three
// modes and scores them. A query vector costs a few tokens: not logged.

import { sql } from '@payloadcms/db-postgres'
import type { Payload, PayloadHandler } from 'payload'
import { isEditorUser } from '../access/roles'
import type { FetchLike } from '../scout/anthropic'
import { EVAL_QUERIES, type EvalKind } from './eval-queries'
import { voyageEmbed } from './semantic-index'

export const SEARCH_MODES = ['keywords', 'semantic', 'hybrid'] as const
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

/** The query's words for to_tsquery, any of them: "zelda | movie". Empty: no word. Pure, tested. */
export function anyWords(q: string): string {
  const words = (q.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 16)
  return [...new Set(words)].join(' | ')
}

/** Reciprocal rank fusion of rankings (ids, best first). Pure, tested. */
export function fuse(rankings: number[][], k = 60): Array<{ id: number; score: number }> {
  const scores = new Map<number, number>()
  for (const ranking of rankings)
    ranking.forEach((id, i) => scores.set(id, (scores.get(id) ?? 0) + 1 / (k + i + 1)))
  return [...scores].map(([id, score]) => ({ id, score })).sort((a, b) => b.score - a.score)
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

export async function searchKeywords(
  payload: Payload,
  q: string,
  limit = 10,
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

export async function searchHybrid(
  payload: Payload,
  q: string,
  vector: number[],
  limit = 10,
): Promise<SearchHitRow[]> {
  const [kw, sem] = await Promise.all([
    searchKeywords(payload, q, 50),
    searchSemantic(payload, vector, 50),
  ])
  const fused = fuse([kw.map((h) => h.id), sem.map((h) => h.id)])
  const byId = new Map([...kw, ...sem].map((h) => [h.id, h]))
  return fused.slice(0, limit).map((f) => ({ ...byId.get(f.id)!, score: f.score }))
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
  const vector = deps.vector ?? (await queryVector(q, deps))
  return mode === 'semantic'
    ? searchSemantic(payload, vector, limit)
    : searchHybrid(payload, q, vector, limit)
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
  const mode = (url.searchParams.get('mode') ?? 'hybrid') as SearchMode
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
