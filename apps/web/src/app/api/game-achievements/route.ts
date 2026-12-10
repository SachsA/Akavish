// GET /api/game-achievements?game=<id>&slug=<slug>&locale=fr: a game's whole
// achievement list, loaded when the reader opens it (2026-12-10): the page
// itself only carries the summary, so a game with hundreds of achievements
// doesn't weigh on every robot's visit (Vercel bill). Cached a day at the CDN;
// the CMS refreshes them weekly at most.
import { NextResponse } from 'next/server'
import { shownAchievements } from '@/lib/achievements'
import { fetchGameAchievements } from '@/lib/payload'

const CACHED = { 'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800' }

export async function GET(req: Request) {
  const url = new URL(req.url)
  const game = url.searchParams.get('game') ?? ''
  const slug = url.searchParams.get('slug') ?? ''
  const locale = url.searchParams.get('locale') === 'fr' ? 'fr' : 'en'
  if (!/^\d+$/.test(game) || !/^[a-z0-9-]+$/.test(slug))
    return NextResponse.json({ error: 'game and slug' }, { status: 400 })
  try {
    const items = shownAchievements(await fetchGameAchievements(game, slug), locale)
    return NextResponse.json({ items }, { headers: CACHED })
  } catch {
    return NextResponse.json({ items: [] }, { status: 502 })
  }
}
