'use client'

// A YouTube video, played on the page (lib/youtube.ts): its thumbnail and a
// play button until the reader presses it, then YouTube's privacy-enhanced
// player. Nothing is loaded from YouTube before that click.

import Image from 'next/image'
import { useState } from 'react'
import { useI18n } from '@/components/I18nProvider'
import { youtubeEmbed, youtubeThumb } from '@/lib/youtube'

export function PlayIcon({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 68 48" aria-hidden="true" className={className}>
      <path d="M66.5 7.7A8.5 8.5 0 0 0 60.5 1.7C55.2.3 34 .3 34 .3S12.8.3 7.5 1.7a8.5 8.5 0 0 0-6 6C.1 13 .1 24 .1 24s0 11 1.4 16.3a8.5 8.5 0 0 0 6 6c5.3 1.4 26.5 1.4 26.5 1.4s21.2 0 26.5-1.4a8.5 8.5 0 0 0 6-6C67.9 35 67.9 24 67.9 24s0-11-1.4-16.3Z" fill="#dc2626" />
      <path d="M45 24 27 14v20z" fill="#fff" />
    </svg>
  )
}

export function YouTubePlayer({
  id,
  title,
  sizes = '(max-width: 768px) 100vw, 768px',
  autoplay = false,
}: {
  id: string
  title: string
  sizes?: string
  /** Already asked for (the player opened over the page): no thumbnail first. */
  autoplay?: boolean
}) {
  const { t } = useI18n()
  const [playing, setPlaying] = useState(autoplay)
  return (
    <div className="relative aspect-video overflow-hidden bg-black">
      {playing ? (
        <iframe
          src={youtubeEmbed(id)}
          title={title}
          className="absolute inset-0 h-full w-full"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
        />
      ) : (
        <button
          type="button"
          onClick={() => setPlaying(true)}
          className="group absolute inset-0 h-full w-full cursor-pointer"
          aria-label={t.article.playVideo(title)}
        >
          <Image src={youtubeThumb(id)} alt="" fill sizes={sizes} className="object-cover" />
          <span className="absolute inset-0 bg-black/10 transition-colors group-hover:bg-black/0" />
          <PlayIcon className="absolute left-1/2 top-1/2 w-16 -translate-x-1/2 -translate-y-1/2 opacity-90 transition-opacity group-hover:opacity-100" />
        </button>
      )}
    </div>
  )
}
