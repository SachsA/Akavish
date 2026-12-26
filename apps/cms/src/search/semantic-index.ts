// ─── Semantic search, step 1: the articles as passages and vectors (2026-12-22) ─
// Every published article, in English and (when translated) in French, is cut
// into passages: a header (title, excerpt, game, tags) and ~300-word chunks of
// its text with some overlap. Each passage gets a vector from Voyage AI
// (voyage-4, 1024 dimensions, multilingual) and a full-text vector (Postgres
// tsvector, header weighted A), both in `article_chunks` (migration
// 20261222_120000_semantic_search: pgvector, pg_trgm). Step 2 searches them
// three ways (keywords, meaning, both) and step 3 compares the three on the
// queries of `eval-queries.ts` (docs/semantic-search-study.md).
//
// The `semanticIndex` task runs every minute (payload.config.ts): it drops the
// passages of articles no longer published, then (re)indexes the published
// ones whose passages are missing, older than the article or from another
// model. An article whose text didn't change is only stamped as checked: no
// call. One Voyage request a run, at most SEMANTIC_INDEX_TOKENS_PER_RUN
// tokens (9,000 by default: Voyage's limits without a payment method are 3
// requests and 10,000 tokens a minute; raise it once one is added). A 429 or
// an error stops the run, the next one takes over. Nothing without
// VOYAGE_API_KEY. Cost: 0.06 $ per million tokens after the first 200 million
// (free), recorded in scout-usage (purpose `embeddings`, outside the scout's
// budget).

import { createHash } from 'node:crypto'
import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'
import type { FetchLike } from '../scout/anthropic'
import { articleText } from '../lib/hook'

export const EMBED_MODEL = 'voyage-4'
export const EMBED_DIMENSIONS = 1024
/** Bumped when the passages change shape: every article is cut and embedded again. */
export const CHUNKER_VERSION = 1
export const CHUNK_WORDS = 300
export const CHUNK_OVERLAP = 50
export const EMBED_PURPOSE = 'embeddings'
/** voyage-4, per million tokens (after the free 200 million). */
const PRICE_PER_MTOK = 0.06
const VOYAGE_URL = 'https://api.voyageai.com/v1/embeddings'

export type Locale = 'en' | 'fr'

export interface Passage {
  locale: Locale
  /** 0: the header (title, excerpt, game, tags); 1…: the text, in order. */
  position: number
  text: string
}

interface ArticleDoc {
  id: number | string
  title?: string | null
  excerpt?: string | null
  content?: unknown
  game?: { name?: string | null } | number | null
  tags?: Array<{ name?: string | null } | number> | null
  fr?: {
    title?: string | null
    excerpt?: string | null
    content?: unknown
    status?: string | null
  } | null
}

/** Words cut into overlapping windows of `size` words, `overlap` shared. Pure, tested. */
export function chunkWords(text: string, size = CHUNK_WORDS, overlap = CHUNK_OVERLAP): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  if (!words.length) return []
  if (words.length <= size) return [words.join(' ')]
  const step = Math.max(1, size - overlap)
  const out: string[] = []
  for (let start = 0; start < words.length; start += step) {
    out.push(words.slice(start, start + size).join(' '))
    if (start + size >= words.length) break
  }
  return out
}

const nameOf = (v: unknown): string | null =>
  v && typeof v === 'object' && typeof (v as { name?: unknown }).name === 'string'
    ? (v as { name: string }).name.trim() || null
    : null

/** One language's passages of an article (header first). Empty when that language has no text. Pure, tested. */
export function passagesOf(a: ArticleDoc, locale: Locale): Passage[] {
  const src =
    locale === 'en'
      ? { title: a.title, excerpt: a.excerpt, content: a.content }
      : a.fr && (a.fr.status === 'auto' || a.fr.status === 'edited') && a.fr.title
        ? { title: a.fr.title, excerpt: a.fr.excerpt, content: a.fr.content }
        : null
  if (!src?.title) return []
  const game = nameOf(a.game)
  const tags = (a.tags ?? []).map(nameOf).filter((t): t is string => !!t)
  const header = [
    src.title,
    src.excerpt ?? '',
    game ? `${locale === 'fr' ? 'Jeu' : 'Game'}: ${game}` : '',
    tags.length ? `Tags: ${tags.join(', ')}` : '',
  ]
    .map((s) => s.trim())
    .filter(Boolean)
    .join('\n')
  const body = chunkWords(articleText(src.content, Number.MAX_SAFE_INTEGER))
  return [
    { locale, position: 0, text: header },
    ...body.map((text, i) => ({ locale, position: i + 1, text })),
  ]
}

/** What a language's passages were made from: same hash, nothing to embed again. Pure. */
export function passagesHash(passages: Passage[]): string {
  return createHash('sha256')
    .update(`${EMBED_MODEL}|${CHUNKER_VERSION}|${passages.map((p) => p.text).join('\u0000')}`)
    .digest('hex')
    .slice(0, 40)
}

/** A rough token count (Voyage's own is returned with the answer). Pure. */
export const estimateTokens = (texts: string[]): number =>
  Math.ceil(texts.reduce((n, t) => n + t.length, 0) / 4)

export class VoyageError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}

/** Vectors for `texts`, in order, and the tokens Voyage counted. */
export async function voyageEmbed(
  texts: string[],
  inputType: 'document' | 'query',
  opts: { apiKey: string; fetch?: FetchLike },
): Promise<{ vectors: number[][]; tokens: number }> {
  const res = await (opts.fetch ?? fetch)(VOYAGE_URL, {
    method: 'POST',
    headers: { authorization: `Bearer ${opts.apiKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      input: texts,
      model: EMBED_MODEL,
      input_type: inputType,
      output_dimension: EMBED_DIMENSIONS,
      truncation: true,
    }),
    signal: AbortSignal.timeout(60_000),
  })
  if (!res.ok) {
    const detail = (await res.text().catch(() => '')).slice(0, 200)
    throw new VoyageError(`Voyage ${res.status}: ${detail}`, res.status)
  }
  const body = (await res.json()) as {
    data?: Array<{ embedding: number[]; index: number }>
    usage?: { total_tokens?: number }
  }
  const data = [...(body.data ?? [])].sort((x, y) => x.index - y.index)
  if (data.length !== texts.length || data.some((d) => d.embedding?.length !== EMBED_DIMENSIONS))
    throw new VoyageError('Voyage: unexpected answer', 502)
  return {
    vectors: data.map((d) => d.embedding),
    tokens: body.usage?.total_tokens ?? estimateTokens(texts),
  }
}

const vectorLiteral = (v: number[]) => `[${v.join(',')}]`

type Db = { drizzle: { execute: (q: unknown) => Promise<unknown> } }
const rowsOf = <T>(res: unknown): T[] =>
  (Array.isArray(res) ? res : ((res as { rows?: unknown[] }).rows ?? [])) as T[]

export interface IndexRun {
  removed: number
  checked: number
  embedded: number
  passages: number
  tokens: number
  costUsd: number
  stopped?: string
  skipped?: string
}

const TOKENS_PER_RUN = () => {
  const n = Number(process.env.SEMANTIC_INDEX_TOKENS_PER_RUN)
  return Number.isFinite(n) && n > 0 ? n : 9_000
}

/**
 * One run of the `semanticIndex` task. `deps` lets the tests fake Voyage and
 * the clock.
 */
export async function runSemanticIndex(
  payload: Payload,
  deps: { apiKey?: string; fetch?: FetchLike; tokensPerRun?: number; limit?: number } = {},
): Promise<IndexRun> {
  const run: IndexRun = { removed: 0, checked: 0, embedded: 0, passages: 0, tokens: 0, costUsd: 0 }
  const apiKey = deps.apiKey ?? process.env.VOYAGE_API_KEY
  if (!apiKey) return { ...run, skipped: 'no VOYAGE_API_KEY' }
  const db = payload.db as unknown as Db

  // Articles unpublished or archived since: their passages go.
  run.removed = rowsOf<{ id: number }>(
    await db.drizzle.execute(sql`
      DELETE FROM "article_chunks" c USING "articles" a
      WHERE a."id" = c."article_id" AND a."status" <> 'published'
      RETURNING c."id"`),
  ).length

  // Published, and not checked since its last change with this model.
  const due = rowsOf<{ id: number }>(
    await db.drizzle.execute(sql`
      SELECT a."id" FROM "articles" a
      WHERE a."status" = 'published'
        AND NOT EXISTS (
          SELECT 1 FROM "article_chunks" c
          WHERE c."article_id" = a."id" AND c."model" = ${EMBED_MODEL}
            AND c."checked_at" >= a."updated_at")
      ORDER BY a."published_at" DESC NULLS LAST
      LIMIT ${deps.limit ?? 50}`),
  )
  if (!due.length) return run

  const budget = deps.tokensPerRun ?? TOKENS_PER_RUN()
  // What this run embeds: whole languages of whole articles, within the budget.
  const work: Array<{ articleId: number; locale: Locale; hash: string; passages: Passage[] }> = []
  const unchanged: Array<{ articleId: number; locales: Locale[] }> = []
  const gone: Array<{ articleId: number; locale: Locale }> = []
  let planned = 0
  for (const { id } of due) {
    const articleId = Number(id)
    const doc = (await payload.findByID({
      collection: 'articles',
      id: articleId,
      depth: 1,
      overrideAccess: true,
    })) as unknown as ArticleDoc
    const have = rowsOf<{ locale: Locale; source_hash: string }>(
      await db.drizzle.execute(sql`
        SELECT DISTINCT "locale", "source_hash" FROM "article_chunks"
        WHERE "article_id" = ${articleId} AND "model" = ${EMBED_MODEL}`),
    )
    const same: Locale[] = []
    const todo: typeof work = []
    for (const locale of ['en', 'fr'] as const) {
      const passages = passagesOf(doc, locale)
      const old = have.find((h) => h.locale === locale)
      if (!passages.length) {
        if (old) gone.push({ articleId, locale })
        continue
      }
      const hash = passagesHash(passages)
      if (old?.source_hash === hash) same.push(locale)
      else todo.push({ articleId, locale, hash, passages })
    }
    const cost = estimateTokens(todo.flatMap((t) => t.passages.map((p) => p.text)))
    // Always at least one article a run, even a long one (Voyage truncates
    // inputs, never the request, below its own limits).
    if (todo.length && planned > 0 && planned + cost > budget) break
    planned += cost
    work.push(...todo)
    unchanged.push({ articleId, locales: same })
    if (planned >= budget) break
  }

  for (const g of gone) {
    await db.drizzle.execute(
      sql`DELETE FROM "article_chunks" WHERE "article_id" = ${g.articleId} AND "locale" = ${g.locale}`,
    )
  }

  if (work.length) {
    const texts = work.flatMap((w) => w.passages.map((p) => p.text))
    let embedded: { vectors: number[][]; tokens: number }
    try {
      embedded = await voyageEmbed(texts, 'document', { apiKey, fetch: deps.fetch })
    } catch (err) {
      run.stopped = err instanceof Error ? err.message : String(err)
      // Said every time, a 429 too (Voyage's rate limits): on 2026-12-22 the
      // free tier's 10,000 tokens a minute stopped the indexing silently.
      payload.logger.warn({ msg: '[search] embedding failed', error: run.stopped, tokens: planned })
      return run
    }
    let i = 0
    for (const w of work) {
      const cfg = w.locale === 'fr' ? 'french' : 'english'
      await db.drizzle.execute(
        sql`DELETE FROM "article_chunks" WHERE "article_id" = ${w.articleId} AND "locale" = ${w.locale}`,
      )
      for (const p of w.passages) {
        const vector = vectorLiteral(embedded.vectors[i++])
        await db.drizzle.execute(sql`
          INSERT INTO "article_chunks"
            ("article_id", "locale", "position", "text", "fts", "embedding", "model", "source_hash", "checked_at")
          VALUES (
            ${w.articleId}, ${w.locale}, ${p.position}, ${p.text},
            setweight(to_tsvector(${cfg}::regconfig, ${p.text}), ${p.position === 0 ? 'A' : 'D'}::"char"),
            ${vector}::vector, ${EMBED_MODEL}, ${w.hash}, now())`)
        run.passages++
      }
    }
    run.embedded = new Set(work.map((w) => w.articleId)).size
    run.tokens = embedded.tokens
    run.costUsd = (embedded.tokens / 1_000_000) * PRICE_PER_MTOK
    await payload.create({
      collection: 'scout-usage',
      data: {
        kind: 'llm',
        purpose: EMBED_PURPOSE,
        model: EMBED_MODEL,
        inputTokens: embedded.tokens,
        outputTokens: 0,
        costUsd: run.costUsd,
      },
      overrideAccess: true,
    })
  }

  // Checked: nothing left to do until the article changes again.
  for (const u of unchanged) {
    await db.drizzle.execute(
      sql`UPDATE "article_chunks" SET "checked_at" = now() WHERE "article_id" = ${u.articleId}`,
    )
    run.checked++
  }
  return run
}
