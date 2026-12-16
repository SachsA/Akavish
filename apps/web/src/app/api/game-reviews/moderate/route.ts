import { NextRequest } from 'next/server'
import { moderateGameReview } from '@/lib/readers'
import { asReader, idFrom, refuse, reply } from '@/lib/reader-route'

// Owner, Admin and Moderator readers hide or restore a review:
// POST /api/game-reviews/moderate { runId, action: 'hide' | 'restore' }.
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { runId?: unknown; action?: unknown }
  return asReader(req, { bucket: 'comments-write' }, async ({ profile }) => {
    const runId = idFrom(body.runId)
    if (!runId) return refuse('not-found', 400)
    if (body.action !== 'hide' && body.action !== 'restore') return refuse('forbidden', 400)
    await moderateGameReview(profile!, Number(runId), body.action)
    return reply({ ok: true })
  })
}
