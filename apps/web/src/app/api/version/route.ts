// The commit this deployment was built from (Vercel's VERCEL_GIT_COMMIT_SHA),
// for the CMS's monitoring: it checks production runs main's latest code
// (apps/cms/src/monitoring/deploy.ts). Public: a commit id is no secret.
import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

export function GET() {
  return NextResponse.json(
    { sha: process.env.VERCEL_GIT_COMMIT_SHA || null },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}
