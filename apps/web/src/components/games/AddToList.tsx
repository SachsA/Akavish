'use client'

// "Add to my list" on a game page: the game goes to one of the reader's
// lists (Envies by default before it's out, else the backlog), with its
// platform and format if they like; a finished or dropped playthrough is
// logged from here too. The page is cached for everyone, so where this
// reader has it is asked once loaded (like FollowButton). Signed out, it
// opens Clerk's sign-in.

import { SignInButton, useAuth } from '@clerk/nextjs'
import { useEffect, useId, useState } from 'react'
import Link from '../LocaleLink'
import { useI18n } from '../I18nProvider'
import type { PlatformInfo } from '@/lib/platforms'
import { platformShort } from '@/lib/platforms'
import {
  defaultStatus,
  isReleased,
  LIST_STATUSES,
  type Format,
  type ListStatus,
  type MyEntry,
  type MyRun,
  type RunInput,
} from '@/lib/my-games'
import { RunForm } from './RunForm'
import { field, FormatSelect, label, linkButton, Modal, PlatformSelect, primary, useListApi } from './shared'

const base =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-sm font-medium transition-colors disabled:opacity-60'
const idle = 'border-zinc-800 text-zinc-300 hover:text-white hover:border-zinc-700'
const on = 'border-emerald-700 text-emerald-400 hover:border-emerald-500'

export type State = { entry: MyEntry | null; runs: MyRun[] }

export function AddToList({
  gameId,
  gameName,
  firstRelease,
  gamePlatforms,
  platforms,
}: {
  gameId: string
  gameName: string
  firstRelease?: { date?: string | null; precision?: string | null }
  gamePlatforms: string[]
  platforms: PlatformInfo[]
}) {
  const { t } = useI18n()
  const { isLoaded, isSignedIn } = useAuth()
  const ask = useListApi()
  const [state, setState] = useState<State | null>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!isSignedIn) return
    let cancelled = false
    ask<State>(`/api/my-games/one?game=${encodeURIComponent(gameId)}`)
      .then((d) => !cancelled && setState(d))
      .catch(() => !cancelled && setState({ entry: null, runs: [] }))
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSignedIn, gameId])

  if (!isLoaded || !isSignedIn) {
    const button = (
      <button type="button" className={`${base} ${idle}`} disabled={!isLoaded}>
        <PlusIcon />
        {t.gameList.add}
      </button>
    )
    return isLoaded ? <SignInButton mode="modal">{button}</SignInButton> : button
  }

  const entry = state?.entry ?? null
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={state === null}
        className={`${base} ${entry ? on : idle}`}
      >
        {entry ? <CheckIcon /> : <PlusIcon />}
        {entry ? t.gameList.inList(t.gameList.statuses[entry.status]) : t.gameList.add}
      </button>
      {open && state && (
        <ListDialog
          gameId={gameId}
          gameName={gameName}
          state={state}
          setState={setState}
          released={isReleased(firstRelease, new Date())}
          gamePlatforms={gamePlatforms}
          platforms={platforms}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  )
}

export function ListDialog({
  gameId,
  gameName,
  state,
  setState,
  released,
  gamePlatforms,
  platforms,
  onClose,
}: {
  gameId: string
  gameName: string
  state: State
  setState: (s: State) => void
  released: boolean
  gamePlatforms: string[]
  platforms: PlatformInfo[]
  onClose: () => void
}) {
  const { t } = useI18n()
  const ask = useListApi()
  const id = useId()
  const entry = state.entry
  const inHistory = entry?.status === 'finished' || entry?.status === 'abandoned'
  const [status, setStatus] = useState<ListStatus | ''>(
    entry && !inHistory ? (entry.status as ListStatus) : entry ? '' : defaultStatus(released)
  )
  const [platform, setPlatform] = useState(entry?.platform ?? (gamePlatforms.length === 1 ? gamePlatforms[0] : ''))
  const [format, setFormat] = useState<Format | ''>(entry?.format ?? '')
  const [runForm, setRunForm] = useState<MyRun | 'new' | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  /** Runs a change; true when it worked (the error is shown otherwise). */
  async function act(fn: () => Promise<State | null>): Promise<boolean> {
    if (busy) return false
    setBusy(true)
    setError(null)
    try {
      const next = await fn()
      if (next) setState(next)
      return true
    } catch (err) {
      setError((err as Error).message)
      return false
    } finally {
      setBusy(false)
    }
  }

  const save = () =>
    act(() =>
      ask<State>('/api/my-games', {
        method: 'POST',
        body: { gameId, status, platform: platform || null, format: format || null },
      })
    ).then((ok) => ok && onClose())

  async function saveRun(run: RunInput) {
    const next = await ask<State>('/api/my-games/runs', {
      method: runForm === 'new' ? 'POST' : 'PATCH',
      body: { gameId, run, ...(runForm && runForm !== 'new' ? { runId: runForm.id } : {}) },
    })
    setState(next)
    setRunForm(null)
  }

  if (runForm)
    return (
      <Modal title={`${t.gameList.logRun} · ${gameName}`} onClose={() => setRunForm(null)}>
        <RunForm
          initial={runForm === 'new' ? undefined : runForm}
          platforms={platforms}
          gamePlatforms={gamePlatforms}
          defaults={{ platform: entry?.platform, format: entry?.format }}
          onSubmit={saveRun}
          onCancel={() => setRunForm(null)}
        />
      </Modal>
    )

  return (
    <Modal title={gameName} onClose={onClose}>
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor={`${id}-status`} className={label}>
              {t.gameList.list}
            </label>
            <select
              id={`${id}-status`}
              className={field}
              value={status}
              onChange={(e) => setStatus(e.target.value as ListStatus | '')}
            >
              {inHistory && <option value="">{t.gameList.statuses[entry!.status]}</option>}
              {LIST_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {t.gameList.statuses[s]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`${id}-platform`} className={label}>
              {t.gameList.platform}
            </label>
            <PlatformSelect
              id={`${id}-platform`}
              value={platform}
              onChange={setPlatform}
              platforms={platforms}
              gamePlatforms={gamePlatforms}
              allowEmpty
            />
          </div>
          <div>
            <label htmlFor={`${id}-format`} className={label}>
              {t.gameList.format}
            </label>
            <FormatSelect id={`${id}-format`} value={format} onChange={setFormat} allowEmpty />
          </div>
        </div>
        {error && (
          <p role="status" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {entry && (
            <button
              type="button"
              className={`${linkButton} mr-auto`}
              disabled={busy}
              onClick={() => {
                if (!window.confirm(t.gameList.removeConfirm)) return
                act(async () => {
                  await ask(`/api/my-games?game=${encodeURIComponent(gameId)}`, {
                    method: 'DELETE',
                  })
                  return { entry: null, runs: [] }
                }).then((ok) => ok && onClose())
              }}
            >
              {t.gameList.remove}
            </button>
          )}
          <button type="button" className={primary} onClick={save} disabled={busy || !status}>
            {busy ? t.gameList.saving : t.gameList.save}
          </button>
        </div>

        {/* Finished or dropped: its own box, the main thing to do once played (2026-12-16, Alex didn't see it).
            Not out yet: no playthrough (the CMS refuses it too). */}
        {released ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-800 bg-emerald-950/30 px-4 py-3">
            <span className="text-sm font-semibold text-zinc-100">{t.gameList.runPrompt}</span>
            <button type="button" className={primary} onClick={() => setRunForm('new')} disabled={busy}>
              {t.gameList.logRun}
            </button>
          </div>
        ) : (
          <p className="rounded-lg border border-zinc-800 px-4 py-3 text-sm text-zinc-400">{t.gameList.notOut}</p>
        )}

        {state.runs.length > 0 && (
          <section className="border-t border-zinc-800 pt-4">
            <h3 className="text-sm font-semibold text-zinc-200 mb-2">{t.gameList.runs(state.runs.length)}</h3>
            <ul className="space-y-2">
              {state.runs.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-zinc-300">
                  <span className={r.outcome === 'finished' ? 'text-emerald-400' : 'text-zinc-400'}>
                    {t.gameList.outcomes[r.outcome]}
                  </span>
                  <span>{r.year}</span>
                  <span>{platformShort(r.platform, platforms)}</span>
                  <span>{t.gameList.hoursValue(r.hours)}</span>
                  {r.withDlc && r.dlcHours ? <span>{t.gameList.dlcRun(t.gameList.hoursValue(r.dlcHours))}</span> : null}
                  <span>{t.gameList.ratingOf(r.rating)}</span>
                  <span className="ml-auto flex gap-3">
                    <button type="button" className={linkButton} onClick={() => setRunForm(r)} disabled={busy}>
                      {t.gameList.editRun}
                    </button>
                    <button
                      type="button"
                      className={linkButton}
                      disabled={busy}
                      onClick={() => {
                        if (!window.confirm(t.gameList.deleteRunConfirm)) return
                        act(() =>
                          ask<State>(`/api/my-games/runs?run=${r.id}&game=${encodeURIComponent(gameId)}`, {
                            method: 'DELETE',
                          })
                        )
                      }}
                    >
                      {t.gameList.deleteRun}
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <p className="text-right">
          <Link
            href="/account/game-list"
            className="text-sm text-emerald-400 underline underline-offset-2 hover:text-emerald-300"
          >
            {t.gameList.seeList}
          </Link>
        </p>
      </div>
    </Modal>
  )
}

function PlusIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M10 4v12M4 10h12" strokeLinecap="round" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M4 10.5l4 4 8-9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
