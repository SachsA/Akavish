'use client'

// On /privacy: "don't count me" for the site's own audience measurement
// (lib/analytics-client.ts). Remembered in this browser; opting out also
// forgets its visitor id.

import { useState, useSyncExternalStore } from 'react'
import { isOptedOut, setOptOut } from '@/lib/analytics-client'
import { useI18n } from './I18nProvider'

const noSubscribe = () => () => {}

export function AnalyticsOptOut() {
  const { locale } = useI18n()
  const stored = useSyncExternalStore(noSubscribe, isOptedOut, () => false)
  const [changed, setChanged] = useState<boolean | null>(null)
  const off = changed ?? stored
  const fr = locale === 'fr'
  const toggle = () => {
    setOptOut(!off)
    setChanged(!off)
  }
  return (
    <p className="not-prose flex flex-wrap items-center gap-3 rounded-md border border-zinc-800 bg-zinc-900 px-4 py-3 text-sm">
      <span className="text-zinc-300">
        {off
          ? fr
            ? 'Vous n’êtes pas compté dans la mesure d’audience, sur ce navigateur.'
            : 'You are not counted in the audience measurement, in this browser.'
          : fr
            ? 'Vous êtes compté (anonymement) dans la mesure d’audience.'
            : 'You are counted (anonymously) in the audience measurement.'}
      </span>
      <button
        type="button"
        onClick={toggle}
        className="rounded-md border border-zinc-700 px-3 py-1 text-zinc-100 hover:border-emerald-500 hover:text-emerald-400 transition-colors"
      >
        {off ? (fr ? 'Me compter à nouveau' : 'Count me again') : fr ? 'Ne pas me compter' : 'Don’t count me'}
      </button>
    </p>
  )
}
