import { NextRequest } from 'next/server'
import { orderMyNext } from '@/lib/readers'
import { asReader, idFrom, reply } from '@/lib/reader-route'

// The order of Prochains: POST /api/my-games/order { games: ['12', '4', …] }.
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { games?: unknown }
  return asReader(req, { bucket: 'my-games', limit: 60, needProfile: false }, async ({ clerkId }) => {
    const ids = (Array.isArray(body.games) ? body.games : [])
      .map(idFrom)
      .filter((s): s is string => !!s)
      .slice(0, 50)
    await orderMyNext(clerkId, ids)
    return reply({ ordered: true })
  })
}
