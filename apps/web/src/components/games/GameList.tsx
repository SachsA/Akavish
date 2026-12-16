'use client'

// The reader's game list (/account/game-list): the present (En cours,
// Prochains), the future (Backlog, Envies), the past (Historique, year by
// year). A search adds any game: ours first, then IGDB's ("not on Akavish
// yet": adding it creates its page). Each game opens the same dialog as the
// button on its page (list, platform, format, playthroughs). Every change
// reloads the list from the CMS: simple, and always what is saved.

import Image from 'next/image'
import { useEffect, useId, useRef, useState } from 'react'
import Link from '../LocaleLink'
import { useI18n } from '../I18nProvider'
import { platformShort, type PlatformInfo } from '@/lib/platforms'
import {
  entriesOf,
  historyByYear,
  LIST_STATUSES,
  moveInList,
  TABS,
  timeToFinish,
  VISIBILITIES,
  VISIBILITY_BLOCKS,
  type ListStatus,
  type ListVisibility,
  type MyEntry,
  type MyGames,
  type MyRun,
  type SearchHit,
  type Tab,
} from '@/lib/my-games'
import { ListDialog } from './AddToList'
import { field, label, linkButton, secondary, useListApi } from './shared'

export function GameList({ initial, platforms }: { initial: MyGames; platforms: PlatformInfo[] }) {
  const { t } = useI18n()
  const ask = useListApi()
  const [data, setData] = useState(initial)
  const [tab, setTab] = useState<Tab>(() => {
    const first = TABS.find((x) =>
      x === 'history' ? initial.runs.length : initial.entries.some((e) => e.status === x)
    )
    return first ?? 'backlog'
  })
  const [editing, setEditing] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const reload = async () => setData(await ask<MyGames>('/api/my-games'))

  async function act(fn: () => Promise<unknown>) {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await fn()
      await reload()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const count = (x: Tab) =>
    x === 'history' ? new Set(data.runs.map((r) => r.game)).size : data.entries.filter((e) => e.status === x).length

  const editingEntry = editing ? (data.entries.find((e) => e.game === editing) ?? null) : null
  const editingGame = editing ? data.games[editing] : undefined

  return (
    <div>
      <GameSearch tab={tab} onAdded={reload} />

      <div role="tablist" aria-label={t.gameList.title} className="mt-8 flex flex-wrap gap-1 border-b border-zinc-800">
        {TABS.map((x) => (
          <button
            key={x}
            type="button"
            role="tab"
            aria-selected={tab === x}
            onClick={() => setTab(x)}
            className={`px-3 py-2 text-sm font-semibold border-b-2 -mb-px ${tab === x ? 'border-emerald-500 text-white' : 'border-transparent text-zinc-400 hover:text-white'}`}
          >
            {t.gameList.tabs[x]}
            <span className="ml-1.5 text-xs text-zinc-500">{count(x)}</span>
          </button>
        ))}
      </div>

      {error && (
        <p role="status" className="mt-4 text-sm text-danger">
          {error}
        </p>
      )}

      <div role="tabpanel" className="mt-6">
        {tab === 'history' ? (
          <History data={data} platforms={platforms} onEdit={setEditing} />
        ) : (
          <EntryList
            tab={tab}
            data={data}
            platforms={platforms}
            busy={busy}
            onEdit={setEditing}
            onMove={(game, status) =>
              act(() => ask('/api/my-games', { method: 'POST', body: { gameId: game, status } }))
            }
            onOrder={(ids) => act(() => ask('/api/my-games/order', { method: 'POST', body: { games: ids } }))}
          />
        )}
      </div>

      <Visibility initial={data.visibility} />

      <p className="mt-8">
        <a
          href="/api/my-games/export"
          download
          className="text-sm text-emerald-400 underline underline-offset-2 hover:text-emerald-300"
        >
          {t.gameList.export}
        </a>
      </p>

      {editing && editingGame && (
        <ListDialog
          gameId={editing}
          gameName={editingGame.name}
          state={{ entry: editingEntry, runs: data.runs.filter((r) => r.game === editing) }}
          setState={() => void reload().catch(() => {})}
          released={true}
          gamePlatforms={editingGame.platforms}
          platforms={platforms}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}

function Cover({ src }: { src?: string }) {
  return (
    <span className="relative block w-24 shrink-0 aspect-video rounded bg-zinc-800 overflow-hidden">
      {src && <Image src={src} alt="" fill sizes="96px" className="object-cover" />}
    </span>
  )
}

function EntryList({
  tab,
  data,
  platforms,
  busy,
  onEdit,
  onMove,
  onOrder,
}: {
  tab: Exclude<Tab, 'history'>
  data: MyGames
  platforms: PlatformInfo[]
  busy: boolean
  onEdit: (game: string) => void
  onMove: (game: string, status: ListStatus) => void
  onOrder: (ids: string[]) => void
}) {
  const { t } = useI18n()
  const list = entriesOf(data.entries, tab)
  if (!list.length) return <p className="text-zinc-400">{t.gameList.empty[tab]}</p>
  const ids = list.map((e) => e.game)
  const total = tab === 'next' || tab === 'backlog' || tab === 'playing' ? timeToFinish(ids, data.games) : null
  return (
    <>
      {total && total.hours > 0 && (
        <p className="mb-4 text-sm text-zinc-400">{t.gameList.timeToFinish(total.hours, total.unknown)}</p>
      )}
      <ul className="divide-y divide-zinc-800">
        {list.map((e, i) => (
          <EntryRow
            key={e.game}
            entry={e}
            data={data}
            platforms={platforms}
            busy={busy}
            onEdit={onEdit}
            onMove={onMove}
            order={
              tab === 'next'
                ? {
                    up: i > 0 ? () => onOrder(moveInList(ids, e.game, -1)) : undefined,
                    down: i < ids.length - 1 ? () => onOrder(moveInList(ids, e.game, 1)) : undefined,
                    rank: i + 1,
                  }
                : undefined
            }
          />
        ))}
      </ul>
    </>
  )
}

function EntryRow({
  entry,
  data,
  platforms,
  busy,
  onEdit,
  onMove,
  order,
}: {
  entry: MyEntry
  data: MyGames
  platforms: PlatformInfo[]
  busy: boolean
  onEdit: (game: string) => void
  onMove: (game: string, status: ListStatus) => void
  order?: { up?: () => void; down?: () => void; rank: number }
}) {
  const { t } = useI18n()
  const id = useId()
  const g = data.games[entry.game]
  if (!g) return null
  const runs = data.runs.filter((r) => r.game === entry.game).length
  const details = [
    entry.platform ? platformShort(entry.platform, platforms) : null,
    entry.format ? t.gameList.formats[entry.format] : null,
    g.timeToBeat?.main ? t.gameList.hoursValue(g.timeToBeat.main) : null,
    runs ? t.gameList.runs(runs) : null,
  ].filter(Boolean)
  return (
    <li className="flex flex-wrap items-center gap-3 py-3">
      {order && <span className="w-5 text-right text-sm font-bold text-zinc-500">{order.rank}</span>}
      <Cover src={g.cover} />
      <div className="min-w-0 flex-1">
        <Link href={`/game/${g.slug}`} className="font-semibold text-zinc-100 hover:text-emerald-400 line-clamp-1">
          {g.name}
        </Link>
        {details.length > 0 && <p className="text-xs text-zinc-400">{details.join(' · ')}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-2 ml-auto">
        {order && (
          <>
            <button
              type="button"
              className={linkButton}
              onClick={order.up}
              disabled={busy || !order.up}
              aria-label={t.gameList.moveUp}
            >
              ↑
            </button>
            <button
              type="button"
              className={linkButton}
              onClick={order.down}
              disabled={busy || !order.down}
              aria-label={t.gameList.moveDown}
            >
              ↓
            </button>
          </>
        )}
        <label htmlFor={`${id}-move`} className="sr-only">
          {t.gameList.moveTo}
        </label>
        <select
          id={`${id}-move`}
          className="rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-sm text-zinc-100 focus:border-emerald-600 focus:outline-none"
          value={entry.status}
          disabled={busy}
          onChange={(e) => onMove(entry.game, e.target.value as ListStatus)}
        >
          {LIST_STATUSES.map((s) => (
            <option key={s} value={s}>
              {t.gameList.statuses[s]}
            </option>
          ))}
        </select>
        <button type="button" className={secondary} onClick={() => onEdit(entry.game)} disabled={busy}>
          {t.gameList.editRun}
        </button>
      </div>
    </li>
  )
}

function History({
  data,
  platforms,
  onEdit,
}: {
  data: MyGames
  platforms: PlatformInfo[]
  onEdit: (game: string) => void
}) {
  const { t } = useI18n()
  const years = historyByYear(data.runs)
  if (!years.length) return <p className="text-zinc-400">{t.gameList.empty.history}</p>
  return (
    <div className="space-y-10">
      {years.map((y) => (
        <section key={y.year}>
          <h2 className="flex items-baseline gap-3 mb-3">
            <span className="text-2xl font-black text-white">{y.year}</span>
            <span className="text-sm text-zinc-400">
              {t.gameList.yearHours(new Set(y.runs.map((r) => r.game)).size, y.hours)}
            </span>
          </h2>
          <ul className="divide-y divide-zinc-800">
            {y.runs.map((r) => (
              <RunRow key={r.id} run={r} data={data} platforms={platforms} onEdit={onEdit} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

function RunRow({
  run,
  data,
  platforms,
  onEdit,
}: {
  run: MyRun
  data: MyGames
  platforms: PlatformInfo[]
  onEdit: (game: string) => void
}) {
  const { t } = useI18n()
  const g = data.games[run.game]
  if (!g) return null
  const details = [
    run.kind ? t.gameList.kinds[run.kind] : null,
    platformShort(run.platform, platforms),
    t.gameList.formats[run.format],
    t.gameList.hoursValue(run.hours),
  ].filter(Boolean)
  return (
    <li className="flex gap-3 py-3">
      <Cover src={g.cover} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <Link href={`/game/${g.slug}`} className="font-semibold text-zinc-100 hover:text-emerald-400">
            {g.name}
          </Link>
          <span
            className={`text-xs font-semibold ${run.outcome === 'finished' ? 'text-emerald-400' : 'text-zinc-400'}`}
          >
            {t.gameList.outcomes[run.outcome]}
          </span>
          <span className="text-sm font-bold text-white">{t.gameList.ratingOf(run.rating)}</span>
        </div>
        <p className="text-xs text-zinc-400">{details.join(' · ')}</p>
        {run.review &&
          (run.spoilers ? (
            <details className="mt-1 text-sm text-zinc-300">
              <summary className="cursor-pointer text-xs text-zinc-400">{t.gameList.showReview}</summary>
              <p className="mt-1 whitespace-pre-line">{run.review}</p>
            </details>
          ) : (
            <p className="mt-1 text-sm text-zinc-300 whitespace-pre-line line-clamp-4">{run.review}</p>
          ))}
      </div>
      <button type="button" className={`${linkButton} self-start`} onClick={() => onEdit(run.game)}>
        {t.gameList.editRun}
      </button>
    </li>
  )
}

/** Any game: ours first, then IGDB's we don't have (adding one creates its page). */
function GameSearch({ tab, onAdded }: { tab: Tab; onAdded: () => Promise<void> }) {
  const { t } = useI18n()
  const ask = useListApi()
  const id = useId()
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<{ ours: SearchHit[]; igdb: SearchHit[] } | null>(null)
  const [pending, setPending] = useState<string | null>(null)
  const [added, setAdded] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const seq = useRef(0)
  // Added to the tab the reader is on; from the history, to the backlog.
  const status: ListStatus = tab === 'history' ? 'backlog' : tab

  useEffect(() => {
    const query = q.trim()
    if (query.length < 2) return
    const mine = ++seq.current
    const timer = setTimeout(() => {
      ask<{ ours: SearchHit[]; igdb: SearchHit[] }>(`/api/my-games/search?q=${encodeURIComponent(query)}`)
        .then((r) => mine === seq.current && setHits(r))
        .catch((err) => mine === seq.current && setError((err as Error).message))
    }, 350)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  async function add(hit: SearchHit) {
    const key = hit.gameId ? `g${hit.gameId}` : `i${hit.igdbId}`
    if (pending) return
    setPending(key)
    setError(null)
    try {
      let gameId = hit.gameId ? String(hit.gameId) : null
      if (!gameId) {
        const made = await ask<{ gameId: string }>('/api/my-games/create', {
          method: 'POST',
          body: { igdbId: hit.igdbId },
        })
        gameId = made.gameId
      }
      await ask('/api/my-games', { method: 'POST', body: { gameId, status } })
      setAdded((s) => new Set(s).add(key))
      await onAdded()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setPending(null)
    }
  }

  const row = (hit: SearchHit) => {
    const key = hit.gameId ? `g${hit.gameId}` : `i${hit.igdbId}`
    return (
      <li key={key} className="flex items-center gap-3 py-2">
        <span className="min-w-0 flex-1">
          <span className="text-sm text-zinc-100">{hit.name}</span>
          {(hit.year || hit.platforms.length > 0) && (
            <span className="ml-2 text-xs text-zinc-500">
              {[hit.year, hit.platforms.slice(0, 4).join(', ')].filter(Boolean).join(' · ')}
            </span>
          )}
        </span>
        {added.has(key) ? (
          <span className="text-xs text-emerald-400">{t.gameList.search.added}</span>
        ) : (
          <button type="button" className={secondary} onClick={() => add(hit)} disabled={pending !== null}>
            {pending === key
              ? hit.gameId
                ? t.gameList.saving
                : t.gameList.search.creating
              : t.gameList.search.addTo(t.gameList.statuses[status])}
          </button>
        )}
      </li>
    )
  }

  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-4">
      <label htmlFor={`${id}-q`} className={label}>
        {t.gameList.search.label}
      </label>
      <input
        id={`${id}-q`}
        type="search"
        className={field}
        placeholder={t.gameList.search.placeholder}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        autoComplete="off"
      />
      {error && (
        <p role="status" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
      {hits && q.trim().length >= 2 && (
        <div className="mt-3 space-y-3" aria-live="polite">
          {hits.ours.length === 0 && hits.igdb.length === 0 && (
            <p className="text-sm text-zinc-400">{t.gameList.search.none}</p>
          )}
          {hits.ours.length > 0 && (
            <div>
              <h3 className="text-xs uppercase tracking-widest text-zinc-500 font-bold">{t.gameList.search.ours}</h3>
              <ul className="divide-y divide-zinc-800">{hits.ours.map(row)}</ul>
            </div>
          )}
          {hits.igdb.length > 0 && (
            <div>
              <h3 className="text-xs uppercase tracking-widest text-zinc-500 font-bold">
                {t.gameList.search.igdb}{' '}
                <span className="normal-case tracking-normal font-normal">· {t.gameList.search.igdbHint}</span>
              </h3>
              <ul className="divide-y divide-zinc-800">{hits.igdb.map(row)}</ul>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/** Who will see each part once profiles are public (saved at once). */
function Visibility({ initial }: { initial: ListVisibility }) {
  const { t } = useI18n()
  const ask = useListApi()
  const id = useId()
  const [v, setV] = useState(initial)
  const [error, setError] = useState<string | null>(null)
  async function change(block: keyof ListVisibility, value: ListVisibility[keyof ListVisibility]) {
    const before = v
    setV({ ...v, [block]: value })
    setError(null)
    try {
      setV(
        (
          await ask<{ visibility: ListVisibility }>('/api/my-games/visibility', {
            method: 'POST',
            body: { visibility: { [block]: value } },
          })
        ).visibility
      )
    } catch (err) {
      setV(before)
      setError((err as Error).message)
    }
  }
  return (
    <section className="mt-12 rounded-lg border border-zinc-800 p-4">
      <h2 className="text-base font-bold text-white">{t.gameList.visibility.title}</h2>
      <p className="mt-1 mb-4 text-xs text-zinc-400">{t.gameList.visibility.note}</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {VISIBILITY_BLOCKS.map((b) => (
          <div key={b}>
            <label htmlFor={`${id}-${b}`} className={label}>
              {t.gameList.visibility.blocks[b]}
            </label>
            <select
              id={`${id}-${b}`}
              className={field}
              value={v[b]}
              onChange={(e) => change(b, e.target.value as ListVisibility[typeof b])}
            >
              {VISIBILITIES.map((x) => (
                <option key={x} value={x}>
                  {t.gameList.visibility.values[x]}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
      {error && (
        <p role="status" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
    </section>
  )
}
