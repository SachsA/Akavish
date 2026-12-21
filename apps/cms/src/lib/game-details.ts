// ─── Game pages: description, time to beat, achievements (2026-12-10) ────────
// Every game page gets a short description of its own (English and French),
// how long it takes to beat and its achievements, filled and kept up to date
// on their own (Alex: "past et futur proof", time to beat updated with time).
//
// Sources, all official and allowed (analysis of 2026-12-10, PROGRESS):
// - IGDB (Twitch's game database, the keys of the covers): the game's
//   summary and its time to beat (players' submissions: main story, main +
//   extras, 100 %, and how many players). HowLongToBeat is never read (no API,
//   its terms rule it out). IGDB asks for a visible credit: the page says it.
// - Steam: the store's short description, and the achievements (Steam Web
//   API, `STEAM_WEB_API_KEY`: names, descriptions in English and French,
//   icons, hidden ones; the share of players who unlocked each). PlayStation
//   and Xbox have no official API: never read. The site ranks the
//   achievements by rarity in Akavish's own look (bronze to diamond).
// - The description is Haiku's, from those texts: two or three sentences of
//   ours, no plot beyond the premise, never copied. An editor's text is kept
//   (`descriptionLocked`).
//
// The `gameDetails` task (payload.config.ts, every 10 minutes) looks at the
// games due (`detailsDue`): never looked at (new pages, the backfill), out
// since the last look (released: time to beat and achievements appear), then
// again every week the first year after release, every month after that, and
// every two weeks before release. A save that changes nothing shown only
// moves `detailsCheckedAt` (no site refresh).

import { createHash } from 'node:crypto'
import type { Payload } from 'payload'
import { callTool, type FetchLike } from '../scout/anthropic'
import { scoutConfig } from '../scout/config'
import { USER_AGENT } from '../scout/extract'
import { igdbAuth, igdbMatch, normTitle, steamMatch } from '../scout/game-images'
import { costUsd } from '../scout/pricing'
import { spentOnTexts, textBudgetUsd } from './translate'

const DAY = 86_400_000
/** Games looked at per run (IGDB allows 4 requests a second; a game takes ~3 s): ~3 minutes. */
export const DETAILS_PER_RUN = 60
/** Fewer players than this behind a time to beat: not shown (1 since 2026-12-21, was 3: the site's too). */
export const TTB_MIN_COUNT = 1
export const GAME_DESC_PURPOSE = 'game-desc'
/**
 * Changing it writes every description again at the next run (v2, 12-10:
 * games without a date in our library were called "upcoming", Portal 2
 * included; IGDB's first release date now says whether it's out).
 */
export const GAME_DESC_VERSION = 'v2'

// ─── When (pure, tested) ─────────────────────────────────────────────────────

export function detailsDue(
  g: { detailsCheckedAt?: string | null; releaseDate?: string | null },
  now: Date,
): boolean {
  if (!g.detailsCheckedAt) return true
  const checked = Date.parse(g.detailsCheckedAt)
  const t = now.getTime()
  const released = g.releaseDate ? Date.parse(g.releaseDate) : NaN
  // Out since the last look: its numbers start now.
  if (Number.isFinite(released) && released <= t && released > checked) return true
  const age = t - checked
  if (!Number.isFinite(released) || released > t) return age > 14 * DAY
  return age > (t - released < 365 * DAY ? 7 * DAY : 30 * DAY)
}

// ─── Shapes ──────────────────────────────────────────────────────────────────

export interface TimeToBeat {
  /** Hours, rounded to the half hour. */
  main: number | null
  extras: number | null
  complete: number | null
  /** Players behind it. */
  count: number
}

export interface Achievement {
  /** Steam's API name. */
  id: string
  name: string
  nameFr?: string
  description?: string
  descriptionFr?: string
  hidden: boolean
  icon?: string
  /** Share of Steam players who unlocked it, 0-100; null when Steam has none yet. */
  percent: number | null
}

/** Seconds → hours, to the half hour; null when missing. Pure, tested. */
export const hours = (s: unknown): number | null =>
  typeof s === 'number' && s > 0 ? Math.max(0.5, Math.round(s / 1800) / 2) : null

/** IGDB's time-to-beat row, whatever its field names. Pure, tested. */
export function toTimeToBeat(row: Record<string, unknown> | null | undefined): TimeToBeat | null {
  if (!row) return null
  const t: TimeToBeat = {
    main: hours(row.hastily),
    extras: hours(row.normally),
    complete: hours(row.completely),
    count: typeof row.count === 'number' ? row.count : 0,
  }
  return t.main || t.extras || t.complete ? t : null
}

/**
 * Whether IGDB's averages can be shown. They are players' submissions, and a
 * few absurd ones wreck them (12-10: Meccha Chameleon "34004.5 h", Fortnite,
 * League of Legends, Black Ops 6 in the thousands; Battlefield 6 3 h / 182 h /
 * 65 h). Shown only for a game with a single-player mode, with a main story
 * time, each under its cap (main 100 h, + extras 200 h, 100 % 400 h), in order
 * (5 % leeway) and in proportion (extras at most 5×, 100 % at most 10× the
 * main story). Anything off: nothing shown rather than a wrong number. Pure,
 * tested (the site checks the same: apps/web lib/payload.ts).
 */
export function plausibleTtb(t: TimeToBeat | null, singlePlayer = true): boolean {
  if (!t || !singlePlayer || !t.main) return false
  const { main, extras, complete } = t
  if (main > 100 || (extras ?? 0) > 200 || (complete ?? 0) > 400) return false
  if (extras && (extras < main * 0.95 || extras > main * 5)) return false
  if (complete && (complete < Math.max(main, extras ?? 0) * 0.95 || complete > main * 10))
    return false
  return true
}

/** Stored before the checks above: looked at again once (their times may go). */
export const TTB_RULES_FROM = '2026-12-10T16:30:00.000Z'

/** Steam's HTML description as one plain paragraph. Pure, tested. */
export function plainSteam(html: unknown): string {
  if (typeof html !== 'string') return ''
  return html
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Steam's schema and global percentages as our rows (French when Steam has it). Pure, tested. */
export function toAchievements(
  en: Array<Record<string, unknown>>,
  fr: Array<Record<string, unknown>>,
  percents: Array<{ name?: unknown; percent?: unknown }>,
): Achievement[] {
  const frBy = new Map(fr.map((a) => [String(a.name), a]))
  const pct = new Map(percents.map((p) => [String(p.name), Number(p.percent)]))
  const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined)
  return en
    .filter((a) => typeof a.name === 'string' && text(a.displayName))
    .map((a) => {
      const f = frBy.get(String(a.name))
      const p = pct.get(String(a.name))
      const nameFr = text(f?.displayName)
      const descriptionFr = text(f?.description)
      return {
        id: String(a.name),
        name: text(a.displayName)!,
        ...(nameFr && nameFr !== text(a.displayName) ? { nameFr } : {}),
        ...(text(a.description) ? { description: text(a.description) } : {}),
        ...(descriptionFr && descriptionFr !== text(a.description) ? { descriptionFr } : {}),
        hidden: a.hidden === 1 || a.hidden === true,
        ...(text(a.icon) ? { icon: text(a.icon) } : {}),
        percent: Number.isFinite(p) ? Math.round((p as number) * 10) / 10 : null,
      }
    })
}

/**
 * The release date from IGDB for a game out with no date in our library (old
 * games: "Date de sortie pas encore annoncée" on Portal 2, 12-10): its
 * undated rows get IGDB's first release day, or one row (no consoles) when it
 * has none. Null when we have a date already, or IGDB's isn't past. Pure, tested.
 */
export function releasesFromIgdb(
  rows: Array<Record<string, unknown>> | null | undefined,
  firstRelease: number | undefined,
  now: Date,
): Array<Record<string, unknown>> | null {
  if (!firstRelease || firstRelease * 1000 > now.getTime()) return null
  const list = rows ?? []
  if (list.some((r) => r.date && r.precision !== 'tba')) return null
  const date = new Date(firstRelease * 1000)
  date.setUTCHours(0, 0, 0, 0)
  const day = { precision: 'day', date: date.toISOString() }
  if (!list.length) return [{ platforms: [], ...day }]
  const id = (v: unknown) => (v && typeof v === 'object' ? (v as { id?: unknown }).id : v)
  return list.map((r) => ({
    ...(r.id ? { id: r.id } : {}),
    platforms: Array.isArray(r.platforms) ? r.platforms.map(id) : [],
    ...day,
  }))
}

/** Games looked at before this, without a date: looked at again once for IGDB's date. */
export const DATE_FILL_FROM = '2026-12-10T16:30:00.000Z'

// ─── The description (Haiku) ─────────────────────────────────────────────────

export interface DescFacts {
  name: string
  released: boolean
  genres: string[]
  developers: string[]
  publishers: string[]
  igdbSummary?: string
  steamDescription?: string
}

/** What the description is written from; null when there's too little. Pure, tested. */
export function descFacts(f: DescFacts): DescFacts | null {
  const clip = (s?: string) => (s && s.length > 1500 ? `${s.slice(0, 1500)}…` : s)
  if (!f.igdbSummary && !f.steamDescription) return null
  return { ...f, igdbSummary: clip(f.igdbSummary), steamDescription: clip(f.steamDescription) }
}

export const descKey = (f: DescFacts | null): string =>
  f
    ? `${GAME_DESC_VERSION}:${createHash('sha256')
        .update(JSON.stringify([GAME_DESC_VERSION, f]))
        .digest('hex')
        .slice(0, 24)}`
    : ''

/** A description written by an older prompt: looked at again now. Pure, tested. */
export const staleDescription = (g: {
  description?: string | null
  descriptionKey?: string | null
  descriptionLocked?: boolean | null
}) =>
  !!g.description &&
  !g.descriptionLocked &&
  !(g.descriptionKey ?? '').startsWith(`${GAME_DESC_VERSION}:`)

export const GAME_DESC_SYSTEM = `You write the short description at the top of a game's page on Akavish, a video game news site, in English and in French.

Rules:
- Use only the texts and facts given (the game's database summary and its store description). Never add what you know or think you know about the game. No review, no opinion, no score, no superlatives, no hype words, no emojis, no em dashes.
- Your own words: never copy a sentence from the texts. 2 or 3 sentences, 45 to 70 words in each language.
- What it is (genre, setting, what you do in it) and who makes it. The story only as a premise, never past its start: no twist, no ending, no late-game events or characters.
- An upcoming game ("released": false) is described in the future or as announced ("will let you", "is an upcoming").
- Names exactly as given. French: natural French for a French gaming site, French typography (space before : ; ? !), the same facts.`

export const GAME_DESC_TOOL = {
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

/** The answer, trimmed and checked. Pure, tested. */
export function cleanGameDesc(answer: unknown): { en: string; fr: string } | null {
  if (!answer || typeof answer !== 'object') return null
  const a = answer as Record<string, unknown>
  const tidy = (v: unknown) =>
    typeof v === 'string'
      ? v
          .replace(/\s*[—–]\s*/g, ', ')
          .replace(/\s+/g, ' ')
          .trim()
      : ''
  const en = tidy(a.en)
  const fr = tidy(a.fr)
  if (en.length < 60 || fr.length < 60 || en.length > 700 || fr.length > 800) return null
  return { en, fr }
}

// ─── Sources ─────────────────────────────────────────────────────────────────

type Deps = { fetch: FetchLike }

async function igdbQuery<T>(deps: Deps, endpoint: string, body: string): Promise<T[] | null> {
  const auth = await igdbAuth({ config: scoutConfig(), fetch: deps.fetch })
  if (!auth) return null
  const res = await deps.fetch(`https://api.igdb.com/v4/${endpoint}`, {
    method: 'POST',
    headers: {
      'client-id': auth.clientId,
      authorization: `Bearer ${auth.token}`,
      accept: 'application/json',
      'content-type': 'text/plain',
    },
    body,
    signal: AbortSignal.timeout(15_000),
  })
  if (!res.ok) throw new Error(`IGDB ${endpoint}: HTTP ${res.status}`)
  // IGDB allows 4 requests a second.
  await new Promise((r) => setTimeout(r, 260))
  return (await res.json()) as T[]
}

type IgdbRow = {
  id: number
  name: string
  first_release_date?: number
  /** IGDB game modes: 1 is single player. */
  game_modes?: number[]
  alternative_names?: Array<{ name?: string }>
  summary?: string
}

/** The game on IGDB: by its stored id, else by name (and year). */
export async function igdbGame(
  deps: Deps,
  name: string,
  year: number | null,
  id?: number | null,
): Promise<IgdbRow | null> {
  const fields = 'fields name,first_release_date,alternative_names.name,summary,game_modes;'
  if (id) {
    const rows = await igdbQuery<IgdbRow>(deps, 'games', `${fields} where id = ${id};`)
    return rows?.[0] ?? null
  }
  const rows = await igdbQuery<IgdbRow>(
    deps,
    'games',
    `search "${name.replace(/["\\]/g, ' ')}"; ${fields} limit 10;`,
  )
  return rows ? (igdbMatch(rows, name, year) as IgdbRow | null) : null
}

/** The game's time to beat on IGDB, null when none. */
export async function igdbTimeToBeat(deps: Deps, igdbId: number): Promise<TimeToBeat | null> {
  // The field is `game_id` in the docs; `game` in older clients: both tried.
  for (const field of ['game_id', 'game']) {
    try {
      const rows = await igdbQuery<Record<string, unknown>>(
        deps,
        'game_time_to_beats',
        `fields *; where ${field} = ${igdbId};`,
      )
      if (rows) return toTimeToBeat(rows[0])
    } catch (err) {
      if (field === 'game') throw err
    }
  }
  return null
}

async function steamJson(deps: Deps, url: string): Promise<unknown> {
  const res = await deps.fetch(url, {
    headers: { 'user-agent': USER_AGENT, accept: 'application/json' },
    signal: AbortSignal.timeout(15_000),
  })
  if (!res.ok) throw new Error(`Steam: HTTP ${res.status}`)
  return res.json()
}

/** The Steam app of exactly this game, else null. */
export async function steamAppFor(deps: Deps, name: string): Promise<number | null> {
  const j = (await steamJson(
    deps,
    `https://store.steampowered.com/api/storesearch/?${new URLSearchParams({ term: name, l: 'english', cc: 'US' }).toString()}`,
  )) as { items?: Array<{ id: number; name: string }> }
  return steamMatch(j.items ?? [], name)
}

/** The store's short description, plain text. */
export async function steamDescription(deps: Deps, appId: number): Promise<string> {
  const j = (await steamJson(
    deps,
    `https://store.steampowered.com/api/appdetails?appids=${appId}&l=english&cc=US&filters=basic`,
  )) as Record<string, { success?: boolean; data?: { short_description?: string } }>
  return plainSteam(j[String(appId)]?.data?.short_description)
}

/** The achievements on Steam (English and French, with the share of players). */
export async function steamAchievements(
  deps: Deps,
  appId: number,
  key: string,
): Promise<Achievement[]> {
  const schema = async (l: string) => {
    const j = (await steamJson(
      deps,
      `https://api.steampowered.com/ISteamUserStats/GetSchemaForGame/v2/?key=${encodeURIComponent(key)}&appid=${appId}&l=${l}`,
    )) as { game?: { availableGameStats?: { achievements?: Array<Record<string, unknown>> } } }
    return j.game?.availableGameStats?.achievements ?? []
  }
  const en = await schema('english')
  if (!en.length) return []
  const fr = await schema('french').catch(() => [])
  const pc = (await steamJson(
    deps,
    `https://api.steampowered.com/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/?gameid=${appId}`,
  ).catch(() => ({}))) as {
    achievementpercentages?: { achievements?: Array<{ name?: unknown; percent?: unknown }> }
  }
  return toAchievements(en, fr, pc.achievementpercentages?.achievements ?? [])
}

// ─── One game ────────────────────────────────────────────────────────────────

interface GameRow {
  id: number
  name: string
  releaseDate?: string | null
  genre?: string[] | null
  developers?: Array<{ name?: string } | number> | null
  publishers?: Array<{ name?: string } | number> | null
  igdbId?: number | null
  steamAppId?: number | null
  releases?: Array<Record<string, unknown>> | null
  description?: string | null
  descriptionFr?: string | null
  descriptionLocked?: boolean | null
  descriptionKey?: string | null
  timeToBeat?: Partial<TimeToBeat> | null
  detailsCheckedAt?: string | null
}

export interface DetailsResult {
  game: number
  igdb: number | null
  steam: number | null
  summary: boolean
  steamDescription: boolean
  timeToBeat: TimeToBeat | null
  achievements: number
  description: 'written' | 'kept' | 'locked' | 'none' | 'failed' | 'over-budget'
}

const names = (v: GameRow['developers']) =>
  (v ?? []).flatMap((c) => (typeof c === 'object' && c?.name ? [c.name] : []))

/**
 * Look at one game's sources and save what changed. `dryRun`: nothing saved
 * and no description written, just what was found (the coverage check).
 */
export async function refreshGameDetails(
  payload: Payload,
  gameId: number,
  opts: { fetch?: FetchLike; now?: Date; dryRun?: boolean; apiKey?: string } = {},
): Promise<DetailsResult> {
  const deps = { fetch: opts.fetch ?? fetch }
  const now = opts.now ?? new Date()
  const g = (await payload.findByID({
    collection: 'games',
    id: gameId,
    depth: 1,
    overrideAccess: true,
  })) as unknown as GameRow
  const year = g.releaseDate ? new Date(g.releaseDate).getUTCFullYear() : null
  const igdb = await igdbGame(deps, g.name, year, g.igdbId).catch(() => null)
  // Out: by our library's date, else IGDB's (many old games have none here).
  const released = g.releaseDate
    ? Date.parse(g.releaseDate) <= now.getTime()
    : !!igdb?.first_release_date && igdb.first_release_date * 1000 <= now.getTime()

  const steamId = g.steamAppId ?? (await steamAppFor(deps, g.name).catch(() => null))
  const [ttb, steamDesc, achievements] = await Promise.all([
    igdb && released ? igdbTimeToBeat(deps, igdb.id).catch(() => null) : null,
    steamId ? steamDescription(deps, steamId).catch(() => '') : '',
    steamId && process.env.STEAM_WEB_API_KEY
      ? steamAchievements(deps, steamId, process.env.STEAM_WEB_API_KEY).catch(() => null)
      : null,
  ])

  const result: DetailsResult = {
    game: g.id,
    igdb: igdb?.id ?? null,
    steam: steamId,
    summary: !!igdb?.summary,
    steamDescription: !!steamDesc,
    timeToBeat: ttb,
    achievements: achievements?.length ?? 0,
    description: 'none',
  }
  if (opts.dryRun) return result

  // The description: only when its sources changed, never over an editor's.
  const facts = descFacts({
    name: g.name,
    released,
    genres: g.genre ?? [],
    developers: names(g.developers),
    publishers: names(g.publishers),
    ...(igdb?.summary ? { igdbSummary: igdb.summary } : {}),
    ...(steamDesc ? { steamDescription: steamDesc } : {}),
  })
  const key = descKey(facts)
  const data: Record<string, unknown> = {}
  if (g.descriptionLocked) result.description = 'locked'
  else if (!facts) result.description = 'none'
  else if (key === g.descriptionKey && g.description) result.description = 'kept'
  else {
    const written = await writeGameDescription(payload, facts, deps.fetch, opts.apiKey)
    result.description = written === 'over-budget' ? 'over-budget' : written ? 'written' : 'failed'
    if (written && written !== 'over-budget') {
      data.description = written.en
      data.descriptionFr = written.fr
      data.descriptionKey = key
    }
  }
  if (igdb && igdb.id !== g.igdbId) data.igdbId = igdb.id
  // No date here: IGDB's first release, when it's past.
  const dated = g.releaseDate ? null : releasesFromIgdb(g.releases, igdb?.first_release_date, now)
  if (dated) data.releases = dated
  if (steamId && steamId !== g.steamAppId) data.steamAppId = steamId
  // Time to beat: kept when IGDB has none now (a hiccup), replaced when it
  // has one that holds up, taken away when it doesn't (plausibleTtb).
  const before = g.timeToBeat ?? {}
  const singlePlayer = !igdb?.game_modes?.length || igdb.game_modes.includes(1)
  if (ttb && plausibleTtb(ttb, singlePlayer)) {
    if (
      before.main !== ttb.main ||
      before.extras !== ttb.extras ||
      before.complete !== ttb.complete ||
      before.count !== ttb.count
    )
      data.timeToBeat = ttb
  } else if (ttb && (before.main || before.extras || before.complete)) {
    data.timeToBeat = { main: null, extras: null, complete: null, count: 0 }
  }
  const shown = Object.keys(data).some((k) =>
    ['description', 'descriptionFr', 'timeToBeat', 'releases'].includes(k),
  )
  await payload.update({
    collection: 'games',
    id: g.id,
    data: { ...data, detailsCheckedAt: now.toISOString() } as never,
    overrideAccess: true,
    // Only the date of the look (or ids): no refresh of the site for that.
    ...(shown ? {} : { context: { skipRevalidate: true } }),
  })
  if (achievements) await saveAchievements(payload, g.id, steamId!, achievements, now)
  return result
}

async function writeGameDescription(
  payload: Payload,
  facts: DescFacts,
  fetchImpl: FetchLike,
  apiKey?: string,
): Promise<{ en: string; fr: string } | null | 'over-budget'> {
  const config = scoutConfig()
  const key = apiKey ?? config.anthropicKey
  if (!key) return null
  if ((await spentOnTexts(payload)) >= textBudgetUsd()) return 'over-budget'
  const result = await callTool<{ en?: string; fr?: string }>({
    apiKey: key,
    model: config.triageModel,
    system: GAME_DESC_SYSTEM,
    prompt: `Facts (JSON):\n${JSON.stringify(facts, null, 2)}\n\nWrite the description.`,
    tool: GAME_DESC_TOOL as unknown as Parameters<typeof callTool>[0]['tool'],
    maxTokens: 800,
    cache: '5m',
    fetchImpl,
  })
  await payload.create({
    collection: 'scout-usage',
    data: {
      kind: 'llm',
      purpose: GAME_DESC_PURPOSE,
      model: result.model,
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
      costUsd: costUsd(result.model, result.inputTokens, result.outputTokens, result.cache),
    },
    overrideAccess: true,
  })
  return cleanGameDesc(result.input)
}

/** The game's achievements row (one per game), written only when they changed. */
async function saveAchievements(
  payload: Payload,
  gameId: number,
  appId: number,
  items: Achievement[],
  now: Date,
) {
  const { docs } = await payload.find({
    collection: 'game-achievements' as never,
    where: { game: { equals: gameId } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const row = docs[0] as unknown as { id: number; items?: unknown } | undefined
  const data = { game: gameId, appId, count: items.length, items, checkedAt: now.toISOString() }
  if (!row) {
    if (!items.length) return
    await payload.create({
      collection: 'game-achievements' as never,
      data: data as never,
      overrideAccess: true,
    })
  } else if (JSON.stringify(row.items) !== JSON.stringify(items)) {
    await payload.update({
      collection: 'game-achievements' as never,
      id: row.id,
      data: data as never,
      overrideAccess: true,
    })
  }
}

// ─── The task ────────────────────────────────────────────────────────────────

/** The games due, never looked at first, then the longest unseen. Up to DETAILS_PER_RUN. */
export async function runGameDetails(
  payload: Payload,
  opts: { now?: Date; fetch?: FetchLike; limit?: number } = {},
): Promise<{ looked: number; written: number; failed: number }> {
  const now = opts.now ?? new Date()
  if (process.env.GAME_DETAILS === 'off') return { looked: 0, written: 0, failed: 0 }
  const { docs } = await payload.find({
    collection: 'games',
    pagination: false,
    limit: 0,
    depth: 0,
    select: {
      detailsCheckedAt: true,
      releaseDate: true,
      description: true,
      descriptionKey: true,
      descriptionLocked: true,
      timeToBeat: true,
    },
    overrideAccess: true,
  } as never)
  const due = (
    docs as unknown as Array<{
      id: number
      detailsCheckedAt?: string | null
      releaseDate?: string | null
      description?: string | null
      descriptionKey?: string | null
      descriptionLocked?: boolean | null
      timeToBeat?: { count?: number | null } | null
    }>
  )
    .filter(
      (g) =>
        detailsDue(g, now) ||
        staleDescription(g) ||
        (!g.releaseDate && !!g.detailsCheckedAt && g.detailsCheckedAt < DATE_FILL_FROM) ||
        (!!g.timeToBeat?.count && !!g.detailsCheckedAt && g.detailsCheckedAt < TTB_RULES_FROM),
    )
    .sort((a, b) => (a.detailsCheckedAt ?? '').localeCompare(b.detailsCheckedAt ?? ''))
    .slice(0, opts.limit ?? DETAILS_PER_RUN)
  let written = 0
  let failed = 0
  for (const g of due) {
    try {
      const r = await refreshGameDetails(payload, g.id, { now, fetch: opts.fetch })
      if (r.description === 'written') written++
    } catch (err) {
      failed++
      payload.logger.warn({ msg: '[game-details] failed', game: g.id, error: String(err) })
      // Looked at anyway: a game that keeps failing doesn't hold up the others.
      await payload
        .update({
          collection: 'games',
          id: g.id,
          data: { detailsCheckedAt: now.toISOString() } as never,
          overrideAccess: true,
          context: { skipRevalidate: true },
        })
        .catch(() => undefined)
    }
  }
  return { looked: due.length, written, failed }
}

// ─── POST /api/game-details/check (editors) ─────────────────────────────────

/**
 * The coverage check, nothing saved: for `limit` games from `offset` (released
 * ones first), what IGDB and Steam have. Returns the rows and the totals.
 */
export const gameDetailsCheckHandler: import('payload').PayloadHandler = async (req) => {
  const { isEditorUser } = await import('../access/roles')
  if (!isEditorUser(req.user)) return Response.json({ error: 'editors only' }, { status: 403 })
  const body = ((await req.json?.().catch(() => ({}))) ?? {}) as { limit?: number; offset?: number }
  const limit = Math.min(Math.max(Number(body.limit) || 20, 1), 40)
  const offset = Math.max(Number(body.offset) || 0, 0)
  const { docs, totalDocs } = await req.payload.find({
    collection: 'games',
    sort: '-releaseDate',
    where: { releaseDate: { less_than_equal: new Date().toISOString() } },
    limit,
    page: Math.floor(offset / limit) + 1,
    depth: 0,
    select: { name: true },
    overrideAccess: true,
  } as never)
  const rows: Array<DetailsResult & { name: string }> = []
  for (const d of docs as unknown as Array<{ id: number; name: string }>) {
    const r = await refreshGameDetails(req.payload, d.id, { dryRun: true }).catch(() => null)
    if (r) rows.push({ ...r, name: d.name })
  }
  return Response.json({ released: totalDocs, offset, rows })
}
