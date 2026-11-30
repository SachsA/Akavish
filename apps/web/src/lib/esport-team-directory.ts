// ─── The Teams tab (/esport/teams, 2026-11-30) ───────────────────────────────
// Every team that played a tier S to C competition (C folded) in the last 13 months,
// by level then name, each to its page; a search in the page (name, acronym,
// alias, a player of its roster). Alex: "dans esports je veux bien rajouter un
// onglet teams … on peut sélectionner le jeu et tout rechercher". Pure:
// mapping, search, grouping. Tested.

import { ESPORT_GAMES, type EsportGame, type Tier } from './esport'

export interface DirectoryTeam {
  slug: string
  name: string
  acronym: string | null
  game: EsportGame
  tier: Tier
  logo: string | null
  /** Country code. */
  location: string | null
  /** Its name in the page's language, set on the server (browsers name some countries differently). */
  country?: string | null
  /** The current roster's nicknames (PandaScore's). */
  players: string[]
  aliases: string[]
}

const TIERS: Tier[] = ['s', 'a', 'b', 'c', 'd', 'unranked']
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)

/** A CMS esport-teams doc → DirectoryTeam (null when unusable). */
export function directoryTeamOf(doc: Record<string, unknown>): DirectoryTeam | null {
  const slug = str(doc.slug)
  const name = str(doc.name)
  const game = ESPORT_GAMES.includes(doc.game as EsportGame) ? (doc.game as EsportGame) : null
  if (!slug || !name || !game) return null
  return {
    slug,
    name,
    acronym: str(doc.acronym),
    game,
    tier: TIERS.includes(doc.tier as Tier) ? (doc.tier as Tier) : 'unranked',
    logo: str(doc.logoUrl),
    location: str(doc.location),
    players: Array.isArray(doc.players)
      ? doc.players.flatMap((p) => {
          const n = p && typeof p === 'object' ? str((p as Record<string, unknown>).name) : null
          return n ? [n] : []
        })
      : [],
    aliases: Array.isArray(doc.aliases) ? doc.aliases.flatMap((a) => (str(a) ? [str(a)!] : [])) : [],
  }
}

/** Rows per level the Teams and Players pages carry; "Show more" fetches the rest. */
export const DIRECTORY_STEP = 60

/** The levels a page carries; tier C comes on demand (/api/esport-directory, 2026-11-30). */
export const isMainTier = (t: Tier): boolean => t === 's' || t === 'a' || t === 'b'

/** Lower case, no accents, letters and digits only: "Team Liquid" ≈ "teamliquid", "NAVI" ≈ "na'vi". */
export const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')

/** The teams a search matches: its name, acronym or an alias contain it, or a player is named so. */
export function searchTeams(teams: DirectoryTeam[], query: string): DirectoryTeam[] {
  const q = fold(query)
  if (!q) return teams
  return teams.filter(
    (t) =>
      [t.name, t.acronym ?? '', ...t.aliases].some((n) => fold(n).includes(q)) ||
      t.players.some((p) => fold(p).startsWith(q))
  )
}

/**
 * By folded name, then as written: the same order on the server and in the
 * browser (localeCompare follows each one's ICU data, and a different order
 * breaks the page's hydration).
 */
export const byName = (a: string, b: string): number => {
  const fa = fold(a) || a.toLowerCase()
  const fb = fold(b) || b.toLowerCase()
  return fa < fb ? -1 : fa > fb ? 1 : a < b ? -1 : a > b ? 1 : 0
}

/** By level (S, A, B, then the rest), each by name. Empty levels left out. */
export function groupByTier(teams: DirectoryTeam[]): Array<{ tier: Tier; teams: DirectoryTeam[] }> {
  const sorted = [...teams].sort((a, b) => byName(a.name, b.name))
  return TIERS.map((tier) => ({ tier, teams: sorted.filter((t) => t.tier === tier) })).filter((g) => g.teams.length)
}
