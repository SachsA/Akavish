// YouTube videos in articles (2026-12-11): every YouTube link of an article is
// played on the site, never loaded before the reader asks. A "Watch" list
// becomes players, a recap's biggest announcements show their trailer, any
// other link (" ▶ Trailer") opens the player over the page. Until the reader
// presses play, nothing comes from Google: the thumbnail comes from our own
// domain (app/api/yt-thumb), the player is YouTube's privacy-enhanced one
// (youtube-nocookie.com), loaded on click. /privacy says so.

/** A YouTube video's id from any of its URLs (watch, youtu.be, embed, shorts, live). Pure. */
export function youtubeId(url: string | null | undefined): string | null {
  if (!url) return null
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return null
  }
  const host = u.hostname.replace(/^(www\.|m\.|music\.)/, '')
  let id: string | null = null
  if (host === 'youtu.be') id = u.pathname.split('/')[1] ?? null
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (u.pathname === '/watch') id = u.searchParams.get('v')
    else {
      const m = /^\/(?:embed|shorts|live|v)\/([^/?#]+)/.exec(u.pathname)
      id = m ? m[1] : null
    }
  }
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null
}

/** Where its thumbnail comes from (always there, 480×360): fetched by our server only. */
export const youtubeThumbSource = (id: string): string => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`

/** Its thumbnail as the reader gets it: from our own domain (app/api/yt-thumb), never from Google. */
export const youtubeThumb = (id: string): string => `/api/yt-thumb/${id}`

/** The privacy-enhanced player, started. */
export const youtubeEmbed = (id: string): string =>
  `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`

interface Node {
  type?: string
  text?: string
  url?: string
  fields?: { url?: string }
  children?: Node[]
}

const linkUrl = (n: Node): string => n.fields?.url ?? n.url ?? ''

/**
 * A "Watch" list: every item is some text and then a single YouTube link
 * ("Rockstar Games: [Trailer 3](youtube)"), shown as players. Pure.
 */
export function isVideoList(list: Node): boolean {
  const items = list.children ?? []
  return (
    items.length > 0 &&
    items.every((item) => {
      const kids = item.children ?? []
      const links = kids.filter((k) => k.type === 'link')
      return (
        links.length === 1 &&
        kids[kids.length - 1] === links[0] &&
        !!youtubeId(linkUrl(links[0])) &&
        kids.every((k) => k.type === 'link' || k.type === 'text')
      )
    })
  )
}

/** The first YouTube link inside a node, with its video id. Pure. */
export function firstVideo(node: Node): { id: string; node: Node } | null {
  if (node.type === 'link') {
    const id = youtubeId(linkUrl(node))
    if (id) return { id, node }
  }
  for (const c of node.children ?? []) {
    const found = firstVideo(c)
    if (found) return found
  }
  return null
}
