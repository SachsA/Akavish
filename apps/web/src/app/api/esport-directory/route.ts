// GET /api/esport-directory?kind=teams|players|competitions&set=minor|main|archive
// &game=<game>&locale=fr: the rows of the Teams, Players and Competitions tabs
// not in the page (tier C; the full tier S to B lists past the first 60 per
// level; the older competitions) (2026-11-30): left out of the
// pages, which only carry tier S to B, and loaded when the reader opens the
// folded tier C level or searches (Vercel bill: the pages had grown to
// 1.6-1.8 MB with them). Cached an hour at the CDN; the sync runs hourly.
import { NextResponse } from 'next/server'
import { isEsportGame, type Tier } from '@/lib/esport'
import { countryName } from '@/lib/esport-competitions'
import { isMainTier } from '@/lib/esport-team-directory'
import { fetchEsportCompetitions, fetchEsportPlayerDirectory, fetchEsportTeamDirectory } from '@/lib/payload'

const CACHED = { 'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400' }

export async function GET(req: Request) {
  const url = new URL(req.url)
  const kind = url.searchParams.get('kind')
  const g = url.searchParams.get('game')
  const game = g && isEsportGame(g) ? g : null
  const locale = url.searchParams.get('locale') === 'fr' ? 'fr' : 'en'
  const set = url.searchParams.get('set') ?? 'minor'
  const keep = (tier: Tier) => (set === 'main' ? isMainTier(tier) : !isMainTier(tier))
  try {
    if (kind === 'teams') {
      const teams = (await fetchEsportTeamDirectory(game))
        .filter((x) => keep(x.tier))
        .map((x) => ({ ...x, country: countryName(x.location, locale) }))
      return NextResponse.json({ teams }, { headers: CACHED })
    }
    if (kind === 'players') {
      const players = (await fetchEsportPlayerDirectory(game))
        .filter((x) => keep(x.team?.tier ?? 'unranked'))
        .map((x) => ({ ...x, country: countryName(x.nationality, locale) }))
      return NextResponse.json({ players }, { headers: CACHED })
    }
    if (kind === 'competitions') {
      const since = new Date().getTime() - 400 * 86_400_000
      const competitions = (await fetchEsportCompetitions())
        .filter((c) => !game || c.game === game)
        .filter((c) =>
          set === 'archive'
            ? isMainTier(c.tier) && (!c.lastAt || Date.parse(c.lastAt) < since)
            : !isMainTier(c.tier)
        )
        .sort((a, b) => (b.lastAt ?? '').localeCompare(a.lastAt ?? ''))
        .map((c) => ({ slug: c.slug, name: c.name, game: c.game, logo: c.logo, editions: c.editions }))
      return NextResponse.json({ competitions }, { headers: CACHED })
    }
    return NextResponse.json({ error: 'kind' }, { status: 400 })
  } catch {
    return NextResponse.json({ error: 'cms' }, { status: 502, headers: { 'Cache-Control': 'no-store' } })
  }
}
