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
