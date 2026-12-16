import { NextRequest, NextResponse } from 'next/server'
import { fetchMyGames } from '@/lib/readers'
import { asReader } from '@/lib/reader-route'
import { toCsv } from '@/lib/my-games'

// The reader's games as a CSV file (lists and playthroughs): GET /api/my-games/export.
export async function GET(req: NextRequest) {
  return asReader(req, { bucket: 'my-games-export', limit: 5, needProfile: false }, async ({ clerkId }) => {
    const csv = toCsv(await fetchMyGames(clerkId))
    // The BOM makes Excel read the accents right.
    return new NextResponse(`﻿${csv}`, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="akavish-my-games.csv"',
        'Cache-Control': 'private, no-store',
      },
    })
  })
}
