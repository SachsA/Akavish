// ─── The biggest announcements, on top of a live recap (2026-12-11) ──────────
// A QA friend of Alex, on the TGA recap: "en un coup d'oeil tu as direct les
// giga annonces", the whole list kept below. The recap opens with a heading
// "The biggest announcements" and a list of the 4 to 6 biggest ones (the
// model's pick, RECAP_SYSTEM); that list is marked `highlights: true` and each
// item gets `media`, an image of its game (its cover, else one of its other
// images), which the site shows as cards (LexicalContent). The marks are node
// properties: the translation keeps them (it only rewrites the text), an
// editor saving the article in /admin drops them and the cards become a plain
// list again.

export const HIGHLIGHTS_HEADING = 'The biggest announcements'

type Node = {
  type?: string
  text?: string
  tag?: string
  children?: Node[]
  fields?: { url?: string }
  highlights?: boolean
  media?: number
  [k: string]: unknown
}
type Content = { root: Node }

const plain = (n: Node): string =>
  n.type === 'text' ? (n.text ?? '') : (n.children ?? []).map(plain).join('')

/** The list right after the "biggest announcements" heading, if any. */
function findList(root: Node): Node | null {
  const kids = root.children ?? []
  const at = kids.findIndex((n) => n.type === 'heading' && /biggest announcements/i.test(plain(n)))
  return at >= 0 && kids[at + 1]?.type === 'list' ? kids[at + 1] : null
}

/** The game page an item opens with (highlightGames links it), if any. */
export function itemSlug(item: Node): string | null {
  const first = item.children?.[0]
  const m = first?.type === 'link' ? /^\/game\/([^/?#]+)$/.exec(first.fields?.url ?? '') : null
  return m ? m[1] : null
}

/** The game pages of the biggest announcements, in order. Pure. */
export function highlightSlugs(content: unknown): string[] {
  const root = (content as Content | null)?.root
  const list = root ? findList(root) : null
  return (list?.children ?? []).map(itemSlug).filter((s): s is string => !!s)
}

/** The list marked as highlights, each item with its game's image when found. Pure. */
export function markHighlights(content: unknown, media: Record<string, number>): unknown {
  const c = content as Content | null
  if (!c?.root) return content
  const root: Node = JSON.parse(JSON.stringify(c.root))
  const list = findList(root)
  if (!list) return content
  list.highlights = true
  for (const item of list.children ?? []) {
    const slug = itemSlug(item)
    if (slug && media[slug]) item.media = media[slug]
    else delete item.media
  }
  return { ...c, root }
}
