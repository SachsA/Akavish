// ─── The Players tab (/esport/players, 2026-11-30) ───────────────────────────
// Every player of a tier S to C competition (C folded) in the last 13 months, by their
// team's level then nickname, each to their page; a search in the page
// (nickname, real name, alias, team). Alex: "idem un onglet joueurs aussi".
// Pure: mapping, search, grouping. Tested.

import { ESPORT_GAMES, type EsportGame, type Tier } from './esport'
import { byName, fold } from './esport-team-directory'

export interface DirectoryPlayer {
  slug: string
  name: string
  realName: string | null
  game: EsportGame
  nationality: string | null
  /** The country's name in the page's language, set on the server (browsers name some differently). */
  country?: string | null
  role: string | null
  aliases: string[]
  /** Their team now, else the one of their latest lineup. */
  team: { name: string; slug: string | null; tier: Tier } | null
}

const TIERS: Tier[] = ['s', 'a', 'b', 'c', 'd', 'unranked']
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)

function teamOf(v: unknown): DirectoryPlayer['team'] {
  if (!v || typeof v !== 'object') return null
  const t = v as Record<string, unknown>
  const name = str(t.name)
  if (!name) return null
  return { name, slug: str(t.slug), tier: TIERS.includes(t.tier as Tier) ? (t.tier as Tier) : 'unranked' }
}

/** A CMS esport-players doc (its teams populated) → DirectoryPlayer (null when unusable). */
export function directoryPlayerOf(doc: Record<string, unknown>): DirectoryPlayer | null {
  const slug = str(doc.slug)
  const name = str(doc.name)
  const game = ESPORT_GAMES.includes(doc.game as EsportGame) ? (doc.game as EsportGame) : null
  if (!slug || !name || !game) return null
  return {
    slug,
    name,
    realName: [str(doc.firstName), str(doc.lastName)].filter(Boolean).join(' ') || null,
    game,
    nationality: str(doc.nationality),
    role: str(doc.role),
    aliases: Array.isArray(doc.aliases) ? doc.aliases.flatMap((a) => (str(a) ? [str(a)!] : [])) : [],
    team: teamOf(doc.currentTeam) ?? teamOf(doc.lastTeam),
  }
}

/** The players a search matches: their nickname, an alias, their real name or their team contain it. */
export function searchPlayers(players: DirectoryPlayer[], query: string): DirectoryPlayer[] {
  const q = fold(query)
  if (!q) return players
  return players.filter((p) =>
    [p.name, ...p.aliases, p.realName ?? '', p.team?.name ?? ''].some((n) => fold(n).includes(q))
  )
}

/** By their team's level (S, A, B, then the rest), each by nickname. Empty levels left out. */
export function groupPlayersByTier(players: DirectoryPlayer[]): Array<{ tier: Tier; players: DirectoryPlayer[] }> {
  const sorted = [...players].sort((a, b) => byName(a.name, b.name))
  return TIERS.map((tier) => ({ tier, players: sorted.filter((p) => (p.team?.tier ?? 'unranked') === tier) })).filter(
    (g) => g.players.length
  )
}
