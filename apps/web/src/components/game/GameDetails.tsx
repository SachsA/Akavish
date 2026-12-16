// The game page's time to beat and achievements (2026-12-10, CMS
// lib/game-details.ts). Each block only when there's something to show: a
// time to beat once enough players gave theirs (IGDB's and, since 2026-12-16,
// Akavish's finished playthroughs), achievements when the game is on Steam.
import type { AchievementSummary } from '@/lib/achievements'
import { TIERS } from '@/lib/achievements'
import type { Messages } from '@/lib/i18n/messages/en'
import { AchievementItem } from './AchievementItem'
import { AchievementList } from './AchievementList'
import { TierGem } from './TierGem'

/** `ttb`: IGDB's and Akavish players' together (lib/my-games.ts `blendTtb`); `source`: how many of each. */
export function TimeToBeat({
  ttb,
  dlc,
  source,
  t,
}: {
  ttb: { main: number | null; extras: number | null; complete: number | null }
  /** Akavish players' finished runs with the DLC: their hours with them (2026-12-16). */
  dlc?: number | null
  source: { igdb: number; ours: number }
  t: Messages
}) {
  const rows: Array<[string, number | null]> = [
    [t.game.ttbMain, ttb.main],
    [t.game.ttbExtras, ttb.extras],
    [t.game.ttbComplete, ttb.complete],
    ...(dlc ? ([[t.game.ttbDlc, Math.round(dlc * 2) / 2]] as Array<[string, number]>) : []),
  ]
  return (
    <section className="rounded-lg border border-zinc-800 bg-zinc-900 p-5">
      <h2 className="text-xs uppercase tracking-widest text-zinc-400 mb-4 font-bold">{t.game.timeToBeat}</h2>
      <dl className={`grid gap-3 ${rows.length > 3 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'}`}>
        {rows.map(([label, h]) => (
          <div key={label}>
            <dt className="text-xs text-zinc-400">{label}</dt>
            <dd className="text-2xl font-black text-white">{h ? t.game.hours(h) : '–'}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-xs text-zinc-500">{t.game.ttbSource(source.igdb, source.ours)}</p>
    </section>
  )
}

export function Achievements({
  summary,
  gameId,
  slug,
  t,
}: {
  summary: AchievementSummary
  gameId: string
  slug: string
  t: Messages
}) {
  return (
    <section className="rounded-lg border border-zinc-800 bg-zinc-900 p-5">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xs uppercase tracking-widest text-zinc-400 font-bold">{t.game.achievements}</h2>
        <span className="text-sm text-zinc-300">{t.game.achievementCount(summary.count)}</span>
      </div>
      <ul className="flex flex-wrap gap-4" title={t.game.tierHelp}>
        {TIERS.map((tier) => (
          <li key={tier} className="flex items-center gap-1.5 text-sm text-zinc-300">
            <TierGem tier={tier} label={t.game.tiers[tier]} className="h-5 w-5" />
            <span className="font-bold text-white">{summary.tiers[tier]}</span>
            <span className="text-zinc-400">{t.game.tiers[tier]}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-zinc-500">{t.game.tierHelp}</p>
      {summary.rarest.length > 0 && (
        <>
          <h3 className="mt-5 text-xs uppercase tracking-widest text-zinc-400 font-bold">{t.game.rarest}</h3>
          <ul className="divide-y divide-zinc-800">
            {summary.rarest.map((a) => (
              <AchievementItem key={a.id} a={a} />
            ))}
          </ul>
        </>
      )}
      {summary.count > summary.rarest.length && <AchievementList gameId={gameId} slug={slug} count={summary.count} />}
      <p className="mt-4 text-xs text-zinc-500">{t.game.achievementsSource}</p>
    </section>
  )
}
