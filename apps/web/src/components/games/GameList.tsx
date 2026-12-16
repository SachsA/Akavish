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
  isListTab,
  isReleased,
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
  type RunOutcome,
  type SearchHit,
  type Tab,
} from '@/lib/my-games'
import { ListDialog } from './AddToList'
import { field, label, linkButton, Modal, secondary, useListApi } from './shared'
import { RunForm } from './RunForm'

export function GameList({ initial, platforms }: { initial: MyGames; platforms: PlatformInfo[] }) {
  const { t } = useI18n()
  const ask = useListApi()
  const [data, setData] = useState(initial)
  const [tab, setTab] = useState<Tab>(() => {
    const first = TABS.find((x) =>
      isListTab(x) ? initial.entries.some((e) => e.status === x) : initial.runs.some((r) => r.outcome === x)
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
    isListTab(x)
      ? data.entries.filter((e) => e.status === x).length
      : new Set(data.runs.filter((r) => r.outcome === x).map((r) => r.game)).size

  const editingEntry = editing ? (data.entries.find((e) => e.game === editing) ?? null) : null
  const editingGame = editing ? data.games[editing] : undefined

  return (
    <div>
      <GameSearch tab={tab} platforms={platforms} onAdded={reload} />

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
        {!isListTab(tab) ? (
          <History
            outcome={tab}
            data={data}
            platforms={platforms}
            busy={busy}
            onEdit={setEditing}
            onDelete={(run) =>
              act(() => ask(`/api/my-games/runs?run=${run.id}&game=${run.game}`, { method: 'DELETE' }))
            }
          />
        ) : (
          <EntryList
            tab={tab}
            data={data}
            platforms={platforms}
            busy={busy}
            onEdit={setEditing}
            onRemove={(game) =>
              act(() => ask(`/api/my-games?game=${encodeURIComponent(game)}&listOnly=1`, { method: 'DELETE' }))
            }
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
          released={isReleased({ date: editingGame.releaseDate, precision: editingGame.releasePrecision }, new Date())}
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
  onRemove,
  onMove,
  onOrder,
}: {
  tab: ListStatus
  data: MyGames
  platforms: PlatformInfo[]
  busy: boolean
  onEdit: (game: string) => void
  onRemove: (game: string) => void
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
            onRemove={onRemove}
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
  onRemove,
  onMove,
  order,
}: {
  entry: MyEntry
  data: MyGames
  platforms: PlatformInfo[]
  busy: boolean
  onEdit: (game: string) => void
  onRemove: (game: string) => void
  onMove: (game: string, status: ListStatus) => void
  order?: { up?: () => void; down?: () => void; rank: number }
}) {
  const { t } = useI18n()
  const id = useId()
  const g = data.games[entry.game]
  if (!g) return null
  const runs = data.runs.filter((r) => r.game === entry.game).length
  const details = [
    g.parent ? t.gameList.search.dlcOf(g.parent.name) : null,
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
        <RemoveButton
          label={t.gameList.removeFromList(g.name)}
          disabled={busy}
          onClick={() => window.confirm(t.gameList.removeFromListConfirm) && onRemove(entry.game)}
        />
      </div>
    </li>
  )
}

function History({
  outcome,
  data,
  platforms,
  busy,
  onEdit,
  onDelete,
}: {
  outcome: RunOutcome
  data: MyGames
  platforms: PlatformInfo[]
  busy: boolean
  onEdit: (game: string) => void
  onDelete: (run: MyRun) => void
}) {
  const { t } = useI18n()
  const years = historyByYear(data.runs.filter((r) => r.outcome === outcome))
  if (!years.length) return <p className="text-zinc-400">{t.gameList.empty[outcome]}</p>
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
              <RunRow
                key={r.id}
                run={r}
                data={data}
                platforms={platforms}
                busy={busy}
                onEdit={onEdit}
                onDelete={onDelete}
              />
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
  busy,
  onEdit,
  onDelete,
}: {
  run: MyRun
  data: MyGames
  platforms: PlatformInfo[]
  busy: boolean
  onEdit: (game: string) => void
  onDelete: (run: MyRun) => void
}) {
  const { t } = useI18n()
  const g = data.games[run.game]
  if (!g) return null
  const details = [
    run.kind ? t.gameList.kinds[run.kind] : null,
    platformShort(run.platform, platforms),
    t.gameList.formats[run.format],
    t.gameList.hoursValue(run.hours),
    run.withDlc && run.dlcHours ? t.gameList.dlcRun(t.gameList.hoursValue(run.dlcHours)) : null,
  ].filter(Boolean)
  return (
    <li className="flex gap-3 py-3">
      <Cover src={g.cover} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <Link href={`/game/${g.slug}`} className="font-semibold text-zinc-100 hover:text-emerald-400">
            {g.name}
          </Link>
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
      <div className="flex shrink-0 items-start gap-2">
        <button type="button" className={secondary} onClick={() => onEdit(run.game)} disabled={busy}>
          {t.gameList.editRun}
        </button>
        <RemoveButton
          label={t.gameList.deleteRunLabel(g.name)}
          disabled={busy}
          onClick={() => window.confirm(t.gameList.deleteRunConfirm) && onDelete(run)}
        />
      </div>
    </li>
  )
}

/** The small × next to Edit: out of the backlog (a game) or deleted (a playthrough), after a confirm. */
function RemoveButton({ label: text, disabled, onClick }: { label: string; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={text}
      title={text}
      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-zinc-700 text-zinc-400 hover:border-red-500 hover:text-red-400 disabled:opacity-60"
    >
      <svg aria-hidden="true" viewBox="0 0 20 20" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
      </svg>
    </button>
  )
}

/**
 * Any game: ours first, then IGDB's we don't have (adding one creates its
 * page). The list it goes to is picked next to the search (the tab the reader
 * is on by default); Finished or Dropped opens the playthrough form (rating,
 * review) and the game goes in with it. Once added, the search
 * clears and says where it went (2026-12-16, Alex: no scrolling past the
 * results, choose the list).
 */
function GameSearch({ tab, platforms, onAdded }: { tab: Tab; platforms: PlatformInfo[]; onAdded: () => Promise<void> }) {
  const { t } = useI18n()
  const ask = useListApi()
  const id = useId()
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<{ ours: SearchHit[]; igdb: SearchHit[] } | null>(null)
  const [pending, setPending] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [picked, setPicked] = useState<{ tab: Tab; status: Tab } | null>(null)
  // Added as finished or dropped: its playthrough first (rating, review), then it's in.
  const [runFor, setRunFor] = useState<{ gameId: string; name: string; outcome: RunOutcome } | null>(null)
  const seq = useRef(0)
  const input = useRef<HTMLInputElement>(null)
  // The tab's list until the reader picks another one (on this tab). Finished
  // and Dropped too (2026-12-16, Alex): the game goes in with its playthrough.
  const status: Tab = picked && picked.tab === tab ? picked.status : tab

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

  function clear() {
    seq.current++
    setQ('')
    setHits(null)
    setError(null)
  }

  async function add(hit: SearchHit) {
    const key = hit.gameId ? `g${hit.gameId}` : `i${hit.igdbId}`
    if (pending) return
    setPending(key)
    setError(null)
    setDone(null)
    try {
      let gameId = hit.gameId ? String(hit.gameId) : null
      if (!gameId) {
        const made = await ask<{ gameId: string }>('/api/my-games/create', {
          method: 'POST',
          body: { igdbId: hit.igdbId },
        })
        gameId = made.gameId
      }
      if (!isListTab(status)) {
        if (hit.released !== false) {
          setRunFor({ gameId, name: hit.name, outcome: status })
          return
        }
        // Not out yet: no playthrough, it goes to the wishlist (2026-12-16).
        await ask('/api/my-games', { method: 'POST', body: { gameId, status: 'wishlist' } })
        clear()
        setDone(t.gameList.search.notOut(hit.name))
        await onAdded()
        return
      }
      await ask('/api/my-games', { method: 'POST', body: { gameId, status } })
      clear()
      setDone(t.gameList.search.addedTo(hit.name, t.gameList.statuses[status]))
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
          {(hit.year || hit.platforms.length > 0 || hit.parentName) && (
            <span className="ml-2 text-xs text-zinc-500">
              {[
                hit.parentName ? t.gameList.search.dlcOf(hit.parentName) : null,
                hit.year,
                hit.platforms.slice(0, 4).join(', '),
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          )}
        </span>
        <button type="button" className={secondary} onClick={() => add(hit)} disabled={pending !== null}>
          {pending === key ? (hit.gameId ? t.gameList.saving : t.gameList.search.creating) : t.gameList.search.add}
        </button>
      </li>
    )
  }

  const shown = hits && q.trim().length >= 2 ? hits : null
  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-4">
      {/* The list picker as wide as it reads (2026-12-16, Alex: it didn't show you could pick another one). */}
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_16rem] gap-3">
        <div>
          <label htmlFor={`${id}-q`} className={label}>
            {t.gameList.search.label}
          </label>
          <div className="relative">
            <input
              ref={input}
              id={`${id}-q`}
              type="text"
              className={`${field} pr-9`}
              placeholder={t.gameList.search.placeholder}
              value={q}
              onChange={(e) => {
                setQ(e.target.value)
                setDone(null)
              }}
              onKeyDown={(e) => e.key === 'Escape' && clear()}
              autoComplete="off"
            />
            {q && (
              <button
                type="button"
                onClick={() => {
                  clear()
                  input.current?.focus()
                }}
                aria-label={t.gameList.search.clear}
                title={t.gameList.search.clear}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-6 w-6 items-center justify-center rounded text-zinc-400 hover:text-white"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 20 20"
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
                </svg>
              </button>
            )}
          </div>
        </div>
        <div>
          <label htmlFor={`${id}-into`} className="block text-xs font-semibold text-emerald-400 mb-1">
            {t.gameList.search.into}
          </label>
          <select
            id={`${id}-into`}
            className="w-full rounded-md border-2 border-emerald-700 bg-zinc-950 px-3 py-1.5 text-sm font-semibold text-zinc-100 focus:border-emerald-500 focus:outline-none"
            value={status}
            onChange={(e) => setPicked({ tab, status: e.target.value as Tab })}
          >
            {LIST_STATUSES.map((s) => (
              <option key={s} value={s}>
                {t.gameList.statuses[s]}
              </option>
            ))}
            <optgroup label={t.gameList.search.played}>
              {(['finished', 'abandoned'] as const).map((s) => (
                <option key={s} value={s}>
                  {t.gameList.tabs[s]}
                </option>
              ))}
            </optgroup>
          </select>
        </div>
      </div>
      {error && (
        <p role="status" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
      {done && (
        <p role="status" className="mt-2 text-sm text-emerald-400">
          {done}
        </p>
      )}
      {runFor && (
        <Modal title={`${t.gameList.logRun} · ${runFor.name}`} onClose={() => setRunFor(null)}>
          <RunForm
            platforms={platforms}
            defaults={{ outcome: runFor.outcome }}
            onSubmit={async (run) => {
              await ask('/api/my-games/runs', { method: 'POST', body: { gameId: runFor.gameId, run } })
              const label = t.gameList.tabs[runFor.outcome]
              setRunFor(null)
              clear()
              setDone(t.gameList.search.addedTo(runFor.name, label))
              await onAdded()
            }}
            onCancel={() => setRunFor(null)}
          />
        </Modal>
      )}
      {shown && (
        <div className="mt-3 space-y-3" aria-live="polite">
          {shown.ours.length === 0 && shown.igdb.length === 0 && (
            <p className="text-sm text-zinc-400">{t.gameList.search.none}</p>
          )}
          {shown.ours.length > 0 && (
            <div>
              <h3 className="text-xs uppercase tracking-widest text-zinc-500 font-bold">{t.gameList.search.ours}</h3>
              <ul className="divide-y divide-zinc-800">{shown.ours.map(row)}</ul>
            </div>
          )}
          {shown.igdb.length > 0 && (
            <div>
              <h3 className="text-xs uppercase tracking-widest text-zinc-500 font-bold">
                {t.gameList.search.igdb}{' '}
                <span className="normal-case tracking-normal font-normal">· {t.gameList.search.igdbHint}</span>
              </h3>
              <ul className="divide-y divide-zinc-800">{shown.igdb.map(row)}</ul>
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
