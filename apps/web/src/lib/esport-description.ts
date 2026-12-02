// ─── An esport page's short description (2026-12-02) ─────────────────────────
// Players, teams, competitions and editions carry one in English and French,
// written by the CMS from its own facts (apps/cms/src/esport/descriptions.ts).
// Shown under the page's title and used as its meta description; nothing
// shows while there's none.

export interface EsportDescription {
  en: string
  fr: string | null
}

const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)

/** A CMS doc's description, or null. */
export function descriptionOf(doc: Record<string, unknown> | null | undefined): EsportDescription | null {
  const en = text(doc?.description)
  return en ? { en, fr: text(doc?.descriptionFr) } : null
}

/** The text in the page's language (English when the French is missing). */
export function descriptionIn(d: EsportDescription | null | undefined, locale: string): string | null {
  if (!d) return null
  return locale === 'fr' ? (d.fr ?? d.en) : d.en
}

/** The fields a page query selects for it. */
export const DESCRIPTION_FIELDS = ['description', 'descriptionFr']
