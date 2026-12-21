import { NextRequest } from 'next/server'
import { yearImageUrl } from '@/lib/readers'
import { clientIp, rateLimit, tooManyRequests } from '@/lib/rate-limit'

// "Télécharger l'image" on Mon année (2026-12-21): the CMS's picture
// (src/social/year-card.tsx, 1080×1350) passed through as a download from our
// own domain. A link straight to the CMS only opened it in a tab (a link to
// another site can't force a download), which looked like nothing happened.
//
//   GET /api/year-image?handle=alex&year=2026&locale=fr
export async function GET(req: NextRequest) {
  const limited = rateLimit(`year-image:${clientIp(req)}`, 20, 60_000)
  if (!limited.ok) return tooManyRequests(limited.retryAfter)
  const q = req.nextUrl.searchParams
  const handle = q.get('handle') ?? ''
  const year = Number(q.get('year'))
  if (!/^[a-z0-9-]{1,40}$/.test(handle) || !Number.isInteger(year) || year < 1970 || year > 3000)
    return new Response('not found', { status: 404 })
  const locale = q.get('locale') === 'fr' ? 'fr' : 'en'
  const res = await fetch(yearImageUrl(handle, year, locale, true), {
    cache: 'no-store',
    signal: AbortSignal.timeout(30_000),
  }).catch(() => null)
  if (!res?.ok) return new Response('not found', { status: res?.status === 404 ? 404 : 502 })
  return new Response(res.body, {
    headers: {
      'content-type': 'image/jpeg',
      'content-disposition': `attachment; filename="akavish-${handle}-${year}.jpg"`,
      'cache-control': 'private, no-store',
    },
  })
}
