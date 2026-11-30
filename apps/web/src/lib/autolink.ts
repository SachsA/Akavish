// ─── Links in article texts (2026-11-27, every mention since 2026-11-30) ─────
// An esport article links the teams, players and competitions it's about
// (ticked by the CMS, from its whole text) wherever its text names them:
// "MOUZ" → /esport/teams/cs2-mouz. Never inside an editor's own link. Pure:
// the renderer (components/LexicalContent.tsx) asks for each text node.

export interface AutoLink {
  href: string
  names: string[]
  /** Teams and players: as written ("Spirit", not "spirit"); competitions: any case. */
  caseSensitive: boolean
  /** Editions: a name without a year isn't this one when a year follows ("IEM Cologne 2026"). */
  yearless?: boolean
}

export type Segment = { text: string; href?: string }

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Cut a text into plain and linked pieces: every mention (whole words; the longest name wins at a spot). */
export function linkify(text: string, links: AutoLink[]): Segment[] {
  const res = links.flatMap((l) =>
    l.names.filter(Boolean).map((name) => ({
      href: l.href,
      name,
      re: new RegExp(
        `(^|[^\\p{L}\\p{N}])(${escape(name)})(?=$|[^\\p{L}\\p{N}])${
          l.yearless && !/\s(19|20)\d\d$/.test(name) ? '(?!\\s+(?:19|20)\\d\\d\\b)' : ''
        }`,
        l.caseSensitive ? 'u' : 'iu'
      ),
    }))
  )
  const out: Segment[] = []
  let rest = text
  for (;;) {
    let best: { index: number; length: number; href: string } | null = null
    for (const r of res) {
      const m = r.re.exec(rest)
      if (!m) continue
      const index = m.index + m[1].length
      if (!best || index < best.index || (index === best.index && m[2].length > best.length))
        best = { index, length: m[2].length, href: r.href }
    }
    if (!best) break
    if (best.index > 0) out.push({ text: rest.slice(0, best.index) })
    out.push({ text: rest.slice(best.index, best.index + best.length), href: best.href })
    rest = rest.slice(best.index + best.length)
  }
  if (rest) out.push({ text: rest })
  return out
}
