// ─── Social card image (2026-12-08) ──────────────────────────────────────────
// The picture posted on Instagram and TikTok: the article's cover on top, its
// category and headline below, on the site's dark background.
//   ig: 1080×1350 (4:5, the tallest Instagram takes in the feed), with the
//       Akavish wordmark and "Link in bio".
//   tt: 1080×1920 (9:16, TikTok photo mode). No wordmark nor link on the
//       image: TikTok's content sharing guidelines forbid adding brand names,
//       logos or links to what is posted through the API. The text is kept in
//       the top two thirds, clear of TikTok's own caption and buttons.
//   og: 1200×630, the site's share image of an article (og:image: Facebook,
//       X, WhatsApp, Discord… read it): the cover full width, the headline
//       over it, the wordmark. English or French (GET /api/social/og/…).
//
// Rendered with next/og (Satori, the same engine as the site's share images),
// then turned into a JPEG with sharp: Instagram only takes JPEG. Inter
// (SIL Open Font License, fonts/OFL.txt) ships with the code, latin and
// latin-ext, weights 700 and 900.

import { readFile } from 'node:fs/promises'
import sharp from 'sharp'

export type CardVariant = 'ig' | 'tt' | 'og'

export const CARD_SIZE: Record<CardVariant, { width: number; height: number; cover: number }> = {
  ig: { width: 1080, height: 1350, cover: 860 },
  tt: { width: 1080, height: 1920, cover: 1150 },
  og: { width: 1200, height: 630, cover: 630 },
}

const BG = '#09090b'
const WHITE = '#ffffff'
const DIM = '#71717a'
const MUTED = '#a1a1aa'
const ACCENT = '#10b981'

export const CATEGORY_LABEL: Record<string, string> = {
  news: 'News',
  leak: 'Leak',
  review: 'Review',
  preview: 'Preview',
  conference: 'Showcase',
  esport: 'Esport',
}

const CATEGORY_LABEL_FR: Record<string, string> = {
  news: 'Actu',
  leak: 'Leak',
  review: 'Test',
  preview: 'Aperçu',
  conference: 'Conférence',
  esport: 'Esport',
}

export interface CardInput {
  title: string
  category?: string | null
  /** Reviews: the score out of 10. */
  score?: number | null
  /** The cover, any format sharp reads. */
  cover?: Buffer | null
  /** The share image of the French page: French category. */
  locale?: 'en' | 'fr'
}

/** The line above the headline ("Review · 8.5/10"). Pure, tested. */
export function eyebrow(
  category?: string | null,
  score?: number | null,
  locale: 'en' | 'fr' = 'en',
): string {
  const labels = locale === 'fr' ? CATEGORY_LABEL_FR : CATEGORY_LABEL
  const label = (category && labels[category]) || labels.news
  return category === 'review' && typeof score === 'number' ? `${label} · ${score}/10` : label
}

/** Headline size: big for a short one, smaller as it gets longer. Pure, tested. */
export function titleSize(title: string, variant: CardVariant): number {
  const n = title.length
  const base = variant === 'tt' ? 84 : variant === 'og' ? 60 : 72
  if (n <= 45) return base
  if (n <= 75) return base - 10
  if (n <= 110) return base - 18
  return base - 24
}

const MAX_TITLE = 140
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s)

let fontsCache: Array<{ name: string; data: ArrayBuffer; weight: 700 | 900 }> | null = null
export async function fonts() {
  if (fontsCache) return fontsCache
  const load = async (url: URL) => {
    const buf = await readFile(url)
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer
  }
  // One literal URL per file: the bundler copies exactly these (a template
  // string made it pick the wrong file in the production build).
  const [black, bold, blackExt, boldExt] = await Promise.all([
    load(new URL('./fonts/inter-latin-900-normal.woff', import.meta.url)),
    load(new URL('./fonts/inter-latin-700-normal.woff', import.meta.url)),
    load(new URL('./fonts/inter-latin-ext-900-normal.woff', import.meta.url)),
    load(new URL('./fonts/inter-latin-ext-700-normal.woff', import.meta.url)),
  ])
  fontsCache = [
    { name: 'Inter', data: black, weight: 900 },
    { name: 'Inter', data: bold, weight: 700 },
    { name: 'Inter', data: blackExt, weight: 900 },
    { name: 'Inter', data: boldExt, weight: 700 },
  ]
  return fontsCache
}

/**
 * A cover shown whole over a blurred, darkened copy of itself instead of cut:
 * the site's rule (packages/api-client `mediaFit`, CoverImage.tsx). A small
 * picture (under 900 px wide), a square or tall one, one wider than 2:1 (two
 * logos side by side lost the second one's name on 12-10), a PNG not 16:9.
 * Pure, tested.
 */
export function wholeCover(m: { width?: number; height?: number; format?: string }): boolean {
  if (!m.width || !m.height) return false
  const ratio = m.width / m.height
  if (m.width < 900 || ratio < 1.25 || ratio > 2) return true
  return m.format === 'png' && Math.abs(ratio - 16 / 9) > 0.04
}

/**
 * How a cover goes in its box: cut around what matters ("crop", when its shape
 * is close to the box's), whole and padded over a blurred copy ("whole": a
 * logo, a small or odd picture, the site's rule), or whole across the box's
 * width over a blurred copy ("fit": a 16:9 photo in Instagram's 1080×860 or
 * TikTok's 1080×1150 box lost a third of its width, names and on-image text
 * with it; Alex, 12-10). Pure, tested.
 */
export function coverFit(
  m: { width?: number; height?: number; format?: string },
  width: number,
  height: number,
): 'crop' | 'whole' | 'fit' {
  if (wholeCover(m)) return 'whole'
  if (!m.width || !m.height) return 'crop'
  const r = m.width / m.height / (width / height)
  return r > 1.15 || r < 0.87 ? 'fit' : 'crop'
}

/** The cover in its box, as a JPEG (coverFit). */
export async function coverBox(buf: Buffer, width: number, height: number): Promise<Buffer> {
  const meta = await sharp(buf).metadata()
  const fit = coverFit(meta, width, height)
  if (fit === 'crop')
    return sharp(buf)
      .resize(width, height, { fit: 'cover', position: 'attention' })
      .jpeg({ quality: 88 })
      .toBuffer()
  const back = await sharp(buf)
    .flatten({ background: '#0b0b0f' })
    .resize(Math.ceil(width / 4), Math.ceil(height / 4), { fit: 'cover' })
    .blur(8)
    .modulate({ brightness: 0.5 })
    .resize(width, height)
    .toBuffer()
  const pad = fit === 'whole' ? Math.round(Math.min(width, height) * 0.04) : 0
  const front = await sharp(buf)
    .resize(width - 2 * pad, height - 2 * pad, {
      fit: 'inside',
      withoutEnlargement: fit === 'whole',
    })
    .png()
    .toBuffer()
  return sharp(back)
    .composite([{ input: front, gravity: 'center' }])
    .jpeg({ quality: 88 })
    .toBuffer()
}

/** The card as a JPEG. */
export async function renderCard(input: CardInput, variant: CardVariant): Promise<Buffer> {
  const size = CARD_SIZE[variant]
  // The cover fitted to its box here: Satori only draws what it's given.
  const cover = input.cover
    ? await coverBox(input.cover, size.width, size.cover).catch(() => null)
    : null
  const title = clip(input.title.trim(), MAX_TITLE)
  const ig = variant === 'ig'
  const label = eyebrow(input.category, input.score, input.locale)

  const { ImageResponse } = await import('next/og')
  if (variant === 'og') {
    const og = await new ImageResponse(
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          position: 'relative',
          background: BG,
          fontFamily: 'Inter',
        }}
      >
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
          <img
            src={`data:image/jpeg;base64,${cover.toString('base64')}`}
            width={size.width}
            height={size.height}
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: size.width,
              height: size.height,
            }}
          />
        ) : null}
        {/* Dark from the middle down, so the headline reads on any picture. */}
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: size.width,
            height: size.height,
            backgroundImage: `linear-gradient(to bottom, rgba(9,9,11,0.05) 0%, rgba(9,9,11,0.55) 45%, rgba(9,9,11,0.96) 78%, ${BG} 100%)`,
          }}
        />
        <div
          style={{
            position: 'absolute',
            left: 0,
            bottom: 0,
            width: size.width,
            display: 'flex',
            flexDirection: 'column',
            padding: '0 56px 44px',
          }}
        >
          <span
            style={{
              fontSize: 26,
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: 3,
              color: ACCENT,
            }}
          >
            {label}
          </span>
          <span
            style={{
              display: 'flex',
              marginTop: 12,
              fontSize: titleSize(title, 'og'),
              fontWeight: 900,
              lineHeight: 1.08,
              color: WHITE,
            }}
          >
            {clip(title, 110)}
          </span>
          <div
            style={{
              display: 'flex',
              marginTop: 22,
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <div style={{ display: 'flex' }}>
              <span style={{ fontSize: 32, fontWeight: 900, color: WHITE }}>Akav</span>
              <span style={{ fontSize: 32, fontWeight: 900, color: DIM }}>ish</span>
            </div>
            <span style={{ fontSize: 24, fontWeight: 700, color: MUTED }}>akavish.gg</span>
          </div>
        </div>
      </div>,
      { width: size.width, height: size.height, fonts: await fonts() },
    ).arrayBuffer()
    return sharp(Buffer.from(og)).jpeg({ quality: 86, mozjpeg: true }).toBuffer()
  }
  const png = await new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        background: BG,
        fontFamily: 'Inter',
      }}
    >
      <div style={{ display: 'flex', position: 'relative', width: size.width, height: size.cover }}>
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
          <img
            src={`data:image/jpeg;base64,${cover.toString('base64')}`}
            width={size.width}
            height={size.cover}
            style={{ width: size.width, height: size.cover }}
          />
        ) : null}
        {/* Fades the picture into the background under it. */}
        <div
          style={{
            position: 'absolute',
            left: 0,
            bottom: 0,
            width: size.width,
            height: 260,
            backgroundImage: `linear-gradient(to bottom, rgba(9,9,11,0), ${BG})`,
          }}
        />
      </div>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          flexGrow: 1,
          padding: '0 72px 64px',
          marginTop: -40,
        }}
      >
        <span
          style={{
            fontSize: ig ? 30 : 36,
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: 3,
            color: ACCENT,
          }}
        >
          {label}
        </span>
        <span
          style={{
            display: 'flex',
            marginTop: 20,
            fontSize: titleSize(title, variant),
            fontWeight: 900,
            lineHeight: 1.1,
            color: WHITE,
          }}
        >
          {title}
        </span>
        {ig ? (
          <div
            style={{
              display: 'flex',
              marginTop: 'auto',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <div style={{ display: 'flex' }}>
              <span style={{ fontSize: 40, fontWeight: 900, color: WHITE }}>Akav</span>
              <span style={{ fontSize: 40, fontWeight: 900, color: DIM }}>ish</span>
            </div>
            <span style={{ fontSize: 30, fontWeight: 700, color: MUTED }}>Link in bio</span>
          </div>
        ) : null}
      </div>
    </div>,
    { width: size.width, height: size.height, fonts: await fonts() },
  ).arrayBuffer()
  return sharp(Buffer.from(png)).jpeg({ quality: 90, mozjpeg: true }).toBuffer()
}
