import { NextRequest } from 'next/server'
import { reportGameReview } from '@/lib/readers'
import { asReader, idFrom, refuse, reply } from '@/lib/reader-route'

// Report a player's review (spam, harassment, illegal, other + note), once:
// POST /api/game-reviews/report { runId, reason, note } (verified readers).
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { runId?: unknown; reason?: unknown; note?: unknown }
  return asReader(req, { bucket: 'comments-write' }, async ({ profile }) => {
    const runId = idFrom(body.runId)
    if (!runId) return refuse('not-found', 400)
    const note = typeof body.note === 'string' ? body.note.slice(0, 500) : ''
    return reply(await reportGameReview(profile!, Number(runId), String(body.reason ?? ''), note))
  })
}
