// ─── Official trailers from YouTube (2026-12-07) ─────────────────────────────
// A showcase recap or a live page links each game's trailer. Alex, after the
// PC Gaming Show recap of 2026-12-04 came out with only the full show in
// "Watch": "faut pas qu'il cherche QUE sur cette chaîne, faut aussi qu'il
// cherche sur les chaînes concernées" (PlayStation, Xbox, Ubisoft, Naughty
// Dog, Team17…).
//
// For each game, the channels looked at are: the show's (an Events entry's
// `youtubeChannelId`), the platform holders' (PLATFORM_CHANNELS), and its
// studios' and publishers' (a Company's `youtubeChannelId`, found once by a
// channel search on its name and kept). Their uploads since the show began are
// read (playlistItems: 1 quota unit for 50 videos) and the game's video picked
// by title (`pickTrailer`, a trailer first). Nothing found there: one video
// search on the game's name, kept only when it comes from one of those
// channels or a channel named after one of its companies. Never a reupload,
// a reaction or a news channel.
//
// YouTube Data API v3, YOUTUBE_API_KEY on Railway (free: 10,000 units a day;
// a search costs 100). Without the key, nothing changes.

import type { Payload } from 'payload'
import type { FetchLike } from './anthropic'
import { USER_AGENT } from './extract'

const API = 'https://www.googleapis.com/youtube/v3'

/** The platform holders' main channels: their trailers of games they publish or show. */
export const PLATFORM_CHANNELS: Record<string, string> = {
  PlayStation: 'UC-2Y8dQb0S6DtpxNgAKoJKA',
  Xbox: 'UCjBp_7RuDBUYbd1LegWEJ8g',
  'Nintendo of America': 'UCGIY_O-8vW4rfX98KlMkvRg',
}

export interface YtVideo {
  id: string
  title: string
  channelId: string
  channelTitle: string
  publishedAt: string
  url: string
}

/** Quota spent by this process today, to stay under the free 10,000 a day. */
const quota = { day: '', used: 0 }
const DAILY_CAP = 8_000

// YouTube's day: the quota resets at midnight Pacific time (not UTC: The
// Game Awards air across UTC midnight, 12-10).
const pacificDay = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' })

function spend(units: number): boolean {
  const day = pacificDay()
  if (quota.day !== day) Object.assign(quota, { day, used: 0 })
  if (quota.used + units > DAILY_CAP) return false
  quota.used += units
  return true
}

/** For tests. */
export function resetYoutubeQuota() {
  Object.assign(quota, { day: '', used: 0 })
}

async function get(
  fetchImpl: FetchLike,
  key: string,
  path: string,
  params: Record<string, string>,
  units: number,
): Promise<Record<string, unknown> | null> {
  if (!spend(units)) return null
  const qs = new URLSearchParams({ ...params, key })
  try {
    const res = await fetchImpl(`${API}/${path}?${qs.toString()}`, {
      headers: { 'user-agent': USER_AGENT },
      signal: AbortSignal.timeout(10_000),
    })
    if (!res.ok) return null
    return (await res.json()) as Record<string, unknown>
  } catch {
    return null
  }
}

type Snippet = {
  title?: string
  channelId?: string
  channelTitle?: string
  publishedAt?: string
  resourceId?: { videoId?: string }
  videoOwnerChannelId?: string
}

const videoOf = (id: string | undefined, s: Snippet | undefined): YtVideo | null =>
  id && s?.title
    ? {
        id,
        title: s.title,
        channelId: s.videoOwnerChannelId ?? s.channelId ?? '',
        channelTitle: s.channelTitle ?? '',
        publishedAt: s.publishedAt ?? '',
        url: `https://www.youtube.com/watch?v=${id}`,
      }
    : null

/** A channel's uploads published since `since`, newest first (at most 200). */
export async function channelUploads(
  fetchImpl: FetchLike,
  key: string,
  channelId: string,
  since: Date,
): Promise<YtVideo[]> {
  if (!/^UC[\w-]{22}$/.test(channelId)) return []
  const playlistId = `UU${channelId.slice(2)}`
  const out: YtVideo[] = []
  let pageToken = ''
  for (let page = 0; page < 4; page++) {
    const data = await get(
      fetchImpl,
      key,
      'playlistItems',
      { part: 'snippet', playlistId, maxResults: '50', ...(pageToken ? { pageToken } : {}) },
      1,
    )
    const items = (data?.items ?? []) as Array<{ snippet?: Snippet }>
    let older = false
    for (const it of items) {
      const v = videoOf(it.snippet?.resourceId?.videoId, it.snippet)
      if (!v) continue
      if (Date.parse(v.publishedAt) < since.getTime()) older = true
      else out.push(v)
    }
    pageToken = String(data?.nextPageToken ?? '')
    if (older || !pageToken) break
  }
  return out
}

/** Letters and digits only, lower case, accents dropped: for comparing names. */
export const flat = (s: string): string =>
  s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')

/**
 * Whether a channel is a company's own, by its title: the same name, or the
 * name plus a plain suffix ("Ubisoft North America", "Team17 Games",
 * "Bandai Namco Entertainment America"). Pure.
 */
export function channelMatches(channelTitle: string, company: string): boolean {
  const c = flat(channelTitle)
  const n = flat(company)
  if (!n || n.length < 3) return false
  if (c === n) return true
  const rest = c.startsWith(n) ? c.slice(n.length) : n.startsWith(c) && c.length >= 4 ? '' : null
  if (rest === null) return false
  return /^(games?|studios?|entertainment|interactive|official|publishing|northamerica|america|europe|us|uk|na|eu|tv|channel)*$/.test(
    rest,
  )
}

/** The company's official channel, by a channel search on its name (100 units), or null. */
export async function findChannel(
  fetchImpl: FetchLike,
  key: string,
  name: string,
): Promise<{ id: string; title: string } | null> {
  const data = await get(
    fetchImpl,
    key,
    'search',
    { part: 'snippet', type: 'channel', q: name, maxResults: '5' },
    100,
  )
  for (const it of (data?.items ?? []) as Array<{
    id?: { channelId?: string }
    snippet?: Snippet
  }>) {
    const id = it.id?.channelId
    const title = it.snippet?.title ?? it.snippet?.channelTitle ?? ''
    if (id && channelMatches(title, name)) return { id, title }
  }
  return null
}

/** Videos matching a query, published since `since` (100 units). */
export async function searchVideos(
  fetchImpl: FetchLike,
  key: string,
  q: string,
  since: Date,
): Promise<YtVideo[]> {
  const data = await get(
    fetchImpl,
    key,
    'search',
    {
      part: 'snippet',
      type: 'video',
      q,
      maxResults: '10',
      order: 'relevance',
      publishedAfter: since.toISOString(),
    },
    100,
  )
  return ((data?.items ?? []) as Array<{ id?: { videoId?: string }; snippet?: Snippet }>)
    .map((it) => videoOf(it.id?.videoId, it.snippet))
    .filter((v): v is YtVideo => v !== null)
}

/**
 * The game's video among these: its name in the title (as a whole, accents
 * and punctuation aside; a subtitle may be left out: "Metro 2039" matches
 * "Metro 2039: Official Reveal Trailer"), a trailer first, then a reveal or
 * gameplay video, never a stream, a whole show or a reaction. Pure.
 */
export function pickTrailer(game: string, videos: YtVideo[]): YtVideo | null {
  const full = flat(game)
  const short = flat(game.split(/\s[:–—-]\s|:\s/)[0])
  if (short.length < 3) return null
  let best: { v: YtVideo; score: number } | null = null
  for (const v of videos) {
    const t = flat(v.title)
    if (!t.includes(full) && !t.includes(short)) continue
    const lower = v.title.toLowerCase()
    if (/\b(live ?stream|full show|full stream|reaction|reacts?|podcast|recap)\b/.test(lower))
      continue
    let score = t.includes(full) ? 2 : 1
    if (/\btrailer\b/.test(lower)) score += 4
    else if (/\b(reveal|announce(ment)?|teaser|gameplay|first look|launch)\b/.test(lower))
      score += 2
    if (!best || score > best.score) best = { v, score }
  }
  return best?.v ?? null
}

/** What the lookup needs to know about a game: its name and its companies' names. */
export interface TrailerQuery {
  game: string
  companies: string[]
}

/**
 * The official trailer of each game, published since `since`: from the show's
 * channels, the platform holders' and each game's companies' (found once and
 * kept on the Company), else a search kept only from those. `Map<game, video>`.
 */
export async function findTrailers(
  payload: Payload,
  opts: {
    key?: string
    fetchImpl: FetchLike
    games: TrailerQuery[]
    since: Date
    /** The show's own channels (an Events entry's). */
    showChannels?: string[]
    /** At most this many searches (100 units each) when the channels had nothing. */
    maxSearches?: number
    /** Games already searched (the live mode, every 5 min): not again; the searched ones are added. */
    searched?: Set<string>
  },
): Promise<Map<string, YtVideo>> {
  const found = new Map<string, YtVideo>()
  const key = opts.key
  if (!key || !opts.games.length) return found
  const companyChannels = new Map<string, string | null>()
  for (const name of [...new Set(opts.games.flatMap((g) => g.companies))])
    companyChannels.set(flat(name), await companyChannel(payload, opts.fetchImpl, key, name))
  const official = new Set<string>([
    ...(opts.showChannels ?? []),
    ...Object.values(PLATFORM_CHANNELS),
  ])
  for (const id of companyChannels.values()) if (id) official.add(id)

  // Every official channel's uploads since the show began, read once.
  const uploads: YtVideo[] = []
  for (const id of official)
    uploads.push(...(await channelUploads(opts.fetchImpl, key, id, opts.since)))

  let searches = opts.maxSearches ?? 15
  for (const g of opts.games) {
    const mine = g.companies
      .map((c) => companyChannels.get(flat(c)))
      .filter((x): x is string => !!x)
    // Its own companies' uploads first, then the show's and the platforms'.
    const pool = [
      ...uploads.filter((v) => mine.includes(v.channelId)),
      ...uploads.filter((v) => !mine.includes(v.channelId)),
    ]
    let hit = pickTrailer(g.game, pool)
    if (!hit && searches > 0 && !opts.searched?.has(g.game)) {
      searches--
      opts.searched?.add(g.game)
      const results = await searchVideos(opts.fetchImpl, key, `${g.game} trailer`, opts.since)
      hit = pickTrailer(
        g.game,
        results.filter(
          (v) =>
            official.has(v.channelId) || g.companies.some((c) => channelMatches(v.channelTitle, c)),
        ),
      )
    }
    if (hit) found.set(g.game, hit)
  }
  return found
}

/** A company's channel: kept on its Company once found (or looked for), else searched now. */
async function companyChannel(
  payload: Payload,
  fetchImpl: FetchLike,
  key: string,
  name: string,
): Promise<string | null> {
  const { docs } = await payload.find({
    collection: 'companies',
    where: { or: [{ name: { equals: name } }, { aliases: { equals: name } }] },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const company = docs[0] as unknown as
    { id: number; youtubeChannelId?: string | null; youtubeCheckedAt?: string | null } | undefined
  if (company?.youtubeChannelId) return company.youtubeChannelId
  // Looked for in the last 30 days and not found: not again yet.
  if (
    company?.youtubeCheckedAt &&
    Date.now() - Date.parse(company.youtubeCheckedAt) < 30 * 86_400_000
  )
    return null
  const channel = await findChannel(fetchImpl, key, name)
  if (company)
    await payload.update({
      collection: 'companies',
      id: company.id,
      data: {
        youtubeChannelId: channel?.id ?? null,
        youtubeCheckedAt: new Date().toISOString(),
      } as never,
      overrideAccess: true,
      // Not shown on its page: nothing to refresh on the site.
      context: { skipRevalidate: true },
    })
  return channel?.id ?? null
}

/**
 * The channels of the shows (Events) held around these dates. A show without
 * one gets it found by a channel search on its name, without the year or a
 * subtitle ("The Game Awards 2026" → "The Game Awards"), kept on the Event.
 */
export async function showChannels(
  payload: Payload,
  from: Date,
  to: Date,
  find?: { key: string; fetchImpl: FetchLike },
): Promise<string[]> {
  const { docs } = await payload.find({
    collection: 'events',
    where: {
      and: [
        { startAt: { greater_than_equal: new Date(from.getTime() - 86_400_000).toISOString() } },
        { startAt: { less_than_equal: new Date(to.getTime() + 86_400_000).toISOString() } },
      ],
    },
    limit: 20,
    depth: 0,
    overrideAccess: true,
  })
  const out: string[] = []
  for (const e of docs as unknown as Array<{
    id: number
    name?: string
    youtubeChannelId?: string | null
  }>) {
    let id = e.youtubeChannelId ?? ''
    if (!id && find && e.name) {
      const name = showName(e.name)
      const channel = name ? await findChannel(find.fetchImpl, find.key, name) : null
      if (channel) {
        id = channel.id
        await payload.update({
          collection: 'events',
          id: e.id,
          data: { youtubeChannelId: id } as never,
          overrideAccess: true,
        })
      }
    }
    if (/^UC[\w-]{22}$/.test(id)) out.push(id)
  }
  return out
}

/**
 * The show a recap's headline names ("Day of the Devs TGA edition: Salt and
 * Sacrilege announced…"): its name, then shorter, a word at a time (at most 4
 * tries), until a channel by that name turns up ("Day of the Devs"). A recap
 * whose show isn't in Events had no show channel, so no trailer (12-10, Alex:
 * the Day of the Devs recap had none).
 */
export async function channelFromHeadline(
  fetchImpl: FetchLike,
  key: string,
  headline: string,
): Promise<string | null> {
  const words = showName(headline).split(' ').filter(Boolean)
  for (let n = words.length; n >= Math.max(2, words.length - 3); n--) {
    const channel = await findChannel(fetchImpl, key, words.slice(0, n).join(' '))
    if (channel) return channel.id
  }
  return null
}

/** A show's name without its year or subtitle ("PC Gaming Show: Most Wanted 2026" → "PC Gaming Show"). Pure. */
export const showName = (name: string): string =>
  name
    .split(/:\s| [–—-] /)[0]
    .replace(/\b(19|20)\d\d\b/g, '')
    .replace(/\s+/g, ' ')
    .trim()
