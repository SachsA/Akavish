import { auth } from '@clerk/nextjs/server'
import { NextRequest } from 'next/server'
import { fetchGameReviews, ReaderApiError, ReadersUnavailable } from '@/lib/readers'
import { idFrom, refuse, reply } from '@/lib/reader-route'
import { clientIp, rateLimit, tooManyRequests } from '@/lib/rate-limit'

// The players' rating and reviews on a game page (CMS lib/game-reviews.ts):
//
//   GET /api/game-reviews?game=12&page=1   anyone; signed in, also your rights and reports
//
// Never cached: a review, a report or a moderation shows at once.
export async function GET(req: NextRequest) {
  const limited = rateLimit(`game-reviews:${clientIp(req)}`, 120, 60_000)
  if (!limited.ok) return tooManyRequests(limited.retryAfter)
  const game = idFrom(req.nextUrl.searchParams.get('game'))
  if (!game) return refuse('not-found', 400)
  const page = Number(idFrom(req.nextUrl.searchParams.get('page')) ?? 1)
  const { userId } = await auth()
  try {
    return reply(await fetchGameReviews(game, Math.min(page, 500), userId))
  } catch (error) {
    if (error instanceof ReaderApiError) return refuse(error.code, error.status)
    if (error instanceof ReadersUnavailable) return refuse('unavailable', 503)
    throw error
  }
}
