// POST /api/e: the site's audience events (lib/analytics-client.ts), sent by
// the page itself, forwarded to the CMS (apps/cms/src/analytics). Same origin,
// so no third-party request and no cookie of ours. Robots are dropped here;
// the signed-in reader's Clerk id goes along only so the CMS can leave out
// staff, and is never stored. Always answers quickly, even when the CMS is down.
import { auth } from '@clerk/nextjs/server'
import { NextResponse, type NextRequest } from 'next/server'
import { isBot } from '@/lib/analytics-shared'
import { log } from '@/lib/log'
import { clientIp, rateLimit } from '@/lib/rate-limit'
import { readersConfigured, sendAnalytics } from '@/lib/readers'

export const dynamic = 'force-dynamic'

const MAX_BODY = 32 * 1024
const empty = () => new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })

export async function POST(req: NextRequest) {
  if (!readersConfigured() || isBot(req.headers.get('user-agent'))) return empty()
  // Pages only send a few batches a minute: 60 per IP is plenty (no IP kept).
  if (!rateLimit(`e:${clientIp(req)}`, 60, 60_000).ok) return empty()
  const text = await req.text().catch(() => '')
  if (!text || text.length > MAX_BODY) return empty()
  let events: unknown[] = []
  try {
    const body = JSON.parse(text) as { events?: unknown }
    events = Array.isArray(body.events) ? body.events : []
  } catch {
    return empty()
  }
  if (!events.length) return empty()
  try {
    const { userId } = await auth()
    const res = await sendAnalytics(events, userId ?? null)
    return NextResponse.json({ staff: res.staff === true }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    log.warn('analytics not forwarded', { error: error instanceof Error ? error.message : String(error) })
    return empty()
  }
}
