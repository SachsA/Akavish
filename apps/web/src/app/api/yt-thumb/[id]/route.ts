// GET /api/yt-thumb/<video id>: a YouTube video's thumbnail, from our own
// domain (2026-12-11, lib/youtube.ts). The site's images aren't optimized by
// Vercel (next.config), so a thumbnail taken straight from i.ytimg.com would
// let Google see every reader of an article with a video before anyone
// presses play; /privacy promises nothing goes to YouTube until then. Cached
// a year at the CDN: a video's thumbnail is fetched from YouTube once.
import { youtubeThumbSource } from '@/lib/youtube'

const CACHED = {
  'Cache-Control': 'public, max-age=86400, s-maxage=31536000, immutable',
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return new Response('bad id', { status: 400 })
  try {
    const res = await fetch(youtubeThumbSource(id), { cache: 'no-store' })
    if (!res.ok) return new Response('not found', { status: 404 })
    return new Response(res.body, {
      headers: { 'Content-Type': res.headers.get('content-type') ?? 'image/jpeg', ...CACHED },
    })
  } catch {
    return new Response('unavailable', { status: 502 })
  }
}
