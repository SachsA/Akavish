import { NextRequest } from 'next/server'
import { fetchMyComments } from '@/lib/readers'
import { asReader, reply } from '@/lib/reader-route'

// The signed-in reader's own comments, newest first (/account/comments,
// "See more"; rules: apps/cms/src/lib/comments.ts, listMyComments).
//
//   GET /api/comments/mine?page=2 → { docs, total, page, hasMore }  (20 a page)

export async function GET(req: NextRequest) {
  return asReader(req, { bucket: 'my-comments', limit: 60, needProfile: false }, async ({ clerkId }) => {
    const page = Math.max(1, Math.min(1000, Number(req.nextUrl.searchParams.get('page')) || 1))
    return reply(await fetchMyComments(clerkId, page))
  })
}
