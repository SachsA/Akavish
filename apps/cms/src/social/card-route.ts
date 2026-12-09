// Also the site's share image of an article (socialOgHandler, below).
// GET /api/social/card/:id/:variant/:sig.jpg: the social card of an article
// (card.tsx), for Instagram and TikTok to download and for the Discord
// preview. Public but signed (post.ts, cardUrl): a draft's card is only
// reachable from the links we hand out. The latest version of the article,
// draft included. Never redirects (TikTok refuses a 3xx).

import type { Payload, PayloadHandler } from 'payload'
import sharp from 'sharp'
import { CARD_SIZE, renderCard, type CardInput, type CardVariant } from './card'
import { socialConfig } from './config'
import { checkCardSig } from './post'

const cache = new Map<string, Buffer>()
const KEEP = 20
/** Why the last card of an article fell back to its cover (the x-card-fallback header). */
const fellBack = new Map<string, string>()

/** Why this article's card fell back to its cover, if it did (for the Discord report). */
export const cardFallback = (id: number | string, variant: CardVariant) =>
  fellBack.get(`${id}:${variant}`) ?? null

/**
 * The card, or when drawing it fails the cover alone at the card's size (a
 * picture beats none on Facebook, Instagram or a shared link). The error is
 * logged with its stack; it throws only without a cover either.
 */
async function cardOrCover(
  payload: Payload,
  input: CardInput,
  variant: CardVariant,
  id: string,
): Promise<Buffer> {
  try {
    return await renderCard(input, variant)
  } catch (err) {
    payload.logger.error({
      msg: '[social] card render failed',
      article: id,
      variant,
      error:
        err instanceof Error ? `${err.message}\n${err.stack ?? ''}`.slice(0, 2000) : String(err),
    })
    fellBack.set(
      `${id}:${variant}`,
      (err instanceof Error ? err.message : String(err))
        .replace(/[^\x20-\x7e]/g, ' ')
        .slice(0, 200),
    )
    if (!input.cover) throw err
    const size = CARD_SIZE[variant]
    return sharp(input.cover)
      .resize(size.width, size.height, { fit: 'cover', position: 'attention' })
      .jpeg({ quality: 86 })
      .toBuffer()
  }
}

export const socialCardHandler: PayloadHandler = async (req) => {
  const p = (req.routeParams ?? {}) as Record<string, string | undefined>
  const id = String(p.id ?? '')
  const variant = p.variant as CardVariant
  const sig = String(p.sig ?? '').replace(/\.jpg$/, '')
  if (!/^\d+$/.test(id) || (variant !== 'ig' && variant !== 'tt'))
    return new Response('not found', { status: 404 })
  if (!checkCardSig(socialConfig().secret, id, variant, sig))
    return new Response('not found', { status: 404 })

  const art = (await req.payload
    .findByID({
      collection: 'articles',
      id: Number(id),
      depth: 1,
      draft: true,
      overrideAccess: true,
    })
    .catch(() => null)) as unknown as {
    title: string
    category?: string | null
    score?: number | null
    updatedAt?: string
    coverImage?: { url?: string | null; sizes?: Record<string, { url?: string | null }> } | null
  } | null
  if (!art) return new Response('not found', { status: 404 })

  const key = `${id}:${variant}:${art.updatedAt ?? ''}`
  let jpeg = cache.get(key)
  if (!jpeg) {
    // The 1920 px size: plenty for a 1080 px card, far lighter than an original PNG.
    const c = art.coverImage && typeof art.coverImage === 'object' ? art.coverImage : null
    const raw = c?.sizes?.hero?.url || c?.url
    const coverUrl = raw
      ? raw.startsWith('http')
        ? raw
        : `${socialConfig().serverUrl}${raw}`
      : null
    const cover = coverUrl
      ? await fetch(coverUrl, { signal: AbortSignal.timeout(20_000) })
          .then(async (r) => (r.ok ? Buffer.from(await r.arrayBuffer()) : null))
          .catch(() => null)
      : null
    jpeg = await cardOrCover(
      req.payload,
      { title: art.title, category: art.category, score: art.score, cover },
      variant,
      id,
    )
    cache.set(key, jpeg)
    while (cache.size > KEEP) cache.delete(cache.keys().next().value as string)
  }
  return new Response(new Uint8Array(jpeg), {
    headers: {
      'content-type': 'image/jpeg',
      'content-length': String(jpeg.length),
      'cache-control': 'public, max-age=300',
      ...(fellBack.has(`${id}:${variant}`)
        ? { 'x-card-fallback': fellBack.get(`${id}:${variant}`)! }
        : {}),
    },
  })
}

/**
 * GET /api/social/og/:id.jpg (or :id-fr.jpg): an article's share image, the
 * site's og:image (apps/web article page). Published articles only, so no
 * signature; the French one with the French title when there is one.
 */
export const socialOgHandler: PayloadHandler = async (req) => {
  const file = String((req.routeParams as Record<string, string | undefined>)?.file ?? '')
  const m = /^(\d+)(-fr)?\.jpg$/.exec(file)
  if (!m) return new Response('not found', { status: 404 })
  const id = Number(m[1])
  const fr = Boolean(m[2])
  const art = (await req.payload
    .findByID({ collection: 'articles', id, depth: 1, overrideAccess: true })
    .catch(() => null)) as unknown as {
    title: string
    status?: string | null
    category?: string | null
    score?: number | null
    updatedAt?: string
    fr?: { title?: string | null } | null
    coverImage?: { url?: string | null; sizes?: Record<string, { url?: string | null }> } | null
  } | null
  if (!art || art.status !== 'published') return new Response('not found', { status: 404 })

  const title = (fr && art.fr?.title?.trim()) || art.title
  const key = `${id}:og${fr ? '-fr' : ''}:${art.updatedAt ?? ''}`
  let jpeg = cache.get(key)
  if (!jpeg) {
    const cover = art.coverImage && typeof art.coverImage === 'object' ? art.coverImage : null
    // The 1920 px size is plenty for 1200 px, and lighter than an original PNG.
    const raw = cover?.sizes?.hero?.url || cover?.url
    const coverUrl = raw
      ? raw.startsWith('http')
        ? raw
        : `${socialConfig().serverUrl}${raw}`
      : null
    const bytes = coverUrl
      ? await fetch(coverUrl, { signal: AbortSignal.timeout(20_000) })
          .then(async (r) => (r.ok ? Buffer.from(await r.arrayBuffer()) : null))
          .catch(() => null)
      : null
    jpeg = await cardOrCover(
      req.payload,
      { title, category: art.category, score: art.score, cover: bytes, locale: fr ? 'fr' : 'en' },
      'og',
      String(id),
    )
    cache.set(key, jpeg)
    while (cache.size > KEEP) cache.delete(cache.keys().next().value as string)
  }
  return new Response(new Uint8Array(jpeg), {
    headers: {
      'content-type': 'image/jpeg',
      'content-length': String(jpeg.length),
      // The URL changes with the article (?v=), so it can be kept a day.
      'cache-control': 'public, max-age=86400',
      ...(fellBack.has(`${id}:og`) ? { 'x-card-fallback': fellBack.get(`${id}:og`)! } : {}),
    },
  })
}
