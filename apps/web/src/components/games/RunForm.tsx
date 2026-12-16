'use client'

// A playthrough, finished or dropped: platform, format, year (the day if you
// like), hours, rating out of 10, the kind of run for a finished one, and an
// optional review with its spoiler box. Dropped runs ask for hours and a
// rating too; their hours never count in a game's average time.

import { useId, useState } from 'react'
import { useI18n } from '../I18nProvider'
import type { PlatformInfo } from '@/lib/platforms'
import {
  dayOf,
  MAX_REVIEW,
  RATINGS,
  RUN_KINDS,
  type Format,
  type MyRun,
  type RunInput,
  type RunKind,
  type RunOutcome,
} from '@/lib/my-games'
import { field, FormatSelect, label, PlatformSelect, primary, secondary } from './shared'

export function RunForm({
  initial,
  platforms,
  gamePlatforms,
  defaults,
  onSubmit,
  onCancel,
}: {
  initial?: MyRun
  platforms: PlatformInfo[]
  gamePlatforms?: string[]
  /** The game's platform and format in the list, when set. */
  defaults?: { platform?: string | null; format?: Format | null; outcome?: RunOutcome }
  onSubmit: (run: RunInput) => Promise<void>
  onCancel: () => void
}) {
  const { t } = useI18n()
  const id = useId()
  const [outcome, setOutcome] = useState<RunOutcome>(initial?.outcome ?? defaults?.outcome ?? 'finished')
  const [kind, setKind] = useState<RunKind>(initial?.kind ?? 'main')
  const [platform, setPlatform] = useState(initial?.platform ?? defaults?.platform ?? gamePlatforms?.[0] ?? '')
  const [format, setFormat] = useState<Format | ''>(initial?.format ?? defaults?.format ?? '')
  // One date, required (2026-12-16, Alex); an older run with its year only opens on January 1st.
  const [date, setDate] = useState(dayOf(initial?.date ?? null) || (initial ? `${initial.year}-01-01` : ''))
  const today = new Date().toISOString().slice(0, 10)
  const [withDlc, setWithDlc] = useState(initial?.withDlc ?? false)
  const [dlcHours, setDlcHours] = useState(initial?.dlcHours != null ? String(initial.dlcHours) : '')
  const [hours, setHours] = useState(initial ? String(initial.hours) : '')
  const [rating, setRating] = useState(initial ? String(initial.rating) : '')
  const [review, setReview] = useState(initial?.review ?? '')
  const [spoilers, setSpoilers] = useState(initial?.spoilers ?? false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await onSubmit({
        outcome,
        kind: outcome === 'finished' ? kind : null,
        platform,
        format: format as Format,
        date,
        hours: Number(hours.replace(',', '.')),
        withDlc,
        dlcHours: withDlc ? Number(dlcHours.replace(',', '.')) : null,
        rating: Number(rating),
        review: review.trim() || null,
        spoilers: review.trim() ? spoilers : false,
      })
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <fieldset>
        <legend className={label}>{t.gameList.outcome}</legend>
        <div className="flex gap-2">
          {(['finished', 'abandoned'] as const).map((o) => (
            <label
              key={o}
              className={`flex-1 cursor-pointer rounded-md border px-3 py-2 text-sm text-center ${outcome === o ? 'border-emerald-600 text-emerald-400' : 'border-zinc-700 text-zinc-300'}`}
            >
              <input
                type="radio"
                name={`${id}-outcome`}
                value={o}
                checked={outcome === o}
                onChange={() => setOutcome(o)}
                className="sr-only"
              />
              {t.gameList.outcomes[o]}
            </label>
          ))}
        </div>
      </fieldset>
      {outcome === 'finished' && (
        <div>
          <label htmlFor={`${id}-kind`} className={label}>
            {t.gameList.kind}
          </label>
          <select id={`${id}-kind`} className={field} value={kind} onChange={(e) => setKind(e.target.value as RunKind)}>
            {RUN_KINDS.map((k) => (
              <option key={k} value={k}>
                {t.gameList.kinds[k]}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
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
            required
          />
        </div>
        <div>
          <label htmlFor={`${id}-format`} className={label}>
            {t.gameList.format}
          </label>
          <FormatSelect id={`${id}-format`} value={format} onChange={setFormat} required />
        </div>
        <div>
          <label htmlFor={`${id}-date`} className={label}>
            {t.gameList.date}
          </label>
          <input
            id={`${id}-date`}
            type="date"
            className={field}
            required
            value={date}
            min="1970-01-01"
            max={today}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
        <div>
          <label htmlFor={`${id}-hours`} className={label}>
            {t.gameList.hours}
          </label>
          <input
            id={`${id}-hours`}
            className={field}
            inputMode="decimal"
            required
            value={hours}
            onChange={(e) => setHours(e.target.value)}
            pattern="[0-9]+([.,][0-9]+)?"
          />
        </div>
        <div>
          <label htmlFor={`${id}-rating`} className={label}>
            {t.gameList.rating}
          </label>
          <select
            id={`${id}-rating`}
            className={field}
            value={rating}
            onChange={(e) => setRating(e.target.value)}
            required
          >
            <option value="">…</option>
            {RATINGS.map((n) => (
              <option key={n} value={n}>
                {t.gameList.ratingValue(n)}
              </option>
            ))}
          </select>
        </div>
        <div>
          {/* The run covered the DLC too: its hours with them (the game page shows a time with the DLC). */}
          <label className="flex items-center gap-2 text-sm text-zinc-200 mb-1">
            <input type="checkbox" checked={withDlc} onChange={(e) => setWithDlc(e.target.checked)} />
            {t.gameList.withDlc}
          </label>
          {withDlc && (
            <>
              <label htmlFor={`${id}-dlc`} className={label}>
                {t.gameList.dlcHours}
              </label>
              <input
                id={`${id}-dlc`}
                className={field}
                inputMode="decimal"
                required
                value={dlcHours}
                onChange={(e) => setDlcHours(e.target.value)}
                pattern="[0-9]+([.,][0-9]+)?"
              />
            </>
          )}
        </div>
      </div>
      {outcome === 'abandoned' && <p className="text-xs text-zinc-500">{t.gameList.hoursDropped}</p>}
      <div>
        <label htmlFor={`${id}-review`} className={label}>
          {t.gameList.review}
        </label>
        <textarea
          id={`${id}-review`}
          className={`${field} min-h-24`}
          maxLength={MAX_REVIEW}
          value={review}
          onChange={(e) => setReview(e.target.value)}
        />
        {review.trim() && (
          <label className="mt-2 flex items-center gap-2 text-sm text-zinc-300">
            <input type="checkbox" checked={spoilers} onChange={(e) => setSpoilers(e.target.checked)} />
            {t.gameList.spoilers}
          </label>
        )}
      </div>
      {error && (
        <p role="status" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" className={secondary} onClick={onCancel}>
          {t.gameList.cancel}
        </button>
        <button type="submit" className={primary} disabled={busy}>
          {busy ? t.gameList.saving : t.gameList.save}
        </button>
      </div>
    </form>
  )
}
