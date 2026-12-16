'use client'

// Bits shared by the game list's page and the button on game pages: the API
// call with its error in the reader's language, the dialog, the selects.

import { useEffect, useRef, type ReactNode } from 'react'
import { useI18n } from '../I18nProvider'
import { readerMessage } from '@/lib/reader-messages'
import { orderPlatforms, type PlatformInfo } from '@/lib/platforms'
import { FORMATS, type Format } from '@/lib/my-games'

export const field =
  'w-full rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-100 focus:border-emerald-600 focus:outline-none'
export const label = 'block text-xs font-medium text-zinc-400 mb-1'
export const primary =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-600 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-60'
export const secondary =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-zinc-700 text-sm text-zinc-300 hover:text-white hover:border-zinc-500 disabled:opacity-60'
export const linkButton =
  'text-xs text-zinc-400 hover:text-white underline-offset-2 hover:underline disabled:opacity-60'

/** fetch() to /api/my-games…, its JSON, or an Error with the sentence to show. */
export function useListApi() {
  const { t, locale } = useI18n()
  return async function ask<T>(url: string, init?: { method?: string; body?: unknown }): Promise<T> {
    let res: Response
    try {
      res = await fetch(url, {
        method: init?.method ?? 'GET',
        headers: init?.body ? { 'content-type': 'application/json' } : undefined,
        body: init?.body ? JSON.stringify(init.body) : undefined,
      })
    } catch {
      throw new Error(t.gameList.failed)
    }
    const data = (await res.json().catch(() => ({}))) as T & { code?: string }
    if (!res.ok) {
      const code = data.code
      throw new Error((code && t.gameList.errors[code]) || (code ? readerMessage(code, locale) : t.gameList.failed))
    }
    return data
  }
}

/** A modal dialog (the browser's own: focus kept inside, Escape closes it). */
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
  }, [])
  const { t } = useI18n()
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose() // a click on the backdrop
      }}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] max-h-[calc(100vh-2rem)] rounded-lg border border-zinc-800 bg-zinc-900 p-0 text-zinc-100 backdrop:bg-black/70"
    >
      <div className="p-5">
        <div className="flex items-start justify-between gap-4 mb-4">
          <h2 className="text-lg font-bold text-white">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-400 hover:text-white text-xl leading-none"
            aria-label={t.gameList.close}
          >
            ×
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

/** The consoles: the game's own first, then the others. */
export function PlatformSelect({
  id,
  value,
  onChange,
  platforms,
  gamePlatforms = [],
  allowEmpty,
  required,
}: {
  id: string
  value: string
  onChange: (v: string) => void
  platforms: PlatformInfo[]
  gamePlatforms?: string[]
  allowEmpty?: boolean
  required?: boolean
}) {
  const { t } = useI18n()
  const all = orderPlatforms(platforms)
  const own = all.filter((p) => gamePlatforms.includes(p.value))
  const others = all.filter((p) => !gamePlatforms.includes(p.value))
  return (
    <select id={id} className={field} value={value} onChange={(e) => onChange(e.target.value)} required={required}>
      {(allowEmpty || !value) && <option value="">{allowEmpty ? t.gameList.notSet : '…'}</option>}
      {own.map((p) => (
        <option key={p.value} value={p.value}>
          {p.label}
        </option>
      ))}
      {own.length > 0 && others.length > 0 ? (
        <optgroup label={t.gameList.otherPlatforms}>
          {others.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </optgroup>
      ) : (
        others.map((p) => (
          <option key={p.value} value={p.value}>
            {p.label}
          </option>
        ))
      )}
    </select>
  )
}

export function FormatSelect({
  id,
  value,
  onChange,
  allowEmpty,
  required,
}: {
  id: string
  value: Format | ''
  onChange: (v: Format | '') => void
  allowEmpty?: boolean
  required?: boolean
}) {
  const { t } = useI18n()
  return (
    <select
      id={id}
      className={field}
      value={value}
      onChange={(e) => onChange(e.target.value as Format | '')}
      required={required}
    >
      {(allowEmpty || !value) && <option value="">{allowEmpty ? t.gameList.notSet : '…'}</option>}
      {FORMATS.map((f) => (
        <option key={f} value={f}>
          {t.gameList.formats[f]}
        </option>
      ))}
    </select>
  )
}
