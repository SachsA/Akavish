import { NextRequest } from 'next/server'
import { fetchMyGame, fetchMyGames, removeMyGame, setMyGame } from '@/lib/readers'
import { asReader, idFrom, refuse, reply } from '@/lib/reader-route'
import { FORMATS, LIST_STATUSES, type Format, type ListStatus } from '@/lib/my-games'

// The signed-in reader's games: "Ma liste de jeux" (/account/game-list) and the "Add to
// my games" button on game pages. Same rules as /api/follows: the reader is
// whoever Clerk says is signed in, private answers, never cached.
//
//   GET    /api/my-games                     → the whole page
//   POST   /api/my-games { gameId, status, platform?, format? } → { entry, runs } (verified email only)
//   DELETE /api/my-games?game=12             → out of every list, its playthroughs too
//   DELETE /api/my-games?game=12&listOnly=1  → out of its list only (the × on a row): its playthroughs stay
//
// Also: /one (one game), /order (Prochains), /runs, /search, /create (a page
// from IGDB), /visibility, /export (CSV).

const isStatus = (v: unknown): v is ListStatus => (LIST_STATUSES as readonly unknown[]).includes(v)
const isFormat = (v: unknown): v is Format => (FORMATS as readonly unknown[]).includes(v)
const slugOf = (v: unknown) => (typeof v === 'string' && /^[a-z0-9-]{1,40}$/.test(v) ? v : null)

export async function GET(req: NextRequest) {
  return asReader(req, { bucket: 'my-games', limit: 60, needProfile: false }, async ({ clerkId }) =>
    reply(await fetchMyGames(clerkId))
  )
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
  return asReader(req, { bucket: 'my-games', limit: 60 }, async ({ profile }) => {
    const id = idFrom(body.gameId)
    if (!id) return refuse('not-found', 400)
    if (!isStatus(body.status)) return refuse('bad-status', 400)
    const input: { status: ListStatus; platform?: string | null; format?: Format | null } = {
      status: body.status,
    }
    if (body.platform !== undefined) input.platform = body.platform === null ? null : slugOf(body.platform)
    if (body.format !== undefined) input.format = isFormat(body.format) ? body.format : null
    await setMyGame(profile!, id, input)
    return reply(await fetchMyGame(profile!.clerkId, id))
  })
}

export async function DELETE(req: NextRequest) {
  return asReader(req, { bucket: 'my-games', limit: 60, needProfile: false }, async ({ clerkId }) => {
    const id = idFrom(req.nextUrl.searchParams.get('game'))
    if (!id) return refuse('not-found', 400)
    await removeMyGame(clerkId, id, req.nextUrl.searchParams.get('listOnly') === '1')
    return reply({ removed: true })
  })
}
