import { NextRequest } from 'next/server'
import { fetchMyGame } from '@/lib/readers'
import { asReader, idFrom, refuse, reply } from '@/lib/reader-route'

// One game in the signed-in reader's lists, with their playthroughs of it:
// GET /api/my-games/one?game=12 → { entry, runs } (the button on a game page).
export async function GET(req: NextRequest) {
  return asReader(req, { bucket: 'my-games', limit: 60, needProfile: false }, async ({ clerkId }) => {
    const id = idFrom(req.nextUrl.searchParams.get('game'))
    if (!id) return refuse('not-found', 400)
    return reply(await fetchMyGame(clerkId, id))
  })
}
