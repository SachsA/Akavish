import { NextRequest } from 'next/server'
import { fetchMyFollows, followReader, unfollowReader } from '@/lib/readers'
import { asReader, refuse, reply } from '@/lib/reader-route'

// Readers following readers (CMS lib/reader-social.ts, game lists V3):
// following each other makes friends. Same rules as /api/my-games.
//
//   GET    /api/reader-follows               → { followers, following } (yours)
//   POST   /api/reader-follows { handle }    → { following, friends } (verified email only)
//   DELETE /api/reader-follows?handle=alex   → { following: false }

const handleOf = (v: unknown) => (typeof v === 'string' && /^[a-z0-9-]{1,40}$/.test(v) ? v : null)

export async function GET(req: NextRequest) {
  return asReader(req, { bucket: 'reader-follows', limit: 60, needProfile: false }, async ({ clerkId }) =>
    reply(await fetchMyFollows(clerkId))
  )
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
  return asReader(req, { bucket: 'reader-follows', limit: 30 }, async ({ profile }) => {
    const handle = handleOf(body.handle)
    if (!handle) return refuse('not-found', 400)
    return reply(await followReader(profile!, handle))
  })
}

export async function DELETE(req: NextRequest) {
  return asReader(req, { bucket: 'reader-follows', limit: 30, needProfile: false }, async ({ clerkId }) => {
    const handle = handleOf(req.nextUrl.searchParams.get('handle'))
    if (!handle) return refuse('not-found', 400)
    await unfollowReader(clerkId, handle)
    return reply({ following: false })
  })
}
