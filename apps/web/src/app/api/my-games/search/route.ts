import { NextRequest } from 'next/server'
import { searchAnyGame } from '@/lib/readers'
import { asReader, reply } from '@/lib/reader-route'

// Any game, to add to the reader's lists: GET /api/my-games/search?q=days gone
// → { ours, igdb }. Our library first, then IGDB's games we don't have yet.
// Signed-in readers only (IGDB has a rate limit), 20 searches a minute.
export async function GET(req: NextRequest) {
  return asReader(req, { bucket: 'my-games-search', limit: 20, needProfile: false }, async () => {
    const q = (req.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 80)
    if (q.length < 2) return reply({ ours: [], igdb: [] })
    return reply(await searchAnyGame(q))
  })
}
