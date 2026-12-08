// Also the site's share image of an article (socialOgHandler, below).
// GET /api/social/card/:id/:variant/:sig.jpg: the social card of an article
// (card.tsx), for Instagram and TikTok to download and for the Discord
// preview. Public but signed (post.ts, cardUrl): a draft's card is only
// reachable from the links we hand out. The latest version of the article,
// draft included. Never redirects (TikTok refuses a 3xx).

import type { PayloadHandler } from 'payload'
import { renderCard, type CardVariant } from './card'
import { socialConfig } from './config'
import { checkCardSig } from './post'

const cache = new Map<string, Buffer>()
const KEEP = 20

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
    coverImage?: { url?: string | null } | null
  } | null
  if (!art) return new Response('not found', { status: 404 })

  const key = `${id}:${variant}:${art.updatedAt ?? ''}`
  let jpeg = cache.get(key)
  if (!jpeg) {
    const raw = art.coverImage && typeof art.coverImage === 'object' ? art.coverImage.url : null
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
    jpeg = await renderCard(
      { title: art.title, category: art.category, score: art.score, cover },
      variant,
    )
    cache.set(key, jpeg)
    while (cache.size > KEEP) cache.delete(cache.keys().next().value as string)
  }
  return new Response(new Uint8Array(jpeg), {
    headers: {
      'content-type': 'image/jpeg',
      'content-length': String(jpeg.length),
      'cache-control': 'public, max-age=300',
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
    jpeg = await renderCard(
      { title, category: art.category, score: art.score, cover: bytes, locale: fr ? 'fr' : 'en' },
      'og',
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
    },
  })
}
