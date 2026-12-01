// ─── A cover's credit line (2026-12-01) ──────────────────────────────────────
// The media's Credit holds "<what the photo shows> · <who took it / for whom>":
// "Memento, LEC 2026 · Wojciech Wandzel / Riot Games". Shown as
// "Memento, LEC 2026 · Photo: Wojciech Wandzel / Riot Games" (Alex: the
// caption apart from the credit, so the subject isn't read as the author).
// Without " · " the whole text is the credit ("Riot Games", an outlet).

export interface PhotoCredit {
  /** What the photo shows ("Memento, LEC 2026"), when given. */
  caption: string | null
  /** Who took it and for whom ("Wojciech Wandzel / Riot Games"); empty when only a caption. */
  credit: string
}

const SEP = ' · '

export function splitPhotoCredit(text: string): PhotoCredit {
  const s = text.trim()
  const i = s.lastIndexOf(SEP)
  if (i < 0) return { caption: null, credit: s }
  const caption = s.slice(0, i).trim()
  return { caption: caption || null, credit: s.slice(i + SEP.length).trim() }
}
