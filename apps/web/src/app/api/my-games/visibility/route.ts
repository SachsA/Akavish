import { NextRequest } from 'next/server'
import { saveListVisibility } from '@/lib/readers'
import { asReader, reply } from '@/lib/reader-route'
import { VISIBILITIES, VISIBILITY_BLOCKS, type ListVisibility } from '@/lib/my-games'

// Who will see each part of the reader's games once profiles are public:
// POST /api/my-games/visibility { visibility: { history: 'private', … } }.
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { visibility?: Record<string, unknown> }
  return asReader(req, { bucket: 'my-games', limit: 60, needProfile: false }, async ({ clerkId }) => {
    const v: Partial<ListVisibility> = {}
    for (const b of VISIBILITY_BLOCKS) {
      const value = body.visibility?.[b]
      if ((VISIBILITIES as readonly unknown[]).includes(value)) v[b] = value as ListVisibility[typeof b]
    }
    return reply(await saveListVisibility(clerkId, v))
  })
}
