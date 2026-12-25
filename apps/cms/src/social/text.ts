// ─── What each network gets (2026-12-08) ─────────────────────────────────────
// Pure and unit-tested. Everything in English (the site's main language).
//   Discord:   an embed (headline, excerpt, cover) linking to the article.
//   Facebook:  a link post; Facebook draws the card from the page's own tags.
//   Instagram: the card image (card.tsx) and a caption ending in "link in bio".
//   TikTok:    the card image, a title and a description the editor can change.
//   X:         the headline and the link.

import { CATEGORY_LABEL } from './card'

export interface SocialArticle {
  id: number | string
  title: string
  excerpt?: string | null
  category?: string | null
  game?: string | null
  url: string
  coverUrl?: string | null
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s)

/** "Ghost of Yōtei" → "GhostOfYotei"; empty when nothing usable is left. */
export function hashtag(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => (/^[A-Z0-9]+$/.test(w) ? w : w[0].toUpperCase() + w.slice(1)))
    .join('')
}

/** A few hashtags: the game, the category, and the generic ones. */
export function hashtags(a: Pick<SocialArticle, 'game' | 'category'>): string[] {
  const out = [
    a.game ? hashtag(a.game) : '',
    a.category === 'esport' ? 'esports' : '',
    'gaming',
    'gamingnews',
  ]
  return [...new Set(out.filter((t) => t && t.length <= 40))].map((t) => `#${t}`)
}

/**
 * The article's link as posted on a network: tagged `utm_source=<network>`,
 * so the site's analytics know which network brought the reader (2026-12-25,
 * src/analytics/). Pure, tested.
 */
export function tagged(url: string, network: string): string {
  try {
    const u = new URL(url)
    u.searchParams.set('utm_source', network)
    u.searchParams.set('utm_medium', 'social')
    return u.toString()
  } catch {
    return url
  }
}

export function discordAnnouncement(a: SocialArticle) {
  return {
    username: 'Akavish',
    allowed_mentions: { parse: [] },
    embeds: [
      {
        title: clip(a.title, 256),
        url: a.url,
        ...(a.excerpt ? { description: clip(a.excerpt, 600) } : {}),
        color: 0x10b981,
        ...(a.coverUrl ? { image: { url: a.coverUrl } } : {}),
        footer: {
          text: [a.category ? (CATEGORY_LABEL[a.category] ?? a.category) : null, 'akavish.gg']
            .filter(Boolean)
            .join(' · '),
        },
      },
    ],
  }
}

/** Facebook: the excerpt above the link (the link draws the title and the picture). */
export function facebookMessage(a: SocialArticle): string {
  return a.excerpt?.trim() || a.title
}

/** Instagram caption (2,200 characters at most; links aren't clickable there). */
export function instagramCaption(a: SocialArticle): string {
  return clip(
    [a.title, a.excerpt?.trim(), 'Full story: link in bio 🔗', hashtags(a).join(' ')]
      .filter(Boolean)
      .join('\n\n'),
    2200,
  )
}

/** TikTok: title (90 at most) and description (4,000 at most), both editable. */
export function tiktokText(a: SocialArticle): { title: string; description: string } {
  return {
    title: clip(a.title, 90),
    description: clip(
      [a.excerpt?.trim(), 'Full story: link in bio', hashtags(a).join(' ')]
        .filter(Boolean)
        .join('\n\n'),
      2000,
    ),
  }
}

/** X: 280 characters, a link counting as 23. */
export function xText(a: SocialArticle): string {
  return `${clip(a.title, 280 - 2 - 23)}\n\n${a.url}`
}
