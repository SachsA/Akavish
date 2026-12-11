// The biggest announcements of a live recap (CMS: src/scout/recap-highlights.ts):
// a list marked `highlights: true` whose items carry `media`, their game's
// image. The page fetches those images and LexicalContent shows the list as
// cards; everything else in the recap stays a plain list.

interface Node {
  type?: string
  highlights?: boolean
  media?: unknown
  children?: Node[]
}

/** The images the recap's cards need, by media id, in order. Pure. */
export function highlightMediaIds(content: string | null | undefined): number[] {
  let root: Node | null = null
  try {
    const parsed = JSON.parse(content ?? '')
    root = parsed?.root ?? parsed ?? null
  } catch {
    return []
  }
  const out: number[] = []
  const walk = (n: Node | null | undefined) => {
    if (!n) return
    if (n.type === 'list' && n.highlights)
      for (const item of n.children ?? []) {
        const id = Number(item.media)
        if (Number.isInteger(id) && id > 0 && !out.includes(id)) out.push(id)
      }
    for (const c of n.children ?? []) walk(c)
  }
  walk(root)
  return out
}
