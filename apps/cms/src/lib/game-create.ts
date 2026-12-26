// ─── Any game, for a reader's own list (2026-12-15, game lists V1) ─────────────
// The library has a few hundred games; a reader's backlog has hundreds of
// their own (Days Gone, Sifu, Gravity Rush…). Searching on the site looks in
// the library first, then in IGDB: a game we don't have yet shows as "not on
// Akavish yet", and picking it makes its page on the spot ("creating the
// page…"), from IGDB only: name, first release date and consoles, an
// official image. Its description, time to beat and achievements follow at
// once in the background (lib/game-details.ts), as for every game.
// Guards: only an IGDB game (never a typed name), one page per IGDB game, at
// most MAX_CREATED_PER_DAY a reader, and the page stays out of search engines
// until it has a description (the website's game page).

import type { Payload } from 'payload'
import type { FetchLike } from '../scout/anthropic'
import { igdbAuth } from '../scout/game-images'
import { scoutConfig } from '../scout/config'
import { makeContext } from '../scout/run'
import { uploadImage } from '../scout/images'
import { refreshGameDetails } from './game-details'
import { isOut } from './game-list'
import { slugify } from '../fields/slug'

export const MAX_CREATED_PER_DAY = 20

/** `background: false` (tests): no image upload nor details after creating a page. */
type Deps = { fetch?: FetchLike; now?: Date; background?: boolean; level?: number }

interface IgdbHit {
  id: number
  name: string
  first_release_date?: number
  cover?: { image_id?: string }
  artworks?: Array<{ image_id?: string }>
  screenshots?: Array<{ image_id?: string }>
  platforms?: Array<{ name?: string; abbreviation?: string }>
  /** IGDB theme ids (not expanded). */
  themes?: number[]
  /** A DLC, an expansion: the game it belongs to. */
  parent_game?: { id: number; name?: string } | null
}

const FIELDS =
  'fields name,first_release_date,cover.image_id,artworks.image_id,screenshots.image_id,platforms.name,platforms.abbreviation,themes,parent_game.name;'

/** IGDB's "Erotic" theme: never offered, never made into a page (2026-12-16, seen on a search for "cyberpunk"). */
export const ADULT_THEME = 42
export const isAdult = (r: { themes?: number[] | null }) => (r.themes ?? []).includes(ADULT_THEME)

async function igdb<T>(body: string, deps: Deps): Promise<T[] | null> {
  const fetchImpl = deps.fetch ?? fetch
  const auth = await igdbAuth({ config: scoutConfig(), fetch: fetchImpl })
  if (!auth) return null
  const res = await fetchImpl('https://api.igdb.com/v4/games', {
    method: 'POST',
    headers: {
      'client-id': auth.clientId,
      authorization: `Bearer ${auth.token}`,
      accept: 'application/json',
      'content-type': 'text/plain',
    },
    body,
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) throw new Error(`IGDB games: HTTP ${res.status}`)
  return (await res.json()) as T[]
}

/** What a reader typed, made safe for IGDB's search: letters, digits, spaces and a little punctuation. Pure. */
export function searchText(q: unknown): string | null {
  if (typeof q !== 'string') return null
  const s = q
    .replace(/["\\;]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
  return s.length >= 2 ? s : null
}

export interface SearchHit {
  /** On Akavish already: its id and page. */
  gameId?: number
  slug?: string
  /** On IGDB only: picking it makes its page. */
  igdbId?: number
  name: string
  year: number | null
  image: string | null
  platforms: string[]
  /** A DLC or expansion: the game it belongs to. */
  parentName?: string | null
  /** Out already (a playthrough can be logged). */
  released: boolean
}

const igdbImage = (id: string | undefined, size: string) =>
  id ? `https://images.igdb.com/igdb/image/upload/${size}/${id}.jpg` : null

/** The library's games by name, then IGDB's that the library doesn't have. */
export async function searchGames(
  payload: Payload,
  raw: unknown,
  deps: Deps = {},
): Promise<{ ours: SearchHit[]; igdb: SearchHit[] }> {
  const q = searchText(raw)
  if (!q) return { ours: [], igdb: [] }
  const now = deps.now ?? new Date()
  const { docs } = await payload.find({
    collection: 'games',
    where: { name: { like: q } },
    limit: 8,
    depth: 1,
    overrideAccess: true,
    select: {
      name: true,
      slug: true,
      cover: true,
      releaseDate: true,
      releaseDatePrecision: true,
      igdbId: true,
      parentGame: true,
    } as never,
  })
  const games = docs as unknown as Array<{
    id: number
    name: string
    slug: string
    cover?: { sizes?: Record<string, { url?: string }>; url?: string } | null
    releaseDate?: string | null
    releaseDatePrecision?: string | null
    igdbId?: number | null
    parentGame?: { name?: string } | null
  }>
  const ours: SearchHit[] = games.map((g) => ({
    gameId: Number(g.id),
    slug: g.slug,
    name: g.name,
    year: g.releaseDate ? new Date(g.releaseDate).getUTCFullYear() : null,
    image: g.cover?.sizes?.thumbnail?.url ?? g.cover?.url ?? null,
    platforms: [],
    parentName: g.parentGame?.name ?? null,
    released: isOut(g, now),
  }))
  let rows: IgdbHit[] = []
  try {
    // The game itself, not its editions (a GOTY, a Deluxe: `version_parent`).
    rows = (
      (await igdb<IgdbHit>(
        `search "${q}"; ${FIELDS} where version_parent = null; limit 20;`,
        deps,
      )) ?? []
    )
      .filter((r) => !isAdult(r))
      .slice(0, 12)
  } catch (err) {
    payload.logger.warn({ msg: '[games] IGDB search failed', error: String(err) })
  }
  // Already in the library (by IGDB id): shown once, as ours.
  const known = new Set<number>()
  if (rows.length) {
    const { docs: have } = await payload.find({
      collection: 'games',
      where: { igdbId: { in: rows.map((r) => r.id) } },
      limit: rows.length,
      depth: 1,
      overrideAccess: true,
      select: {
        name: true,
        slug: true,
        cover: true,
        releaseDate: true,
        releaseDatePrecision: true,
        igdbId: true,
        parentGame: true,
      } as never,
    })
    for (const g of have as unknown as typeof games) {
      known.add(Number(g.igdbId))
      if (!ours.some((o) => o.gameId === Number(g.id)))
        ours.push({
          gameId: Number(g.id),
          slug: g.slug,
          name: g.name,
          year: g.releaseDate ? new Date(g.releaseDate).getUTCFullYear() : null,
          image: g.cover?.sizes?.thumbnail?.url ?? g.cover?.url ?? null,
          platforms: [],
          parentName: g.parentGame?.name ?? null,
          released: isOut(g, now),
        })
    }
  }
  const igdbHits: SearchHit[] = rows
    .filter((r) => !known.has(r.id))
    .map((r) => ({
      igdbId: r.id,
      name: r.name,
      year: r.first_release_date ? new Date(r.first_release_date * 1000).getUTCFullYear() : null,
      image: igdbImage(r.cover?.image_id, 't_cover_small'),
      platforms: (r.platforms ?? []).map((p) => p.abbreviation || p.name || '').filter(Boolean),
      parentName: r.parent_game?.name ?? null,
      released: !!r.first_release_date && r.first_release_date * 1000 <= now.getTime(),
    }))
  return { ours: ours.slice(0, 10), igdb: igdbHits }
}

/** Letters and digits only, lower case: matching IGDB's console names to ours. Pure. */
const norm = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')

/** IGDB's consoles that the site knows (by name, short name, slug or alias), as platform ids. Pure. */
export function matchPlatforms(
  igdbPlatforms: Array<{ name?: string; abbreviation?: string }>,
  ours: Array<{
    id: number
    name: string
    short?: string | null
    slug?: string | null
    aliases?: string[] | null
  }>,
): number[] {
  const byKey = new Map<string, number>()
  for (const p of ours)
    for (const k of [p.name, p.short, p.slug, ...(p.aliases ?? [])])
      if (k) byKey.set(norm(k), Number(p.id))
  // IGDB's own names for the ones that differ (the values are our slugs).
  const igdbAlias: Record<string, string> = {
    pcmicrosoftwindows: 'pc',
    win: 'pc',
    seriesxs: 'xboxseries',
    xboxseriesxs: 'xboxseries',
    xone: 'xboxone',
    nintendogamecube: 'gamecube',
    ngc: 'gamecube',
    nintendo64: 'n64',
    nintendods: 'ds',
    nds: 'ds',
    nintendo3ds: '3ds',
    playstationportable: 'psp',
    playstationvita: 'vita',
    metaquest2: 'quest',
    metaquest3: 'quest',
    oculusquest: 'quest',
    macintosh: 'mac',
  }
  const out = new Set<number>()
  for (const p of igdbPlatforms) {
    for (const raw of [p.name, p.abbreviation]) {
      if (!raw) continue
      const k = norm(raw)
      const id = byKey.get(k) ?? byKey.get(igdbAlias[k] ?? '')
      if (id !== undefined) {
        out.add(id)
        break
      }
    }
  }
  return [...out]
}

export type CreateResult =
  | { ok: true; gameId: number; slug: string; created: boolean }
  | { ok: false; error: 'not-found' | 'too-many-created' | 'unavailable' }

/**
 * The library's page for this IGDB game: the existing one, else a new one
 * made now (name, first release and consoles, an official image), its
 * details fetched in the background.
 */
export async function createFromIgdb(
  payload: Payload,
  readerId: number | string,
  igdbIdRaw: unknown,
  deps: Deps = {},
): Promise<CreateResult> {
  const igdbId = Number(igdbIdRaw)
  if (!Number.isInteger(igdbId) || igdbId <= 0) return { ok: false, error: 'not-found' }
  const existing = await payload.find({
    collection: 'games',
    where: { igdbId: { equals: igdbId } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const have = existing.docs[0] as unknown as { id: number; slug: string } | undefined
  if (have) return { ok: true, gameId: Number(have.id), slug: have.slug, created: false }

  const now = deps.now ?? new Date()
  const { totalDocs } = await payload.count({
    collection: 'games',
    where: {
      and: [
        { addedBy: { equals: readerId } },
        { createdAt: { greater_than: new Date(now.getTime() - 86_400_000).toISOString() } },
      ],
    },
    overrideAccess: true,
  })
  if (totalDocs >= MAX_CREATED_PER_DAY) return { ok: false, error: 'too-many-created' }

  let row: IgdbHit | undefined
  try {
    row = (await igdb<IgdbHit>(`${FIELDS} where id = ${igdbId};`, deps))?.[0]
  } catch (err) {
    payload.logger.warn({ msg: '[games] IGDB lookup failed', igdbId, error: String(err) })
    return { ok: false, error: 'unavailable' }
  }
  if (!row?.name || isAdult(row)) return { ok: false, error: 'not-found' }

  const { docs: platforms } = await payload.find({
    collection: 'platforms',
    pagination: false,
    depth: 0,
    overrideAccess: true,
  })
  const platformIds = matchPlatforms(row.platforms ?? [], platforms as never)
  // A DLC or an expansion: its game's page first (made from IGDB too when we
  // don't have it), so the two link to each other. Two levels at most.
  let parentGame: number | null = null
  if (row.parent_game?.id && row.parent_game.id !== igdbId && (deps.level ?? 0) < 2) {
    const parent = await createFromIgdb(payload, readerId, row.parent_game.id, {
      ...deps,
      level: (deps.level ?? 0) + 1,
    })
    if (parent.ok) parentGame = parent.gameId
  }
  const release = row.first_release_date ? new Date(row.first_release_date * 1000) : null
  if (release) release.setUTCHours(0, 0, 0, 0)

  let doc: { id: number; slug: string }
  try {
    doc = (await payload.create({
      collection: 'games',
      data: {
        name: row.name.slice(0, 200),
        // A name with no Latin letter or digit has no slug of its own.
        ...(slugify(row.name) ? {} : { slug: `game-${igdbId}` }),
        igdbId,
        addedBy: readerId,
        ...(parentGame ? { parentGame } : {}),
        releases: [
          release
            ? { platforms: platformIds, precision: 'day', date: release.toISOString() }
            : { platforms: platformIds, precision: 'tba' },
        ],
      } as never,
      overrideAccess: true,
    })) as unknown as { id: number; slug: string }
  } catch (err) {
    // Two readers at once: the other one made it.
    const again = await payload.find({
      collection: 'games',
      where: { igdbId: { equals: igdbId } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    const made = again.docs[0] as unknown as { id: number; slug: string } | undefined
    if (made) return { ok: true, gameId: Number(made.id), slug: made.slug, created: false }
    throw err
  }

  // An official image (a wide one first: the site's covers are landscape), and
  // the description, time to beat and achievements: in the background.
  const image =
    igdbImage(row.artworks?.[0]?.image_id, 't_1080p') ??
    igdbImage(row.screenshots?.[0]?.image_id, 't_1080p') ??
    igdbImage(row.cover?.image_id, 't_1080p')
  const details = async () => {
    try {
      if (image) {
        const media = await uploadImage(
          makeContext(payload, { fetch: deps.fetch }),
          image,
          `${row.name}: official image`,
          'IGDB',
        )
        await payload.update({
          collection: 'games',
          id: doc.id,
          data: { cover: media.id } as never,
          overrideAccess: true,
        })
      }
    } catch (err) {
      payload.logger.warn({
        msg: '[games] reader game image failed',
        game: doc.id,
        error: String(err),
      })
    }
    await refreshGameDetails(payload, doc.id, { fetch: deps.fetch }).catch((err) =>
      payload.logger.warn({
        msg: '[games] reader game details failed',
        game: doc.id,
        error: String(err),
      }),
    )
  }
  if (deps.background !== false) void details()
  return { ok: true, gameId: Number(doc.id), slug: doc.slug, created: true }
}
