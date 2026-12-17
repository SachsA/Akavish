// ─── Game lists: the shapes and the pure helpers (client-safe) ─────────────────
// The CMS keeps a reader's games (apps/cms/src/lib/game-list.ts): one entry
// per game (its list: En cours, Prochains, Backlog, Envies; or the history,
// finished or abandoned, set by its playthroughs) and the playthroughs
// themselves. The page (/account/game-list) and the button on game pages use these.

export const LIST_STATUSES = ['playing', 'next', 'backlog', 'wishlist'] as const
export type ListStatus = (typeof LIST_STATUSES)[number]
export type EntryStatus = ListStatus | 'finished' | 'abandoned'
export const FORMATS = ['physical', 'digital', 'subscription'] as const
export type Format = (typeof FORMATS)[number]
export const RUN_KINDS = ['main', 'extras', 'complete'] as const
export type RunKind = (typeof RUN_KINDS)[number]
export type RunOutcome = 'finished' | 'abandoned'
export const VISIBILITIES = ['public', 'friends', 'private'] as const
export type Visibility = (typeof VISIBILITIES)[number]
export const VISIBILITY_BLOCKS = ['current', 'upcoming', 'history', 'reviews'] as const
export type VisibilityBlock = (typeof VISIBILITY_BLOCKS)[number]

/** The page's tabs: the present, the future, the past (finished and dropped apart, 2026-12-16). */
export const TABS = ['playing', 'next', 'backlog', 'wishlist', 'finished', 'abandoned'] as const
export type Tab = (typeof TABS)[number]
export const isListTab = (tab: Tab): tab is ListStatus => (LIST_STATUSES as readonly string[]).includes(tab)

/** Ratings out of 10, half points too, best first. */
export const RATINGS = Array.from({ length: 19 }, (_, i) => 10 - i / 2)

export const MAX_NEXT = 10
export const MAX_REVIEW = 5000

export interface MyGame {
  id: string
  name: string
  slug: string
  cover?: string
  releaseDate: string | null
  releasePrecision: string | null
  platforms: string[]
  /** IGDB's and the players' together (`blendTtb`), as on the game page. */
  timeToBeat: { main?: number | null; extras?: number | null; complete?: number | null } | null
  /** A DLC or an expansion: its game. */
  parent?: { name: string; slug: string } | null
}

/** What the players say about a game (CMS lib/game-reviews.ts, `game-stats`). */
export interface PlayerStats {
  ratingAvg: number | null
  ratingCount: number
  main: number | null
  mainRuns: number
  extras: number | null
  extrasRuns: number
  complete: number | null
  completeRuns: number
  /** Finished runs with the DLC: their hours with them. */
  withDlc?: number | null
  withDlcRuns?: number
}

export type Ttb = { main: number | null; extras: number | null; complete: number | null; count: number }

/**
 * IGDB's time to beat and the players' finished runs together, kind by kind:
 * the average of everyone's times (IGDB's average weighs its number of
 * players). `igdb` is null when IGDB has none worth showing. Pure, tested.
 */
export function blendTtb(igdb: Ttb | null, players: PlayerStats | null): Ttb | null {
  const igdbCount = igdb?.count ?? 0
  const out: Ttb = { main: null, extras: null, complete: null, count: 0 }
  let any = false
  for (const kind of ['main', 'extras', 'complete'] as const) {
    const a = igdb?.[kind] ?? null
    const b = players?.[kind] ?? null
    const n = players?.[`${kind}Runs`] ?? 0
    const parts: Array<[number, number]> = []
    if (a && igdbCount) parts.push([a, igdbCount])
    if (b && n) parts.push([b, n])
    if (!parts.length) continue
    const weight = parts.reduce((s, [, w]) => s + w, 0)
    out[kind] = Math.round((parts.reduce((s, [v, w]) => s + v * w, 0) / weight) * 2) / 2
    any = true
  }
  if (!any) return null
  const runs = (players?.mainRuns ?? 0) + (players?.extrasRuns ?? 0) + (players?.completeRuns ?? 0)
  out.count = igdbCount + runs
  return out
}

export interface MyEntry {
  game: string
  status: EntryStatus
  platform: string | null
  format: Format | null
  position: number | null
  addedAt: string
  updatedAt: string
}

export interface MyRun {
  id: number
  game: string
  outcome: RunOutcome
  kind: RunKind | null
  platform: string
  format: Format
  year: number
  date: string | null
  hours: number
  /** It covered the DLC too: the hours with them. */
  withDlc: boolean
  dlcHours: number | null
  rating: number
  review: string | null
  spoilers: boolean
  createdAt: string
}

export type ListVisibility = Record<VisibilityBlock, Visibility>

export interface MyGames {
  entries: MyEntry[]
  runs: MyRun[]
  games: Record<string, MyGame>
  visibility: ListVisibility
}

/** What the reader sends for a playthrough (the CMS checks it again). */
export interface RunInput {
  outcome: RunOutcome
  kind: RunKind | null
  platform: string
  format: Format
  /** One date, required (YYYY-MM-DD); the CMS takes the year from it. */
  date: string
  hours: number
  withDlc: boolean
  dlcHours: number | null
  rating: number
  review: string | null
  spoilers: boolean
}

export interface SearchHit {
  gameId?: number
  slug?: string
  igdbId?: number
  name: string
  year: number | null
  image: string | null
  platforms: string[]
  /** A DLC or an expansion: its game's name. */
  parentName?: string | null
  /** Out already: a playthrough can be logged (CMS isOut). */
  released?: boolean
}

/** A player's review on a game page (CMS lib/game-reviews.ts `ReviewView`). */
export interface GameReview {
  id: number
  /** handle: their profile, /u/<handle> (none without a public name). */
  author: { name: string; role: string; handle?: string | null }
  rating: number
  outcome: RunOutcome
  kind: RunKind | null
  platform: string
  hours: number
  withDlc: boolean
  dlcHours: number | null
  year: number
  review: string
  spoilers: boolean
  createdAt: string
  hidden: boolean
  mine: boolean
  reported: boolean
  onlyMe: boolean
}

export interface GameReviews {
  stats: PlayerStats | null
  total: number
  page: number
  pages: number
  reviews: GameReview[]
  viewer: { canModerate: boolean } | null
}

/**
 * Out yet? A dated release (day, month…) that has started. A game with no
 * date, or a date ahead, isn't: it goes to Envies by default. Pure.
 */
export function isReleased(
  release: { date?: string | null; precision?: string | null } | undefined,
  now: Date
): boolean {
  if (!release?.date || release.precision === 'tba') return false
  return new Date(release.date).getTime() <= now.getTime()
}

/** The list a game goes to by default: Envies before it's out, else the backlog. Pure. */
export const defaultStatus = (released: boolean): ListStatus => (released ? 'backlog' : 'wishlist')

/** Entries of one tab, in its order: Prochains by position, the others newest first. Pure. */
export function entriesOf(entries: MyEntry[], tab: ListStatus): MyEntry[] {
  const mine = entries.filter((e) => e.status === tab)
  if (tab === 'next') return mine.sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
  return mine.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

/** The history, year by year (newest first), each run once, its latest first. Pure. */
export function historyByYear(runs: MyRun[]): Array<{ year: number; runs: MyRun[]; hours: number }> {
  const byYear = new Map<number, MyRun[]>()
  for (const r of runs) byYear.set(r.year, [...(byYear.get(r.year) ?? []), r])
  return [...byYear.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([year, list]) => ({
      year,
      runs: list.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || b.createdAt.localeCompare(a.createdAt)),
      hours: Math.round(list.reduce((s, r) => s + r.hours, 0) * 10) / 10,
    }))
}

/**
 * Time to finish these games (main story), from each game's time to beat:
 * the hours and how many games have none yet. Pure.
 */
export function timeToFinish(gameIds: string[], games: Record<string, MyGame>): { hours: number; unknown: number } {
  let hours = 0
  let unknown = 0
  for (const id of gameIds) {
    const h = games[id]?.timeToBeat?.main
    if (h) hours += h
    else unknown++
  }
  return { hours: Math.round(hours), unknown }
}

/** A run's day as the form shows it (YYYY-MM-DD), or ''. Pure. */
export const dayOf = (date: string | null) => (date ? date.slice(0, 10) : '')

/** The CSV export: one row per game in a list, one per playthrough. Pure. */
export function toCsv(data: Pick<MyGames, 'entries' | 'runs' | 'games'>): string {
  const cell = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v)
    // Quotes around anything with a separator; a leading = + - @ can't start a formula.
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s
    return /[",\n\r;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
  }
  const rows: unknown[][] = [
    ['game', 'list', 'platform', 'format', 'outcome', 'run', 'year', 'date', 'hours', 'dlc', 'dlc hours', 'rating', 'review', 'spoilers'],
  ]
  const name = (id: string) => data.games[id]?.name ?? id
  for (const e of data.entries)
    if (e.status !== 'finished' && e.status !== 'abandoned')
      rows.push([name(e.game), e.status, e.platform, e.format, '', '', '', '', '', '', '', '', '', ''])
  for (const r of data.runs)
    rows.push([
      name(r.game),
      'history',
      r.platform,
      r.format,
      r.outcome,
      r.kind,
      r.year,
      dayOf(r.date),
      r.hours,
      r.withDlc ? 'yes' : '',
      r.dlcHours,
      r.rating,
      r.review,
      r.spoilers ? 'yes' : '',
    ])
  return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'
}

/** The order of Prochains after moving one game up or down. Pure. */
export function moveInList(ids: string[], id: string, by: -1 | 1): string[] {
  const i = ids.indexOf(id)
  const j = i + by
  if (i < 0 || j < 0 || j >= ids.length) return ids
  const out = [...ids]
  ;[out[i], out[j]] = [out[j], out[i]]
  return out
}

// ─── Readers' profiles (game lists V3, 2026-12-17; CMS lib/reader-social.ts) ──

export interface ReaderCard {
  handle: string
  name: string
  role: string
}

/** A playthrough on someone's profile: no rating when they keep ratings to themselves. */
export type ProfileRun = Omit<MyRun, 'rating' | 'review'> & { rating: number | null; review: string | null }

export interface ReaderProfilePage {
  reader: ReaderCard & { since: string | null }
  me: boolean
  following: boolean
  followedBy: boolean
  friends: boolean
  counts: { followers: number; following: number }
  /** The owner only. */
  visibility: ListVisibility | null
  /** null: hidden from this viewer. */
  current: MyEntry[] | null
  upcoming: MyEntry[] | null
  history: ProfileRun[] | null
  /** Whether ratings and reviews show. */
  reviews: boolean
  /** The blocks kept from this viewer, and from whom. */
  locked: Partial<Record<VisibilityBlock, Visibility>>
  games: Record<string, MyGame>
  years: number[]
}

export interface YearStats {
  year: number
  finished: number
  dropped: number
  hours: number
  avgRating: number | null
  top: Array<{ game: string; rating: number }>
  reviews: number | null
  platform: { slug: string; hours: number } | null
  longest: { game: string; hours: number } | null
  finishedGames: Array<{ game: string; rating: number | null; withDlc: boolean }>
  months: number[]
  bestMonth: number | null
}

export interface YearPage {
  reader: ReaderCard & { since: string | null }
  me: boolean
  years: number[]
  ratings: boolean
  stats: YearStats
  games: Record<string, MyGame>
}

export interface FollowPerson extends ReaderCard {
  friend: boolean
}

export interface SimilarReader extends ReaderCard {
  shared: number
  sample: string[]
  following: boolean
}

/** A profile's entries of a block, in the page's order (Prochains by rank). Pure, tested. */
export function profileEntries(entries: MyEntry[] | null, statuses: EntryStatus[]): MyEntry[] {
  return (entries ?? [])
    .filter((e) => statuses.includes(e.status))
    .sort(
      (a, b) =>
        statuses.indexOf(a.status) - statuses.indexOf(b.status) ||
        (a.position ?? 1e9) - (b.position ?? 1e9) ||
        b.updatedAt.localeCompare(a.updatedAt)
    )
}
