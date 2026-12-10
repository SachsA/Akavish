// ─── Esport pages: tell the site what changed (2026-12-07) ───────────────────
// The site keeps each player, team, competition and edition page for a day
// (apps/web/src/lib/revalidate.ts, `TAGS.esportPlayer`…, `CACHE.entity`). It
// used to rebuild them every 5 to 15 minutes, and on every article save (they
// read the global `articles` tag): robots crawling ~33,000 of these pages made
// ~95 % of the Vercel ISR writes (2026-12-05: ~3.50 $ a day).
//
// Now the CMS drops only the pages a change touches: a player, team,
// competition or edition saved by the syncs or an editor, a lineup (its team,
// players and edition), a match (its two teams' pages, and their players'
// through `esport-team-matches:<PandaScore id>`), a new stage (its edition).
// Articles add the pages they name (lib/revalidate-web.ts, `tagsFor`).
//
// The tags of many saves are gathered for a few seconds and sent together,
// 100 a ping: a sync run that touches 300 matches is a handful of pings, not
// 300. Writes with `context.skipRevalidate` (the descriptions job) don't ping:
// the page shows them within the day.

import type { CollectionAfterChangeHook, Payload } from 'payload'
import { revalidateWeb } from '../lib/revalidate-web'

type Doc = Record<string, unknown> | null | undefined
type Id = number | string

/** Fields the pages don't show, or show through another ping: a change to them alone pings nothing. */
const UNSEEN = new Set([
  'updatedAt',
  'createdAt',
  'descriptionAt',
  'descriptionKey',
  // Who played lately: the lineup that changes it pings the page.
  'lastAt',
  // How articles find an edition, not what its page shows.
  'linkNames',
  // A stage's bracket: its own page has its own tag (sync.ts, esport-stage:<slug>).
  'structure',
  'structureAt',
  // PandaScore's own "last changed": what changed is pinged by its own field.
  'modifiedAt',
])

/**
 * A live match's score moving: its teams' and players' pages wait for the end
 * (2026-12-10, Vercel ISR writes). They still change when it starts (live)
 * and ends (the result, a later fix), or when it's moved or cancelled; the
 * score while it runs is on the results and calendar pages. Pure, tested.
 */
export function liveTick(doc: Doc, previousDoc: Doc): boolean {
  return !!previousDoc && previousDoc.status === 'running' && doc?.status === 'running'
}

const norm = (v: unknown): string => {
  if (Array.isArray(v))
    return JSON.stringify(
      v.map((x) => (x && typeof x === 'object' && 'id' in x ? (x as { id: unknown }).id : x)),
    )
  if (v && typeof v === 'object' && 'id' in (v as Record<string, unknown>))
    return String((v as { id: unknown }).id)
  return JSON.stringify(v ?? null)
}

/** Whether an update changes something an esport page shows. Pure. */
export function visibleChange(doc: Doc, previousDoc: Doc): boolean {
  if (!previousDoc) return true
  const keys = new Set([...Object.keys(doc ?? {}), ...Object.keys(previousDoc)])
  for (const k of keys) {
    if (UNSEEN.has(k)) continue
    if (norm(doc?.[k]) !== norm(previousDoc[k])) return true
  }
  return false
}

const idOf = (r: unknown): Id | undefined =>
  r == null || r === ''
    ? undefined
    : typeof r === 'object'
      ? ((r as { id?: Id }).id ?? undefined)
      : (r as Id)

const idsOf = (...vals: unknown[]): Id[] => [
  ...new Set(
    vals
      .flatMap((v) => (Array.isArray(v) ? v : [v]))
      .map(idOf)
      .filter((x): x is Id => x != null),
  ),
]

const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined)

/** The competition slug of an edition path ("cs2-iem/cologne-2026" → "cs2-iem"). */
const competitionOfPath = (path: string): string => path.split('/')[0]

/** Slugs (or paths, for editions) of these documents, read outside the hook's transaction. */
export async function esportRefs(
  payload: Payload,
  collection: 'esport-players' | 'esport-teams' | 'esport-leagues' | 'esport-series',
  ids: Id[],
): Promise<string[]> {
  if (!ids.length) return []
  const field = collection === 'esport-series' ? 'path' : 'slug'
  const res = await payload.find({
    collection,
    where: { id: { in: ids } },
    limit: ids.length,
    depth: 0,
    pagination: false,
    select: { [field]: true },
    overrideAccess: true,
  } as never)
  return (res.docs as unknown as Array<Record<string, unknown>>).flatMap((d) =>
    str(d[field]) ? [d[field] as string] : [],
  )
}

/** The page tags of these esport documents (players, teams, competitions, editions). */
export async function esportPageTags(
  payload: Payload,
  refs: { players?: Id[]; teams?: Id[]; leagues?: Id[]; series?: Id[] },
): Promise<string[]> {
  const [players, teams, leagues, series] = await Promise.all([
    esportRefs(payload, 'esport-players', refs.players ?? []),
    esportRefs(payload, 'esport-teams', refs.teams ?? []),
    esportRefs(payload, 'esport-leagues', refs.leagues ?? []),
    esportRefs(payload, 'esport-series', refs.series ?? []),
  ])
  return [
    ...players.map((s) => `esport-player:${s}`),
    ...teams.map((s) => `esport-team:${s}`),
    ...leagues.map((s) => `esport-competition:${s}`),
    ...series.flatMap((p) => [`esport-edition:${p}`, `esport-competition:${competitionOfPath(p)}`]),
  ]
}

/** The site's cache tags a saved esport document drops (same strings as the site's `TAGS`). */
export async function esportTagsFor(
  payload: Payload,
  collection: string,
  doc: Doc,
  previousDoc?: Doc,
): Promise<string[]> {
  const tags = new Set<string>()
  const both = (k: string) => [doc?.[k], previousDoc?.[k]]
  const own = (prefix: string, k = 'slug') => {
    for (const v of both(k)) if (str(v)) tags.add(`${prefix}:${v}`)
  }
  switch (collection) {
    case 'esport-players':
      own('esport-player')
      break
    case 'esport-teams':
      own('esport-team')
      break
    case 'esport-leagues':
      own('esport-competition')
      break
    case 'esport-series': {
      own('esport-edition', 'path')
      for (const p of both('path'))
        if (str(p)) tags.add(`esport-competition:${competitionOfPath(p as string)}`)
      // A new winner: both teams' titles.
      if (norm(doc?.winner) !== norm(previousDoc?.winner))
        for (const t of await esportPageTags(payload, { teams: idsOf(...both('winner')) }))
          tags.add(t)
      // No page yet: its competition still lists it.
      if (!str(doc?.path))
        for (const t of await esportPageTags(payload, { leagues: idsOf(...both('league')) }))
          tags.add(t)
      break
    }
    case 'esport-lineups':
      for (const t of await esportPageTags(payload, {
        teams: idsOf(...both('team')),
        players: idsOf(...both('members')),
        series: idsOf(...both('series')),
      }))
        tags.add(t)
      break
    case 'esport-matches':
      for (const side of ['team1', 'team2'])
        for (const t of both(side)) {
          const id = (t as { pandaId?: unknown } | null | undefined)?.pandaId
          if (typeof id === 'number') tags.add(`esport-team-matches:${id}`)
        }
      break
    case 'esport-tournaments': {
      // Its edition's and competition's pages link the stages that have a page.
      const serie = doc?.serieId ?? previousDoc?.serieId
      if (typeof serie !== 'number') break
      const res = await payload.find({
        collection: 'esport-series',
        where: { pandaId: { equals: serie } },
        limit: 1,
        depth: 0,
        select: { path: true, league: true },
        overrideAccess: true,
      } as never)
      const s = (res.docs as unknown as Array<Record<string, unknown>>)[0]
      if (str(s?.path)) {
        tags.add(`esport-edition:${s!.path}`)
        tags.add(`esport-competition:${competitionOfPath(s!.path as string)}`)
      } else if (s)
        for (const t of await esportPageTags(payload, { leagues: idsOf(s.league) })) tags.add(t)
      break
    }
  }
  return [...tags]
}

// ─── The queue: many saves, few pings ────────────────────────────────────────

/** How long tags gather before they're sent. */
const FLUSH_MS = 10_000
/** Same cap as the site's (apps/web/src/lib/revalidate.ts). */
const PER_PING = 100

const pending = new Set<string>()
let timer: ReturnType<typeof setTimeout> | null = null

function flush(payload: Payload): void {
  timer = null
  const all = [...pending]
  pending.clear()
  for (let i = 0; i < all.length; i += PER_PING) {
    const chunk = all.slice(i, i + PER_PING)
    revalidateWeb(payload, `esport (${chunk.length} pages)`, async () => chunk)
  }
}

/** Add these tags to the next ping (sent within FLUSH_MS). */
export function queueEsportTags(payload: Payload, tags: string[]): void {
  for (const t of tags) pending.add(t)
  if (!pending.size || timer) return
  timer = setTimeout(() => flush(payload), FLUSH_MS)
  // Never keeps a script or a test alive.
  timer.unref?.()
}

/**
 * afterChange on the esport collections: a visible change (or a new document)
 * queues its pages' tags. Off without REVALIDATE_SECRET, like every ping.
 */
export const esportRevalidate: CollectionAfterChangeHook = ({
  doc,
  previousDoc,
  operation,
  context,
  req,
  collection,
}) => {
  if (context?.skipRevalidate || !process.env.REVALIDATE_SECRET) return doc
  const prev = operation === 'update' ? (previousDoc as Doc) : undefined
  if (collection.slug === 'esport-tournaments') {
    // A stage only matters to its edition's page when it appears or moves.
    if (prev && prev.slug === doc.slug && prev.serieId === doc.serieId) return doc
  } else if (prev && !visibleChange(doc as Doc, prev)) return doc
  else if (collection.slug === 'esport-matches' && liveTick(doc as Doc, prev)) return doc
  void esportTagsFor(req.payload, collection.slug, doc as Doc, prev)
    .then((tags) => queueEsportTags(req.payload, tags))
    .catch((err) =>
      req.payload.logger.warn({
        msg: '[revalidate] esport tags failed',
        collection: collection.slug,
        error: err instanceof Error ? err.message : String(err),
      }),
    )
  return doc
}
