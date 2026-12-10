// ─── Game achievements in Akavish's look (2026-12-10) ────────────────────────
// The list comes from Steam (CMS lib/game-details.ts: names in English and
// French, icons, hidden ones, the share of Steam players who unlocked each).
// PlayStation and Xbox have no official API: never shown as theirs. Each
// achievement gets an Akavish tier from its rarity among Steam players. Pure.

export type Tier = 'bronze' | 'silver' | 'gold' | 'diamond'
export const TIERS: Tier[] = ['bronze', 'silver', 'gold', 'diamond']

export interface RawAchievement {
  id: string
  name: string
  nameFr?: string
  description?: string
  descriptionFr?: string
  hidden?: boolean
  icon?: string
  percent?: number | null
}

export interface ShownAchievement {
  id: string
  name: string
  description?: string
  hidden: boolean
  icon?: string
  percent: number | null
  tier: Tier | null
}

/** Over 50 % of players bronze, 20-50 silver, 5-20 gold, under 5 diamond; none without a share. */
export function tierOf(percent: number | null | undefined): Tier | null {
  if (typeof percent !== 'number' || !Number.isFinite(percent)) return null
  if (percent < 5) return 'diamond'
  if (percent < 20) return 'gold'
  if (percent < 50) return 'silver'
  return 'bronze'
}

/** In the page's language (the English when Steam has no French), most unlocked first. */
export function shownAchievements(items: RawAchievement[], locale: string): ShownAchievement[] {
  const fr = locale === 'fr'
  return items
    .map((a) => ({
      id: a.id,
      name: (fr && a.nameFr) || a.name,
      ...((fr && a.descriptionFr) || a.description ? { description: (fr && a.descriptionFr) || a.description } : {}),
      hidden: a.hidden === true,
      ...(a.icon ? { icon: a.icon } : {}),
      percent: typeof a.percent === 'number' ? a.percent : null,
      tier: tierOf(a.percent),
    }))
    .sort((a, b) => (b.percent ?? -1) - (a.percent ?? -1))
}

export interface AchievementSummary {
  count: number
  tiers: Record<Tier, number>
  /** The three rarest with a share (hidden ones too: the page veils them). */
  rarest: ShownAchievement[]
}

export function summarize(items: RawAchievement[], locale: string): AchievementSummary | null {
  if (!items.length) return null
  const shown = shownAchievements(items, locale)
  const tiers = { bronze: 0, silver: 0, gold: 0, diamond: 0 }
  for (const a of shown) if (a.tier) tiers[a.tier]++
  const rarest = shown
    .filter((a) => a.percent !== null)
    .sort((a, b) => a.percent! - b.percent!)
    .slice(0, 3)
  return { count: items.length, tiers, rarest }
}
