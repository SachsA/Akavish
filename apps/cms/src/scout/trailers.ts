// ─── Trailers in a showcase recap (2026-12-07) ───────────────────────────────
// A recap lists the games shown ("**Metro 2039** · Feb 4. …"). Each one gets
// " · Trailer" linking its official video when youtube.ts finds it; "Watch"
// keeps only the videos no item carries (since 2026-12-11). Used by the
// drafts of conference recaps (draft.ts), the live recap (live.ts, with
// linkItemTrailers), and by hand on an article already written:
//   POST /api/scout/trailers { article: id | slug }   (editors)

import type { Payload, PayloadRequest } from 'payload'
import { isEditorUser } from '../access/roles'
import type { FetchLike } from './anthropic'
import { entryGames, type LiveEntry } from './live-prompt'
import {
  channelFromHeadline,
  findTrailers,
  flat,
  showChannels,
  type TrailerQuery,
  type YtVideo,
} from './youtube'

type Node = {
  type?: string
  text?: string
  format?: number | string
  children?: Node[]
  tag?: string
  fields?: { url?: string }
  [k: string]: unknown
}
type Content = { root: Node }

const isBold = (n: Node | undefined): boolean =>
  n?.type === 'text' && typeof n.format === 'number' && (n.format & 1) === 1

/** The game names a body's lists start their items with, in bold ("**Metro 2039** · …"). Pure. */
export function listedGames(content: unknown): string[] {
  const out: string[] = []
  const walk = (n: Node | undefined) => {
    if (!n) return
    if (n.type === 'listitem') {
      const first = n.children?.[0]
      if (isBold(first) && first!.text?.trim()) out.push(first!.text!.trim())
    }
    for (const c of n.children ?? []) walk(c)
  }
  walk((content as Content | null)?.root)
  return [...new Set(out)]
}

const textNode = (t: string, format = 0): Node => ({
  type: 'text',
  text: t,
  format,
  style: '',
  mode: 'normal',
  detail: 0,
  version: 1,
})
const element = (type: string, children: Node[], extra: Record<string, unknown> = {}): Node => ({
  type,
  children,
  direction: 'ltr',
  format: '',
  indent: 0,
  version: 1,
  ...extra,
})
const link = (label: string, url: string): Node =>
  element('link', [textNode(label)], {
    version: 3,
    fields: { linkType: 'custom', url, newTab: true },
  })

const isVideo = (url = ''): boolean => /youtube\.com|youtu\.be/.test(url)
/** Whether an item already links a video (a game page link doesn't count). */
const hasVideo = (n: Node): boolean =>
  (n.type === 'link' && isVideo(n.fields?.url)) || (n.children ?? []).some(hasVideo)
/** The trailer link's label (Alex, 2026-12-11: discreet, the game's name stands out). */
export const TRAILER_LABEL = '▶ Trailer'
const urlsIn = (n: Node, out: Set<string> = new Set()): Set<string> => {
  if (n.type === 'link' && n.fields?.url) out.add(n.fields.url)
  for (const c of n.children ?? []) urlsIn(c, out)
  return out
}

/**
 * The body with each listed game's trailer: " · Trailer" at the end of its
 * item (unless the item already has a link), and in "Watch" (made before
 * "Sources" when missing) only those no item carries. Unchanged when none
 * is found. Pure.
 */
export function addTrailers(
  content: unknown,
  trailers: Map<string, Pick<YtVideo, 'url' | 'title' | 'channelTitle'>>,
): unknown {
  const c = content as Content | null
  if (!c?.root || !trailers.size) return content
  const byName = new Map([...trailers].map(([g, v]) => [flat(g), v]))
  const root: Node = JSON.parse(JSON.stringify(c.root))
  const linked = urlsIn(root)
  const shown: Array<Pick<YtVideo, 'url' | 'title' | 'channelTitle'>> = []
  const walk = (n: Node) => {
    if (n.type === 'listitem') {
      const first = n.children?.[0]
      const v = isBold(first) ? byName.get(flat(first!.text ?? '')) : undefined
      if (v && !hasVideo(n)) {
        n.children = [...(n.children ?? []), textNode(' '), link(TRAILER_LABEL, v.url)]
        linked.add(v.url)
      }
      // Linked in its item: not listed again under "Watch" (Alex, 2026-12-11:
      // each announcement with its trailer, not two lists).
      if (v && !linked.has(v.url) && !shown.includes(v)) shown.push(v)
      return
    }
    for (const ch of n.children ?? []) walk(ch)
  }
  walk(root)
  const kids = root.children ?? []
  const isHeading = (n: Node, t: string) => n.type === 'heading' && n.children?.[0]?.text === t
  const watchAt = kids.findIndex((n) => isHeading(n, 'Watch'))
  const watchUrls =
    watchAt >= 0 && kids[watchAt + 1] ? urlsIn(kids[watchAt + 1]) : new Set<string>()
  const items = shown
    .filter((v) => !watchUrls.has(v.url))
    .map((v) =>
      element('listitem', [
        textNode(v.channelTitle ? `${v.channelTitle}: ` : ''),
        link(v.title, v.url),
      ]),
    )
  if (items.length) {
    if (watchAt >= 0 && kids[watchAt + 1]?.type === 'list') {
      const list = kids[watchAt + 1]
      list.children = [...(list.children ?? []), ...items]
    } else {
      const at = kids.findIndex((n) => isHeading(n, 'Sources'))
      const block = [
        element('heading', [textNode('Watch')], { tag: 'h2' }),
        element('list', items, { listType: 'bullet', start: 1, tag: 'ul' }),
      ]
      kids.splice(at >= 0 ? at : kids.length, 0, ...block)
    }
  }
  root.children = kids.map((n) =>
    n.type === 'list'
      ? {
          ...n,
          children: (n.children ?? []).map((li, i) =>
            li.type === 'listitem' ? { ...li, value: i + 1 } : li,
          ),
        }
      : n,
  )
  return { ...c, root }
}

/** Lower case, accents dropped, anything else than letters and digits a single space. Pure. */
const words = (s: string): string =>
  s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

const plain = (n: Node): string =>
  n.type === 'text' ? (n.text ?? '') : (n.children ?? []).map(plain).join('')

export type ItemTrailer = { names: string[]; url: string }

/**
 * Each list item gets the trailer of the game it is about, at its end: the
 * game it starts with ("BioShock Memento Mori: …", the longest name wins),
 * else the one right after its first colon ("Best RPG: The Blood of
 * Dawnwalker."). A trailer goes to one item only, an item with a link already
 * gets none. No separate list: the live recap's announcements each carry
 * their own trailer (Alex, 2026-12-11). Pure.
 */
export function linkItemTrailers(
  content: unknown,
  trailers: ItemTrailer[],
): { content: unknown; linked: string[] } {
  const c = content as Content | null
  if (!c?.root || !trailers.length) return { content, linked: [] }
  const root: Node = JSON.parse(JSON.stringify(c.root))
  const used = urlsIn(root)
  const items: Node[] = []
  const walk = (n: Node) => {
    if (n.type === 'listitem') {
      if (!hasVideo(n)) items.push(n)
      return
    }
    for (const ch of n.children ?? []) walk(ch)
  }
  walk(root)
  const candidates = trailers.flatMap((t) =>
    t.names.map((name) => ({ name: words(name), url: t.url })).filter((x) => x.name),
  )
  const pick = (text: string) => {
    const t = words(text)
    let best: { name: string; url: string } | undefined
    for (const x of candidates)
      if (!used.has(x.url) && (t === x.name || t.startsWith(`${x.name} `)))
        if (!best || x.name.length > best.name.length) best = x
    return best
  }
  const done = new Set<Node>()
  const linked: string[] = []
  for (const at of ['start', 'after colon'] as const)
    for (const item of items) {
      if (done.has(item)) continue
      const text = plain(item)
      const colon = text.indexOf(':')
      const best = at === 'start' ? pick(text) : colon > 0 ? pick(text.slice(colon + 1)) : undefined
      if (!best) continue
      item.children = [...(item.children ?? []), textNode(' '), link(TRAILER_LABEL, best.url)]
      used.add(best.url)
      done.add(item)
      linked.push(best.url)
    }
  return { content: { ...c, root }, linked }
}

export type RecapGame = { names: string[]; slug?: string | null }

/**
 * A recap's lines with their game standing out (Alex's QA friend, 2026-12-11:
 * "le seul truc qui ressort c'est Trailer"): the game a line is about in bold,
 * linking its Akavish page when it has one ("/game/<slug>", kept in the
 * reader's language), whether it opens the line ("BioShock Memento Mori: …")
 * or follows its first colon ("Best RPG: The Blood of Dawnwalker."); a line
 * about no known game gets its subject (before its first colon) in bold. Old
 * " · Trailer" links become " ▶ Trailer". Running it again changes nothing. Pure.
 */
export function highlightGames(content: unknown, games: RecapGame[]): unknown {
  const c = content as Content | null
  if (!c?.root) return content
  const root: Node = JSON.parse(JSON.stringify(c.root))
  const known = games.flatMap((g) =>
    g.names.map((n) => ({ name: words(n), slug: g.slug ?? null })).filter((x) => x.name),
  )
  const slugOf = (name: string) => known.find((x) => x.name === words(name) && x.slug)?.slug ?? null
  // The shortest start of `text` that reads as the longest known name.
  const nameAt = (text: string): { end: number; slug: string | null } | null => {
    const t = words(text)
    let best: { name: string; slug: string | null } | undefined
    for (const x of known)
      if (
        (t === x.name || t.startsWith(`${x.name} `)) &&
        (!best || x.name.length > best.name.length)
      )
        best = x
    if (!best) return null
    for (let k = 1; k <= text.length; k++)
      if (words(text.slice(0, k)) === best.name && !/[a-z0-9]/i.test(text[k] ?? ''))
        return { end: k, slug: best.slug ?? slugOf(best.name) }
    return null
  }
  const bold = (t: string, slug: string | null): Node => {
    const b = textNode(t, 1)
    return slug
      ? element('link', [b], { version: 3, fields: { linkType: 'custom', url: `/game/${slug}` } })
      : b
  }
  const walk = (n: Node, parent?: Node) => {
    // " · Trailer" → " ▶ Trailer".
    if (n.type === 'link' && isVideo(n.fields?.url) && n.children?.[0]?.text === 'Trailer') {
      n.children[0].text = TRAILER_LABEL
      const kids = parent?.children ?? []
      const prev = kids[kids.indexOf(n) - 1]
      if (prev?.type === 'text' && prev.text?.endsWith(' · '))
        prev.text = `${prev.text.slice(0, -3)} `
    }
    if (n.type === 'listitem') {
      const first = n.children?.[0]
      if (first?.type === 'text' && first.text) {
        const text = first.text
        const rest = (at: number) =>
          at < text.length ? [textNode(text.slice(at), Number(first.format) || 0)] : []
        if (isBold(first)) {
          // A draft's recap: its game already in bold, now with its page.
          const slug = slugOf(text)
          if (slug) n.children = [bold(text, slug), ...n.children!.slice(1)]
        } else {
          const colon = text.indexOf(': ')
          const lead = nameAt(text)
          const after = !lead && colon > 0 ? nameAt(text.slice(colon + 2)) : null
          let head: Node[] | null = null
          if (lead) head = [bold(text.slice(0, lead.end), lead.slug), ...rest(lead.end)]
          else if (after) {
            const at = colon + 2
            head = [
              textNode(text.slice(0, at)),
              bold(text.slice(at, at + after.end), after.slug),
              ...rest(at + after.end),
            ]
          } else if (colon > 0 && colon <= 60 && text.length > colon + 2)
            head = [bold(text.slice(0, colon), null), ...rest(colon)]
          if (head) n.children = [...head, ...n.children!.slice(1)]
        }
      }
    }
    for (const ch of n.children ?? []) walk(ch, n)
  }
  walk(root)
  return { ...c, root }
}

/** The pages of these games, by name: what highlightGames links them to. */
export async function recapGames(payload: Payload, names: string[]): Promise<RecapGame[]> {
  const wanted = [...new Set(names.filter(Boolean))]
  if (!wanted.length) return []
  const { docs } = await payload.find({
    collection: 'games',
    where: { name: { in: wanted } },
    limit: wanted.length * 2,
    depth: 0,
    overrideAccess: true,
    select: { name: true, slug: true },
  } as never)
  const bySlug = new Map(
    (docs as unknown as Array<{ name: string; slug?: string | null }>).map((d) => [
      words(d.name),
      d.slug ?? null,
    ]),
  )
  return wanted.map((n) => ({ names: [n], slug: bySlug.get(words(n)) ?? null }))
}

/**
 * Each game with the companies to look at: those the draft stated (its game
 * facts), and the studios and publishers of the library's game by that name.
 */
export async function trailerQueries(
  payload: Payload,
  games: string[],
  facts: Array<{ game: string; developers?: string[]; publishers?: string[] }> = [],
): Promise<TrailerQuery[]> {
  const out: TrailerQuery[] = []
  for (const game of games) {
    const companies = new Set<string>()
    for (const f of facts)
      if (flat(f.game) === flat(game))
        for (const c of [...(f.developers ?? []), ...(f.publishers ?? [])]) companies.add(c)
    const { docs } = await payload.find({
      collection: 'games',
      where: { or: [{ name: { equals: game } }, { name: { like: game } }] },
      limit: 5,
      depth: 1,
      overrideAccess: true,
      select: { name: true, developers: true, publishers: true },
    } as never)
    const doc = (
      docs as unknown as Array<{ name: string; developers?: unknown[]; publishers?: unknown[] }>
    ).find((d) => flat(d.name) === flat(game))
    for (const c of [...(doc?.developers ?? []), ...(doc?.publishers ?? [])])
      if (c && typeof c === 'object' && typeof (c as { name?: unknown }).name === 'string')
        companies.add((c as { name: string }).name)
    out.push({ game, companies: [...companies] })
  }
  return out
}

/** The trailers of these games shown since `since` (the show's channels found by date). */
export async function trailersFor(
  payload: Payload,
  fetchImpl: FetchLike,
  games: string[],
  since: Date,
  facts?: Array<{ game: string; developers?: string[]; publishers?: string[] }>,
  opts: { maxSearches?: number; searched?: Set<string>; showTitle?: string } = {},
): Promise<Map<string, YtVideo>> {
  const key = process.env.YOUTUBE_API_KEY
  if (!key || !games.length) return new Map()
  try {
    const { showTitle, ...rest } = opts
    const shows = await showChannels(payload, since, new Date(), { key, fetchImpl })
    // The show the recap's headline names, when Events doesn't have it.
    const named = showTitle ? await channelFromHeadline(fetchImpl, key, showTitle) : null
    return await findTrailers(payload, {
      key,
      fetchImpl,
      since,
      games: await trailerQueries(payload, games, facts),
      showChannels: named && !shows.includes(named) ? [...shows, named] : shows,
      ...rest,
    })
  } catch (err) {
    payload.logger.warn({
      msg: '[scout] trailers failed',
      error: err instanceof Error ? err.message : String(err),
    })
    return new Map()
  }
}

/**
 * POST /api/scout/trailers { article: id | slug, search?: false }: an article
 * already written gets its games' trailers (unless search is false) and its
 * games standing out (highlightGames): a live recap by its event's entries,
 * any other by the games it lists in bold.
 */
export const articleTrailersHandler = async (req: PayloadRequest): Promise<Response> => {
  if (!isEditorUser(req.user)) return Response.json({ error: 'editors only' }, { status: 403 })
  const body = ((await req.json?.().catch(() => ({}))) ?? {}) as {
    article?: unknown
    search?: unknown
  }
  const search = body.search !== false
  if (search && !process.env.YOUTUBE_API_KEY)
    return Response.json({ error: 'YOUTUBE_API_KEY unset' }, { status: 503 })
  const ref = String(body.article ?? '').trim()
  if (!ref) return Response.json({ error: 'article: an id or a slug' }, { status: 400 })
  const { docs } = await req.payload.find({
    collection: 'articles',
    where: /^\d+$/.test(ref) ? { id: { equals: Number(ref) } } : { slug: { equals: ref } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const a = docs[0] as unknown as
    | {
        id: number
        title?: string
        content?: unknown
        publishedAt?: string | null
        createdAt: string
        _status?: string
      }
    | undefined
  if (!a) return Response.json({ error: 'no such article' }, { status: 404 })
  const games = listedGames(a.content)
  const at = Date.parse(a.publishedAt ?? a.createdAt)
  const trailers = search
    ? await trailersFor(req.payload, fetch, games, new Date(at - 3 * 86_400_000), [], {
        showTitle: (a as { title?: string }).title,
      })
    : new Map()
  const { docs: events } = await req.payload.find({
    collection: 'scout-events' as never,
    where: { recapArticle: { equals: a.id } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const ev = events[0] as unknown as { entries?: LiveEntry[] } | undefined
  const content = highlightGames(
    addTrailers(a.content, trailers),
    ev ? entryGames(ev.entries ?? []) : await recapGames(req.payload, games),
  )
  const changed = JSON.stringify(content) !== JSON.stringify(a.content)
  if (changed)
    await req.payload.update({
      collection: 'articles',
      id: a.id,
      data: { content } as never,
      overrideAccess: true,
      ...(a._status === 'draft' ? { draft: true } : {}),
    })
  return Response.json({
    changed,
    games: games.length,
    found: [...trailers].map(([g, v]) => ({
      game: g,
      video: v.title,
      channel: v.channelTitle,
      url: v.url,
    })),
    missing: search ? games.filter((g) => !trailers.has(g)) : [],
  })
}

/** Games of a live already searched for (per event): the live mode doesn't search them again every 5 min. */
const liveSearched = new Map<number, Set<string>>()

/**
 * A live page's entries about a game, without a YouTube link yet, get its
 * trailer ("Trailer", first). Returns whether any was added.
 */
export async function addLiveTrailers(
  payload: Payload,
  fetchImpl: FetchLike,
  event: { id: number; startedAt: string },
  entries: Array<{ game?: { name: string } | null; links: Array<{ label: string; url: string }> }>,
): Promise<boolean> {
  const missing = entries.filter(
    (e) => e.game?.name && !e.links.some((l) => /youtu\.?be/.test(l.url)),
  )
  if (!missing.length || !process.env.YOUTUBE_API_KEY) return false
  if (!liveSearched.has(event.id)) liveSearched.set(event.id, new Set())
  const trailers = await trailersFor(
    payload,
    fetchImpl,
    [...new Set(missing.map((e) => e.game!.name))],
    new Date(Date.parse(event.startedAt) - 3_600_000),
    [],
    { maxSearches: 5, searched: liveSearched.get(event.id) },
  )
  let added = false
  for (const e of missing) {
    const v = trailers.get(e.game!.name)
    if (!v) continue
    e.links = [{ label: 'Trailer', url: v.url }, ...e.links]
    added = true
  }
  return added
}
