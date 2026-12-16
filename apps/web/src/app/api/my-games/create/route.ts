import { NextRequest } from 'next/server'
import { createGamePage } from '@/lib/readers'
import { asReader, idFrom, refuse, reply } from '@/lib/reader-route'

// A game that isn't on Akavish yet, picked in the search: its page is made
// from IGDB (name, release, consoles, an official image; its description
// follows). POST /api/my-games/create { igdbId } → { gameId, slug, created }.
// Verified email only; the CMS allows 20 new pages a day per reader.
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { igdbId?: unknown }
  return asReader(req, { bucket: 'my-games-create', limit: 10 }, async ({ profile }) => {
    const id = idFrom(body.igdbId)
    if (!id) return refuse('not-found', 400)
    const made = await createGamePage(profile!, Number(id))
    return reply({ gameId: String(made.gameId), slug: made.slug, created: made.created })
  })
}
