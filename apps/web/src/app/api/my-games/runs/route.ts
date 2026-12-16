import { NextRequest } from 'next/server'
import { addMyRun, deleteMyRun, fetchMyGame, updateMyRun } from '@/lib/readers'
import { asReader, idFrom, refuse, reply } from '@/lib/reader-route'
import type { RunInput } from '@/lib/my-games'

// A playthrough, finished or abandoned (the CMS checks every field):
//
//   POST   /api/my-games/runs { gameId, run }  → the game's { entry, runs } (verified email only)
//   PATCH  /api/my-games/runs { gameId, runId, run }
//   DELETE /api/my-games/runs?run=7&game=12

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
  return asReader(req, { bucket: 'my-games', limit: 60 }, async ({ profile }) => {
    const game = idFrom(body.gameId)
    if (!game) return refuse('not-found', 400)
    await addMyRun(profile!, game, body.run as RunInput)
    return reply(await fetchMyGame(profile!.clerkId, game))
  })
}

export async function PATCH(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
  return asReader(req, { bucket: 'my-games', limit: 60 }, async ({ profile }) => {
    const game = idFrom(body.gameId)
    const run = idFrom(body.runId)
    if (!game || !run) return refuse('not-found', 400)
    await updateMyRun(profile!, Number(run), body.run as RunInput)
    return reply(await fetchMyGame(profile!.clerkId, game))
  })
}

export async function DELETE(req: NextRequest) {
  return asReader(req, { bucket: 'my-games', limit: 60, needProfile: false }, async ({ clerkId }) => {
    const run = idFrom(req.nextUrl.searchParams.get('run'))
    const game = idFrom(req.nextUrl.searchParams.get('game'))
    if (!run || !game) return refuse('not-found', 400)
    await deleteMyRun(clerkId, Number(run))
    return reply(await fetchMyGame(clerkId, game))
  })
}
