import { NextRequest } from 'next/server'
import { fetchSimilarReaders } from '@/lib/readers'
import { asReader, reply } from '@/lib/reader-route'

// Readers with the same games as you (Mon backlog), counted only through what
// they show to everyone (CMS lib/reader-social.ts). GET /api/readers/similar
export async function GET(req: NextRequest) {
  return asReader(req, { bucket: 'reader-similar', limit: 20, needProfile: false }, async ({ clerkId }) =>
    reply({ readers: await fetchSimilarReaders(clerkId) })
  )
}
