import { NextRequest } from 'next/server'
import { ReaderApiError, ReadersUnavailable, searchReaders } from '@/lib/readers'
import { refuse, reply } from '@/lib/reader-route'
import { clientIp, rateLimit, tooManyRequests } from '@/lib/rate-limit'

// Find a reader by their public name (/u): anyone, never the email or the
// real name (CMS lib/reader-social.ts). GET /api/readers/search?q=alex
export async function GET(req: NextRequest) {
  const limited = rateLimit(`reader-search:${clientIp(req)}`, 30, 60_000)
  if (!limited.ok) return tooManyRequests(limited.retryAfter)
  const q = (req.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 40)
  if (q.length < 2) return reply({ readers: [] })
  try {
    return reply({ readers: await searchReaders(q) })
  } catch (error) {
    if (error instanceof ReaderApiError) return refuse(error.code, error.status)
    if (error instanceof ReadersUnavailable) return refuse('unavailable', 503)
    throw error
  }
}
