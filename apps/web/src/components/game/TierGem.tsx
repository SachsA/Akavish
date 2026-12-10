// An achievement's Akavish tier (lib/achievements.ts): a small gem in the
// tier's colour. Our own look, never PlayStation's or Xbox's.
import type { Tier } from '@/lib/achievements'

export const TIER_COLOR: Record<Tier, string> = {
  bronze: 'text-amber-600',
  silver: 'text-zinc-300',
  gold: 'text-yellow-400',
  diamond: 'text-cyan-300',
}

export function TierGem({ tier, label, className = 'h-4 w-4' }: { tier: Tier; label: string; className?: string }) {
  return (
    <svg viewBox="0 0 16 16" role="img" aria-label={label} className={`${TIER_COLOR[tier]} ${className} shrink-0`}>
      <title>{label}</title>
      <path d="M4 1.5h8l3 4-7 9-7-9z" fill="currentColor" opacity="0.9" />
      <path d="M1 5.5h14M6 1.5l2 13 2-13" fill="none" stroke="black" strokeOpacity="0.35" strokeWidth="0.8" />
    </svg>
  )
}
