// ─── Esport descriptions (2026-12-02) ────────────────────────────────────────
// A short description in English and French for every player, team,
// competition and edition, so their pages aren't bare (a friend's review: "la
// page profil d'un joueur, je la trouve vide"). Written by Haiku from what
// Akavish already stores, nothing else: no scraping, no web search, and the
// model may only use the facts it is given. Too few facts, no description.
// No winners of competitions or editions (the site hides them behind the
// anti-spoil switch); a team's titles once two weeks old.
//
// The `esportDescriptions` job (payload.config.ts, every 5 minutes) takes up
// to 500: first those never looked at or whose facts changed (the hook in
// description-fields.ts empties `descriptionAt`), then a re-check of the
// oldest (editions every day, the rest every week: an edition's status moves
// with the calendar). Same facts as last time (`descriptionKey`), no call.
// Writes skip the site's revalidation: a page picks its description up at its
// next timed refresh. Costs in `scout-usage` (purpose "esport-desc"), under
// their own monthly cap (ESPORT_DESC_MONTHLY_BUDGET_USD, 10 $), outside the
// scout's budget. About 0.00021 $ a description (measured on the first 50).

import { createHash } from 'node:crypto'
import type { CollectionSlug, Payload, Where } from 'payload'
import { callTool, type FetchLike } from '../scout/anthropic'
import { scoutConfig } from '../scout/config'
import { costUsd } from '../scout/pricing'
import { GAME_LABEL, type EsportGame } from './pandascore'

export type DescKind = 'player' | 'team' | 'league' | 'series'

export const DESC_COLLECTION: Record<DescKind, CollectionSlug> = {
  league: 'esport-leagues',
  series: 'esport-series',
  team: 'esport-teams',
  player: 'esport-players',
}

/** Competitions and editions first: fewer, and their pages are the most visited. */
const KINDS: DescKind[] = ['league', 'series', 'team', 'player']

export const DESC_PURPOSE = 'esport-desc'
/** Descriptions a run looks at (written or re-checked). */
export const DESC_PER_RUN = 500
/** Calls at once inside a run: 500 in ~3-4 minutes. */
const PARALLEL = 5
const DAY = 86_400_000
/** How long a description stands before its facts are read again. */
const RECHECK_MS: Record<DescKind, number> = {
  league: 7 * DAY,
  series: DAY,
  team: 7 * DAY,
  player: 7 * DAY,
}

const BUDGET_USD = () => {
  const n = Number(process.env.ESPORT_DESC_MONTHLY_BUDGET_USD)
  return Number.isFinite(n) && n > 0 ? n : 10
}

// ─── Facts (pure) ────────────────────────────────────────────────────────────

// An edition's facts say "edition" (the collection is esport-series).
export type Facts = Record<string, unknown> & { kind: Exclude<DescKind, 'series'> | 'edition' }

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)
const TIER_WORD: Record<string, string> = {
  s: 'S (the top level)',
  a: 'A',
  b: 'B',
  c: 'C',
}
const tierOf = (v: unknown): string | null => TIER_WORD[String(v ?? '')] ?? null
const game = (v: unknown): string | null => GAME_LABEL[v as EsportGame] ?? null

let regions: Intl.DisplayNames | null = null
/** "FR" → "France"; null when not a country code. */
export function countryOf(code: unknown): string | null {
  const c = str(code)?.toUpperCase()
  if (!c || !/^[A-Z]{2}$/.test(c)) return null
  try {
    regions ??= new Intl.DisplayNames(['en'], { type: 'region' })
    const name = regions.of(c)
    return name && name !== c ? name : null
  } catch {
    return null
  }
}

const yearOf = (iso: unknown): number | null => {
  const s = str(iso)
  return s && /^\d{4}/.test(s) ? Number(s.slice(0, 4)) : null
}
const dayOf = (iso: unknown): string | null => {
  const s = str(iso)
  return s && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null
}
/** Drop the empty values, so the fingerprint only moves with real facts. */
const compact = <T extends Record<string, unknown>>(o: T): T =>
  Object.fromEntries(
    Object.entries(o).filter(
      ([, v]) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length),
    ),
  ) as T

export type TeamRef = { name: string; tier?: string | null }

export function playerFacts(
  doc: Record<string, unknown>,
  team: TeamRef | null,
  formerTeam: TeamRef | null,
): Facts | null {
  const nickname = str(doc.name)
  const g = game(doc.game)
  if (!nickname || !g) return null
  const realName = [str(doc.firstName), str(doc.lastName)].filter(Boolean).join(' ') || null
  const nationality = countryOf(doc.nationality)
  const role = str(doc.role)
  // Who they are, and where they play or played: else nothing to say.
  if (!team && !formerTeam) return null
  if (!realName && !nationality && !role) return null
  return compact({
    kind: 'player' as const,
    nickname,
    realName,
    nationality,
    role,
    game: g,
    team: team?.name ?? null,
    teamTier: team ? tierOf(team.tier) : null,
    formerTeam: team ? null : (formerTeam?.name ?? null),
  })
}

export type Title = { edition: string; year: number | null }

export function teamFacts(doc: Record<string, unknown>, titles: Title[]): Facts | null {
  const name = str(doc.name)
  const g = game(doc.game)
  if (!name || !g) return null
  const roster = Array.isArray(doc.players)
    ? doc.players.flatMap((p) => {
        const n = p && typeof p === 'object' ? str((p as Record<string, unknown>).name) : null
        return n ? [n] : []
      })
    : []
  const country = countryOf(doc.location)
  if (!roster.length && !country && !titles.length) return null
  return compact({
    kind: 'team' as const,
    name,
    acronym: str(doc.acronym),
    game: g,
    country,
    level: tierOf(doc.tier),
    roster: roster.slice(0, 7),
    titlesInOurRecords: titles.length || null,
    recentTitles: titles.slice(0, 5).map((t) => (t.year ? `${t.edition} (${t.year})` : t.edition)),
  })
}

/**
 * No winners in the competitions' and editions' descriptions: the site hides
 * them behind the anti-spoil switch (ChampionReveal), and a description shows
 * to everyone. A team's titles are named once over for this long.
 */
export const SPOILER_MS = 14 * DAY

export type EditionRow = { name: string; year: number | null }

export function leagueFacts(doc: Record<string, unknown>, editions: EditionRow[]): Facts | null {
  const name = str(doc.name)
  const g = game(doc.game)
  if (!name || !g || !editions.length) return null
  const years = editions.map((e) => e.year).filter((y): y is number => y !== null)
  return compact({
    kind: 'league' as const,
    name,
    game: g,
    level: tierOf(doc.tier),
    editionsInOurRecords: editions.length,
    firstYearInOurRecords: years.length ? Math.min(...years) : null,
    latestEdition: editions[0]?.name ?? null,
  })
}

export type EditionStatus = 'upcoming' | 'running' | 'past'

export function seriesStatus(doc: Record<string, unknown>, now: Date): EditionStatus | null {
  const begin = Date.parse(String(doc.beginAt ?? ''))
  if (!Number.isFinite(begin)) return null
  const end = Date.parse(String(doc.endAt ?? ''))
  if (begin > now.getTime()) return 'upcoming'
  return Number.isFinite(end) && end < now.getTime() ? 'past' : 'running'
}

export function seriesFacts(
  doc: Record<string, unknown>,
  competition: string | null,
  now: Date,
): Facts | null {
  const name = str(doc.name)
  const g = game(doc.game)
  const status = seriesStatus(doc, now)
  if (!name || !g || !competition || !status) return null
  const stages = Array.isArray(doc.stages)
    ? doc.stages.flatMap((s) => {
        const n = s && typeof s === 'object' ? str((s as Record<string, unknown>).name) : null
        return n ? [n] : []
      })
    : []
  return compact({
    // "edition", not PandaScore's "series": the model wrote "a Dota 2 series".
    kind: 'edition' as const,
    competition,
    edition: name,
    year: (typeof doc.year === 'number' ? doc.year : null) ?? yearOf(doc.beginAt),
    game: g,
    level: tierOf(doc.tier),
    status,
    starts: dayOf(doc.beginAt),
    ends: dayOf(doc.endAt),
    country: countryOf(doc.country),
    prizePool: str(doc.prizePool),
    stages: [...new Set(stages)].slice(0, 8),
  })
}

/** The facts' fingerprint: same facts, same description, no new call. */
/**
 * The prompt's version, in every key: a description written with an older
 * one is rewritten at its next re-check. v2 (2026-12-02): no
 * "rated by Akavish", a competition isn't always a league; v3 (same day): the
 * level plainly, without "rated by the data provider".
 */
export const PROMPT_VERSION = 'v3'

export function factsKey(f: Facts | null): string {
  return f
    ? `${PROMPT_VERSION}:${createHash('sha1').update(JSON.stringify(f)).digest('hex').slice(0, 16)}`
    : 'none'
}

// ─── The prompt (pure) ───────────────────────────────────────────────────────

export const DESC_SYSTEM = `You write the short description at the top of an esport page on Akavish, a gaming news site, in English and in French.

Rules:
- Use only the facts given. Never add anything you know or think you know about this player, team or competition: no achievements, no history, no stats, no opinions. If it isn't in the facts, it isn't in the text.
- 1 to 3 sentences, 60 words at most in each language. Plain, neutral, factual. No superlatives, no hype, no emojis, no em dashes.
- Names exactly as given (nicknames keep their spelling and capitals).
- Levels plainly, never who sets them, always in this form: "a tier S team", "a tier B competition" / "une équipe de niveau S", "une compétition de niveau B" ("Mineski-X is a tier A Dota 2 team from the Philippines"). Never the words "rated", "ranked", "according to", "classée", "selon", and never "on Akavish" after a level.
- A competition (kind "league") can be a recurring league, a circuit or a one-off event: call it a competition ("une compétition"), never a league unless its name says so.
- "inOurRecords" counts are what Akavish lists, not all-time totals: "Akavish lists 9 editions since 2022" / "Akavish recense 9 éditions depuis 2022", "3 titles listed on Akavish" / "3 titres recensés sur Akavish", or leave the count out. Never write "has won X titles" alone.
- An edition (kind "edition") is one tournament of a competition: "the 2016 edition of WePlay", "a tier B Dota 2 tournament" / "l'édition 2016 de WePlay", "un tournoi de Dota 2 de niveau B". Never "series" / "série". A prize pool is "a prize pool of" / "un cashprize de", never "cagnotte".
- Editions: use the status. "upcoming": it will take place; "running": it is under way; "past": it took place. Never name a winner: the facts never give one. Dates as written in each language ("December 3, 2026", "3 décembre 2026").
- A player with formerTeam and no team: "last played for X" / "a joué pour X en dernier", never that they play there now.
- French: natural French for a French gaming site, French typography (space before : ; ? !), the same facts as the English. No English "The" before a name in French ("Le China National Tournament" or just the name).`

export const DESC_TOOL = {
  name: 'write_description',
  description: 'The description in English and in French.',
  input_schema: {
    type: 'object',
    properties: {
      en: { type: 'string', description: 'The English description.' },
      fr: { type: 'string', description: 'The French description, same facts.' },
    },
    required: ['en', 'fr'],
  },
} as const

export const descPrompt = (f: Facts): string =>
  `Facts (JSON):\n${JSON.stringify(f, null, 2)}\n\nWrite the description.`

/** The answer, trimmed and checked: two non-empty texts of a sane length, no dashes. */
export function cleanDesc(answer: unknown): { en: string; fr: string } | null {
  if (!answer || typeof answer !== 'object') return null
  const a = answer as Record<string, unknown>
  const tidy = (v: unknown) =>
    typeof v === 'string'
      ? v
          .replace(/\s*—\s*/g, ', ')
          .replace(/\s+/g, ' ')
          .trim()
      : ''
  const en = tidy(a.en)
  const fr = tidy(a.fr)
  if (en.length < 20 || fr.length < 20 || en.length > 600 || fr.length > 700) return null
  return { en, fr }
}

// ─── The job ─────────────────────────────────────────────────────────────────

type Doc = Record<string, unknown> & { id: number | string }

const idOf = (v: unknown): number | null =>
  typeof v === 'number'
    ? v
    : v && typeof v === 'object' && typeof (v as Doc).id === 'number'
      ? ((v as Doc).id as number)
      : null

async function spentThisMonth(payload: Payload, now: Date): Promise<number> {
  const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString()
  const { docs } = await payload.find({
    collection: 'scout-usage',
    where: {
      and: [{ purpose: { equals: DESC_PURPOSE } }, { createdAt: { greater_than_equal: month } }],
    },
    pagination: false,
    limit: 0,
    depth: 0,
    select: { costUsd: true },
    overrideAccess: true,
  })
  return (docs as unknown as Array<{ costUsd?: number }>).reduce((s, d) => s + (d.costUsd ?? 0), 0)
}

/** The docs this run looks at: never looked at first, then the oldest past their re-check. */
async function pickWork(
  payload: Payload,
  now: Date,
  limit: number,
  only?: Partial<Record<DescKind, number[]>>,
): Promise<Array<{ kind: DescKind; doc: Doc }>> {
  const out: Array<{ kind: DescKind; doc: Doc }> = []
  for (const pass of ['new', 'recheck'] as const) {
    for (const kind of KINDS) {
      if (out.length >= limit) return out
      if (only && !only[kind]?.length) continue
      const when: Where =
        pass === 'new'
          ? // Never looked at, or facts changed. One written with an older
            // prompt is redone at its re-check (the version is in the key).
            // No query on the key: `not_like` matched every doc and a text
            // range depends on the database's collation (2026-12-02: the job
            // took the same 473 competitions every run from 13:22).
            { descriptionAt: { exists: false } }
          : {
              descriptionAt: {
                less_than: new Date(now.getTime() - RECHECK_MS[kind]).toISOString(),
              },
            }
      const { docs } = await payload.find({
        collection: DESC_COLLECTION[kind],
        where: only ? { and: [when, { id: { in: only[kind] } }] } : when,
        sort: pass === 'new' ? '-updatedAt' : 'descriptionAt',
        limit: limit - out.length,
        depth: 0,
        overrideAccess: true,
      })
      for (const doc of docs as unknown as Doc[]) out.push({ kind, doc })
    }
  }
  return out
}

/** Everything the facts need beyond the doc itself, read once for the batch. */
async function factsFor(
  payload: Payload,
  work: Array<{ kind: DescKind; doc: Doc }>,
  now: Date,
): Promise<Map<Doc, Facts | null>> {
  const ids = (kind: DescKind, pick: (d: Doc) => unknown[]) =>
    [...new Set(work.filter((w) => w.kind === kind).flatMap((w) => pick(w.doc).map(idOf)))].filter(
      (x): x is number => x !== null,
    )
  const byId = async (collection: CollectionSlug, list: number[], select: Record<string, true>) => {
    if (!list.length) return new Map<number, Doc>()
    const { docs } = await payload.find({
      collection,
      where: { id: { in: list } },
      limit: list.length,
      pagination: false,
      depth: 0,
      select,
      overrideAccess: true,
    })
    return new Map((docs as unknown as Doc[]).map((d) => [d.id as number, d]))
  }

  // Teams named by players and editions.
  const teams = await byId(
    'esport-teams',
    ids('player', (d) => [d.currentTeam, d.lastTeam]),
    {
      name: true,
      tier: true,
    },
  )
  const leagues = await byId(
    'esport-leagues',
    ids('series', (d) => [d.league]),
    { name: true },
  )

  // Titles of the teams, editions of the competitions.
  const teamDocs = ids('team', (d) => [d.id])
  const leagueDocs = ids('league', (d) => [d.id])
  const won = new Map<number, Title[]>()
  const editions = new Map<number, EditionRow[]>()
  if (teamDocs.length || leagueDocs.length) {
    const { docs } = await payload.find({
      collection: 'esport-series',
      where: {
        or: [
          ...(teamDocs.length ? [{ winner: { in: teamDocs } }] : []),
          ...(leagueDocs.length ? [{ league: { in: leagueDocs } }] : []),
        ],
      },
      sort: '-beginAt',
      limit: 5000,
      pagination: false,
      depth: 0,
      select: { name: true, year: true, beginAt: true, endAt: true, winner: true, league: true },
      overrideAccess: true,
    })
    const rows = docs as unknown as Doc[]
    const seriesLeagues = await byId(
      'esport-leagues',
      [...new Set(rows.map((r) => idOf(r.league)).filter((x): x is number => x !== null))],
      { name: true },
    )
    for (const r of rows) {
      const year = (typeof r.year === 'number' ? r.year : null) ?? yearOf(r.beginAt)
      const league = seriesLeagues.get(idOf(r.league) ?? -1)
      const full = [str(league?.name), str(r.name)].filter(Boolean).join(' ')
      const w = idOf(r.winner)
      const over = Date.parse(String(r.endAt ?? '')) < now.getTime() - SPOILER_MS
      if (w !== null && teamDocs.includes(w) && over) {
        won.set(w, [...(won.get(w) ?? []), { edition: full || String(r.name), year }])
      }
      const l = idOf(r.league)
      if (l !== null && leagueDocs.includes(l)) {
        editions.set(l, [...(editions.get(l) ?? []), { name: full || String(r.name), year }])
      }
    }
  }

  const ref = (v: unknown): TeamRef | null => {
    const t = teams.get(idOf(v) ?? -1)
    const name = str(t?.name)
    return name ? { name, tier: (t?.tier as string) ?? null } : null
  }
  const out = new Map<Doc, Facts | null>()
  for (const { kind, doc } of work) {
    out.set(
      doc,
      kind === 'player'
        ? playerFacts(doc, ref(doc.currentTeam), ref(doc.lastTeam))
        : kind === 'team'
          ? teamFacts(doc, won.get(doc.id as number) ?? [])
          : kind === 'league'
            ? leagueFacts(doc, editions.get(doc.id as number) ?? [])
            : seriesFacts(doc, str(leagues.get(idOf(doc.league) ?? -1)?.name), now),
    )
  }
  return out
}

/**
 * A failure worth trying again at the next run, not in a week: Claude busy or
 * rate-limited (429, 529, 5xx), a timeout, the network. `stop`: the API asks
 * to slow down, so the run ends there.
 */
export function transientFailure(message: string): { retry: boolean; stop: boolean } {
  const status = Number(message.match(/^Claude API (\d{3})/)?.[1] ?? 0)
  if (status === 429 || status === 529) return { retry: true, stop: true }
  if (status >= 500 || /timeout|timed out|aborted|fetch failed|ECONNRESET|socket/i.test(message)) {
    return { retry: true, stop: false }
  }
  return { retry: false, stop: false }
}

export interface DescRun {
  looked: number
  written: number
  unchanged: number
  noFacts: number
  failed: number
  costUsd: number
  skipped?: string
}

/** One run of the job. */
export async function runEsportDescriptions(
  payload: Payload,
  opts: {
    now?: Date
    fetchImpl?: FetchLike
    apiKey?: string
    limit?: number
    /** Tests: only these docs. */
    only?: Partial<Record<DescKind, number[]>>
  } = {},
): Promise<DescRun> {
  const now = opts.now ?? new Date()
  const run: DescRun = { looked: 0, written: 0, unchanged: 0, noFacts: 0, failed: 0, costUsd: 0 }
  if (process.env.ESPORT_DESCRIPTIONS === 'off') return { ...run, skipped: 'off' }
  const config = scoutConfig()
  const key = opts.apiKey ?? config.anthropicKey
  if (!key) return { ...run, skipped: 'no ANTHROPIC_API_KEY' }
  const budget = BUDGET_USD()
  let spent = await spentThisMonth(payload, now)
  if (spent >= budget) return { ...run, skipped: `monthly budget spent (${spent.toFixed(2)} $)` }

  const work = await pickWork(payload, now, opts.limit ?? DESC_PER_RUN, opts.only)
  const facts = await factsFor(payload, work, now)
  const save = (kind: DescKind, doc: Doc, data: Record<string, unknown>) =>
    payload.update({
      collection: DESC_COLLECTION[kind],
      id: doc.id,
      data: { ...data, descriptionAt: now.toISOString() },
      depth: 0,
      overrideAccess: true,
      // Not the site's cache (the page refreshes on its timer), nor the hook.
      context: { skipRevalidate: true, descriptionJob: true },
    })

  const queue = [...work]
  let stop = false
  const worker = async () => {
    for (let w = queue.shift(); w && !stop; w = queue.shift()) {
      const { kind, doc } = w
      run.looked++
      const f = facts.get(doc) ?? null
      const fp = factsKey(f)
      try {
        if (fp === doc.descriptionKey && (doc.description || !f)) {
          run.unchanged++
          await save(kind, doc, {})
          continue
        }
        if (!f) {
          run.noFacts++
          await save(kind, doc, { description: null, descriptionFr: null, descriptionKey: fp })
          continue
        }
        if (spent >= budget) return
        const result = await callTool<{ en?: string; fr?: string }>({
          apiKey: key,
          model: config.triageModel,
          system: DESC_SYSTEM,
          prompt: descPrompt(f),
          tool: DESC_TOOL as unknown as Parameters<typeof callTool>[0]['tool'],
          maxTokens: 600,
          timeoutMs: 60_000,
          // 500 a run: the instructions and the tool read from the cache.
          cache: '5m',
          fetchImpl: opts.fetchImpl,
        })
        const cost = costUsd(result.model, result.inputTokens, result.outputTokens, result.cache)
        spent += cost
        run.costUsd += cost
        await payload.create({
          collection: 'scout-usage',
          data: {
            kind: 'llm',
            purpose: DESC_PURPOSE,
            model: result.model,
            inputTokens: result.inputTokens,
            outputTokens: result.outputTokens,
            costUsd: cost,
          },
          overrideAccess: true,
        })
        const text = cleanDesc(result.input)
        if (!text) {
          run.failed++
          // Looked at: tried again at its next re-check, not every run.
          await save(kind, doc, {})
          continue
        }
        await save(kind, doc, { description: text.en, descriptionFr: text.fr, descriptionKey: fp })
        run.written++
      } catch (err) {
        run.failed++
        const message = err instanceof Error ? err.message : String(err)
        payload.logger.warn({ msg: '[esport-desc] failed', kind, id: doc.id, error: message })
        const t = transientFailure(message)
        if (t.stop) stop = true
        // Claude busy: tried again next run. Anything else: looked at anyway,
        // or the same doc would come back every run.
        if (!t.retry) await save(kind, doc, {}).catch(() => {})
      }
    }
  }
  await Promise.all(Array.from({ length: PARALLEL }, worker))
  if (run.looked)
    payload.logger.info({
      msg: '[esport-desc] run',
      ...run,
      costUsd: Number(run.costUsd.toFixed(4)),
    })
  return run
}
