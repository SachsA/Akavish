'use client'

// A YouTube link in an article (" ▶ Trailer"): a click opens the player over
// the page instead of leaving the site; a middle click or "open in a new tab"
// still goes to YouTube, and so does the link without JavaScript.

import { useEffect, useRef, useState } from 'react'
import { useI18n } from '@/components/I18nProvider'
import { YouTubePlayer } from '@/components/YouTubePlayer'

export function VideoLink({
  id,
  href,
  title,
  className,
  children,
}: {
  id: string
  href: string
  title: string
  className?: string
  children: React.ReactNode
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (open) dialog.current?.showModal()
  }, [open])
  return (
    <>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={className}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
          e.preventDefault()
          setOpen(true)
        }}
      >
        {children}
      </a>
      {open && (
        <dialog
          ref={dialog}
          onClose={() => setOpen(false)}
          // A click on the dark backdrop (the dialog itself, outside the player) closes it.
          onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
          className="m-auto w-[min(960px,92vw)] max-w-none bg-transparent p-0 backdrop:bg-black/80"
          aria-label={title}
        >
          <div className="mb-2 flex items-center justify-between gap-4 text-sm">
            <a href={href} target="_blank" rel="noopener noreferrer" className="text-zinc-300 underline hover:text-white">
              {t.article.onYouTube}
            </a>
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              className="rounded-sm px-2 py-1 text-zinc-300 hover:text-white"
              aria-label={t.article.closeVideo}
            >
              ✕
            </button>
          </div>
          <YouTubePlayer id={id} title={title} autoplay />
        </dialog>
      )}
    </>
  )
}
