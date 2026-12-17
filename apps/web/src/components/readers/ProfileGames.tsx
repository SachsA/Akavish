// The games on a reader's profile (/u/<handle>), read only: their lists and
// their playthroughs year by year, as much as they show to this viewer.
// Server component (the texts come from the page).

import Image from 'next/image'
import Link from '../LocaleLink'
import type { Messages } from '@/lib/i18n/messages'
import { platformShort, type PlatformInfo } from '@/lib/platforms'
import { historyByYear, type MyEntry, type MyGame, type MyRun, type ProfileRun } from '@/lib/my-games'

const SHOWN = 48

function Cover({ src }: { src?: string }) {
  return (
    <span className="relative block w-20 shrink-0 aspect-video rounded bg-zinc-800 overflow-hidden">
      {src && <Image src={src} alt="" fill sizes="80px" className="object-cover" />}
    </span>
  )
}

export function ProfileEntries({
  entries,
  games,
  platforms,
  t,
}: {
  entries: MyEntry[]
  games: Record<string, MyGame>
  platforms: PlatformInfo[]
  t: Messages
}) {
  if (!entries.length) return <p className="text-zinc-400">{t.readers.empty}</p>
  const shown = entries.slice(0, SHOWN)
  return (
    <>
      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 divide-y divide-zinc-800 sm:divide-y-0">
        {shown.map((e) => {
          const g = games[e.game]
          if (!g) return null
          const details = [
            t.gameList.statuses[e.status],
            e.platform ? platformShort(e.platform, platforms) : null,
            g.timeToBeat?.main ? t.gameList.hoursValue(g.timeToBeat.main) : null,
          ].filter(Boolean)
          return (
            <li key={e.game} className="flex items-center gap-3 py-2.5">
              <Cover src={g.cover} />
              <div className="min-w-0">
                <Link
                  href={`/game/${g.slug}`}
                  className="font-semibold text-zinc-100 hover:text-emerald-400 line-clamp-1"
                >
                  {g.name}
                </Link>
                <p className="text-xs text-zinc-400">{details.join(' · ')}</p>
              </div>
            </li>
          )
        })}
      </ul>
      {entries.length > SHOWN && <p className="mt-3 text-sm text-zinc-400">{t.readers.more(entries.length - SHOWN)}</p>}
    </>
  )
}

export function ProfileHistory({
  runs,
  games,
  platforms,
  ratings,
  t,
}: {
  runs: ProfileRun[]
  games: Record<string, MyGame>
  platforms: PlatformInfo[]
  ratings: boolean
  t: Messages
}) {
  if (!runs.length) return <p className="text-zinc-400">{t.readers.empty}</p>
  // historyByYear only reads the year, the date and the hours.
  const years = historyByYear(runs as unknown as MyRun[]) as unknown as Array<{
    year: number
    runs: ProfileRun[]
    hours: number
  }>
  return (
    <div className="space-y-8">
      {years.map((y) => (
        <section key={y.year}>
          <h3 className="flex items-baseline gap-3 mb-2">
            <span className="text-xl font-black text-white">{y.year}</span>
            <span className="text-sm text-zinc-400">
              {t.gameList.yearHours(new Set(y.runs.map((r) => r.game)).size, y.hours)}
            </span>
          </h3>
          <ul className="divide-y divide-zinc-800">
            {y.runs.map((r) => {
              const g = games[r.game]
              if (!g) return null
              const details = [
                t.gameList.outcomes[r.outcome],
                r.kind ? t.gameList.kinds[r.kind] : null,
                platformShort(r.platform, platforms),
                t.gameList.hoursValue(r.hours),
                r.withDlc && r.dlcHours ? t.gameList.dlcRun(t.gameList.hoursValue(r.dlcHours)) : null,
              ].filter(Boolean)
              return (
                <li key={r.id} className="flex gap-3 py-3">
                  <Cover src={g.cover} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-3">
                      <Link href={`/game/${g.slug}`} className="font-semibold text-zinc-100 hover:text-emerald-400">
                        {g.name}
                      </Link>
                      {ratings && r.rating != null && (
                        <span className="text-sm font-bold text-white">{t.gameList.ratingOf(r.rating)}</span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-400">{details.join(' · ')}</p>
                    {ratings && r.review && (
                      <Review text={r.review} spoilers={r.spoilers} label={t.gameList.showReview} />
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}

function Review({ text, spoilers, label }: { text: string; spoilers: boolean; label: string }) {
  if (spoilers)
    return (
      <details className="mt-1 text-sm text-zinc-300">
        <summary className="cursor-pointer text-xs text-zinc-400 hover:text-white">{label}</summary>
        <p className="mt-1 whitespace-pre-line">{text}</p>
      </details>
    )
  return <p className="mt-1 text-sm text-zinc-300 whitespace-pre-line line-clamp-6">{text}</p>
}
