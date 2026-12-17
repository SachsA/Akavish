// ─── "Mon année": a reader's year as a picture (game lists V3, 2026-12-17) ───
// GET /api/social/year/:handle/:file, file = 2026.jpg (1200×630, the page's
// share image: what Discord, X or WhatsApp show for the link) or
// 2026-post.jpg (1080×1350, to download and post), "-fr" before ".jpg" for
// French. What anyone may see of the reader (lib/reader-social.ts, yearView):
// no picture when their history isn't public; no ratings unless their
// ratings and reviews are. Drawn like the article cards (card.tsx: Satori,
// Inter, sharp to JPEG).

import type { PayloadHandler } from 'payload'
import sharp from 'sharp'
import { coverBox, fonts } from './card'
import { encodedUrl } from './post'
import { socialConfig } from './config'
import { yearView, type YearStats } from '../lib/reader-social'
import type { GameSummary } from '../lib/game-list'

export type YearVariant = 'og' | 'post'
const SIZE: Record<YearVariant, { width: number; height: number }> = {
  og: { width: 1200, height: 630 },
  post: { width: 1080, height: 1350 },
}
/** Covers on the picture: the finished games, first to last. */
const COVERS: Record<YearVariant, { count: number; cols: number }> = {
  og: { count: 10, cols: 5 },
  post: { count: 9, cols: 3 },
}

const BG = '#09090b'
const WHITE = '#ffffff'
const DIM = '#71717a'
const MUTED = '#a1a1aa'
const ACCENT = '#10b981'
const TILE = '#18181b'

const TEXT = {
  en: {
    year: (y: number) => `My ${y} in games`,
    finished: 'finished',
    hours: 'hours',
    rating: 'average',
    dropped: 'dropped',
    top: 'Top 3',
    platform: 'Mostly on',
    more: (n: number) => `+${n}`,
  },
  fr: {
    year: (y: number) => `Mon année ${y} en jeux`,
    finished: 'terminés',
    hours: 'heures',
    rating: 'de moyenne',
    dropped: 'abandonnés',
    top: 'Top 3',
    platform: 'Surtout sur',
    more: (n: number) => `+${n}`,
  },
}

const num = (n: number, fr: boolean) =>
  (Math.round(n * 10) / 10).toLocaleString(fr ? 'fr-FR' : 'en-US', { maximumFractionDigits: 1 })
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s)

export interface YearCardInput {
  name: string
  stats: YearStats
  ratings: boolean
  games: Record<number, GameSummary>
  /** Covers by game id, as JPEG buffers already in their box. */
  covers: Map<number, Buffer>
  platform: string | null
  locale: 'en' | 'fr'
}

/** The numbers at the top, in order. Pure, tested. */
export function yearFigures(s: YearStats, ratings: boolean, locale: 'en' | 'fr') {
  const t = TEXT[locale]
  const fr = locale === 'fr'
  return [
    { value: String(s.finished), label: t.finished },
    { value: num(s.hours, fr), label: t.hours },
    ...(ratings && s.avgRating != null
      ? [{ value: `${num(s.avgRating, fr)}/10`, label: t.rating }]
      : []),
    ...(s.dropped ? [{ value: String(s.dropped), label: t.dropped }] : []),
  ]
}

export async function renderYearCard(input: YearCardInput, variant: YearVariant): Promise<Buffer> {
  const size = SIZE[variant]
  const t = TEXT[input.locale]
  const og = variant === 'og'
  const { count, cols } = COVERS[variant]
  const pad = og ? 48 : 56
  const gap = og ? 12 : 14
  const tileW = Math.floor((size.width - 2 * pad - (cols - 1) * gap) / cols)
  const tileH = Math.round((tileW * 9) / 16)
  // The latest first; past the room, the last tile says how many more.
  const all = input.stats.finishedGames
  const room = all.length > count ? count - 1 : count
  const shown = all.slice(-room).reverse()
  const extra = all.length - shown.length
  const figures = yearFigures(input.stats, input.ratings, input.locale)
  const top = input.ratings ? input.stats.top : []
  const cover = (id: number) => input.covers.get(id)

  const { ImageResponse } = await import('next/og')
  const png = await new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        background: BG,
        fontFamily: 'Inter',
        padding: pad,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <span
            style={{ fontSize: og ? 24 : 28, fontWeight: 700, color: ACCENT, letterSpacing: 2 }}
          >
            {clip(input.name, 30).toUpperCase()}
          </span>
          <span style={{ fontSize: og ? 46 : 56, fontWeight: 900, color: WHITE, marginTop: 6 }}>
            {t.year(input.stats.year)}
          </span>
        </div>
        <div style={{ display: 'flex' }}>
          <span style={{ fontSize: og ? 30 : 34, fontWeight: 900, color: WHITE }}>Akav</span>
          <span style={{ fontSize: og ? 30 : 34, fontWeight: 900, color: DIM }}>ish</span>
        </div>
      </div>

      <div
        style={{ display: 'flex', gap: og ? 40 : 36, marginTop: og ? 22 : 36, flexWrap: 'wrap' }}
      >
        {figures.map((f) => (
          <div key={f.label} style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: og ? 52 : 68, fontWeight: 900, color: WHITE, lineHeight: 1 }}>
              {f.value}
            </span>
            <span style={{ fontSize: og ? 20 : 24, fontWeight: 700, color: MUTED, marginTop: 4 }}>
              {f.label}
            </span>
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap, marginTop: og ? 24 : 40 }}>
        {shown.map((g, i) => {
          const c = cover(g.game)
          return (
            <div
              key={`${g.game}-${i}`}
              style={{
                display: 'flex',
                position: 'relative',
                width: tileW,
                height: tileH,
                borderRadius: 8,
                overflow: 'hidden',
                background: TILE,
              }}
            >
              {c ? (
                // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
                <img
                  src={`data:image/jpeg;base64,${c.toString('base64')}`}
                  width={tileW}
                  height={tileH}
                  style={{ width: tileW, height: tileH }}
                />
              ) : (
                <span
                  style={{
                    display: 'flex',
                    padding: 10,
                    fontSize: 18,
                    fontWeight: 700,
                    color: MUTED,
                  }}
                >
                  {clip(input.games[g.game]?.name ?? '', 40)}
                </span>
              )}
              {input.ratings && g.rating != null ? (
                <span
                  style={{
                    position: 'absolute',
                    right: 6,
                    bottom: 6,
                    padding: '2px 8px',
                    borderRadius: 6,
                    background: 'rgba(9,9,11,0.85)',
                    fontSize: og ? 18 : 22,
                    fontWeight: 900,
                    color: WHITE,
                  }}
                >
                  {num(g.rating, input.locale === 'fr')}
                </span>
              ) : null}
            </div>
          )
        })}
        {extra > 0 ? (
          <div
            style={{
              display: 'flex',
              width: tileW,
              height: tileH,
              borderRadius: 8,
              background: TILE,
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 34,
              fontWeight: 900,
              color: MUTED,
            }}
          >
            {t.more(extra)}
          </div>
        ) : null}
      </div>

      <div style={{ display: 'flex', flex: 1 }} />

      {!og && top.length ? (
        <div style={{ display: 'flex', flexDirection: 'column', marginBottom: 28 }}>
          <span style={{ fontSize: 26, fontWeight: 700, color: ACCENT, letterSpacing: 2 }}>
            {t.top.toUpperCase()}
          </span>
          {top.map((x, i) => (
            <div key={x.game} style={{ display: 'flex', alignItems: 'baseline', marginTop: 10 }}>
              <span style={{ width: 44, fontSize: 34, fontWeight: 900, color: DIM }}>{i + 1}</span>
              <span
                style={{ display: 'flex', flex: 1, fontSize: 34, fontWeight: 900, color: WHITE }}
              >
                {clip(input.games[x.game]?.name ?? '', 34)}
              </span>
              <span style={{ fontSize: 34, fontWeight: 900, color: ACCENT }}>
                {num(x.rating, input.locale === 'fr')}
              </span>
            </div>
          ))}
        </div>
      ) : null}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <span style={{ fontSize: og ? 22 : 26, fontWeight: 700, color: MUTED }}>
          {input.platform ? `${t.platform} ${input.platform}` : ''}
        </span>
        <span style={{ fontSize: og ? 22 : 26, fontWeight: 700, color: MUTED }}>akavish.gg</span>
      </div>
    </div>,
    { width: size.width, height: size.height, fonts: await fonts() },
  ).arrayBuffer()
  return sharp(Buffer.from(png)).jpeg({ quality: 86, mozjpeg: true }).toBuffer()
}

const cache = new Map<string, Buffer>()
const KEEP = 30

async function coverOf(
  g: GameSummary | undefined,
  width: number,
  height: number,
): Promise<Buffer | null> {
  const raw = g?.cover?.sizes?.thumbnail?.url || g?.cover?.url
  if (!raw) return null
  const url = encodedUrl(raw.startsWith('http') ? raw : `${socialConfig().serverUrl}${raw}`)
  if (!url) return null
  const bytes = await fetch(url, { signal: AbortSignal.timeout(10_000) })
    .then(async (r) => (r.ok ? Buffer.from(await r.arrayBuffer()) : null))
    .catch(() => null)
  return bytes ? coverBox(bytes, width, height).catch(() => null) : null
}

export const yearCardHandler: PayloadHandler = async (req) => {
  const p = (req.routeParams ?? {}) as Record<string, string | undefined>
  const handle = String(p.handle ?? '')
  const m = /^(\d{4})(-post)?(-fr)?\.jpg$/.exec(String(p.file ?? ''))
  if (!m) return new Response('not found', { status: 404 })
  const year = Number(m[1])
  const variant: YearVariant = m[2] ? 'post' : 'og'
  const locale = m[3] ? 'fr' : 'en'
  const view = await yearView(req.payload, handle, year, null).catch(() => null)
  if (!view) return new Response('not found', { status: 404 })

  const key = `${handle}:${m[0]}:${JSON.stringify(view.stats)}:${view.ratings}`
  let jpeg = cache.get(key)
  if (!jpeg) {
    const { count, cols } = COVERS[variant]
    const pad = variant === 'og' ? 48 : 56
    const gap = variant === 'og' ? 12 : 14
    const w = Math.floor((SIZE[variant].width - 2 * pad - (cols - 1) * gap) / cols)
    const h = Math.round((w * 9) / 16)
    const ids = view.stats.finishedGames.slice(-count).map((g) => g.game) // a few more than drawn, at most one
    const covers = new Map<number, Buffer>()
    await Promise.all(
      ids.map(async (id) => {
        const c = await coverOf(view.games[id], w, h)
        if (c) covers.set(id, c)
      }),
    )
    let platform: string | null = null
    if (view.stats.platform) {
      const { docs } = await req.payload.find({
        collection: 'platforms',
        where: { slug: { equals: view.stats.platform.slug } },
        limit: 1,
        depth: 0,
        overrideAccess: true,
      })
      const row = docs[0] as unknown as { name?: string; short?: string | null } | undefined
      platform = row?.short || row?.name || null
    }
    jpeg = await renderYearCard(
      {
        name: view.reader.name,
        stats: view.stats,
        ratings: view.ratings,
        games: view.games,
        covers,
        platform,
        locale,
      },
      variant,
    )
    cache.set(key, jpeg)
    while (cache.size > KEEP) cache.delete(cache.keys().next().value as string)
  }
  return new Response(new Uint8Array(jpeg), {
    headers: {
      'content-type': 'image/jpeg',
      'content-length': String(jpeg.length),
      // A run logged changes it: an hour at most behind.
      'cache-control': 'public, max-age=3600',
      ...(variant === 'post'
        ? { 'content-disposition': `inline; filename="akavish-${handle}-${year}.jpg"` }
        : {}),
    },
  })
}
