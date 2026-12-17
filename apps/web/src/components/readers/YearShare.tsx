'use client'

import { useState } from 'react'
import { useI18n } from '../I18nProvider'

const button =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-zinc-700 text-sm text-zinc-300 hover:text-white hover:border-zinc-500'

/** "Mon année": share the page (the phone's sheet where there is one), copy its link, get the picture. */
export function YearShare({ title, image }: { title: string; image: string }) {
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // No clipboard (an old browser, a non-secure page): the address bar still works.
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {canShare && (
        <button
          type="button"
          className={button}
          onClick={() => navigator.share({ title, url: window.location.href }).catch(() => {})}
        >
          {t.readers.share}
        </button>
      )}
      <button type="button" className={button} onClick={copy}>
        {copied ? t.readers.copied : t.readers.copyLink}
      </button>
      <a href={image} target="_blank" rel="noopener" className={button}>
        {t.readers.download}
      </a>
      <span role="status" className="sr-only">
        {copied ? t.readers.copied : ''}
      </span>
    </div>
  )
}
