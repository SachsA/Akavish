// ─── Esport descriptions: the fields and the "outdated" hook (2026-12-02) ────
// Players, teams, competitions and editions get a short description in English
// and French, written by Haiku from what Akavish already stores about them
// (esport/descriptions.ts, the `esportDescriptions` job). These four fields go
// on each of the four collections. When a fact the description uses changes
// (a transfer, a new roster, a winner), the hook clears `descriptionAt` so the
// job looks at it again within minutes; the job's own writes don't count.

import type { CollectionBeforeChangeHook, Field } from 'payload'

export const descriptionFields: Field[] = [
  {
    name: 'description',
    type: 'textarea',
    admin: {
      position: 'sidebar',
      description:
        'Written by AI from the facts below (esport/descriptions.ts). Rewritten when they change: an edit lasts until then.',
    },
  },
  {
    name: 'descriptionFr',
    type: 'textarea',
    label: 'Description (French)',
    admin: { position: 'sidebar' },
  },
  {
    // A fingerprint of the facts it was written from: same facts, no new call.
    name: 'descriptionKey',
    type: 'text',
    admin: { readOnly: true, hidden: true },
  },
  {
    // When the job last looked at it (written or not). Empty = look now.
    name: 'descriptionAt',
    type: 'date',
    index: true,
    admin: { readOnly: true, position: 'sidebar' },
  },
]

/** A JSON value reduced to what a description uses (roster: the nicknames). */
const norm = (v: unknown): string => {
  if (Array.isArray(v)) {
    return JSON.stringify(
      v.map((x) => (x && typeof x === 'object' ? ((x as Record<string, unknown>).name ?? x) : x)),
    )
  }
  if (v && typeof v === 'object' && 'id' in (v as Record<string, unknown>)) {
    return String((v as Record<string, unknown>).id)
  }
  return JSON.stringify(v ?? null)
}

/**
 * beforeChange: a new doc, or a change to one of `fields`, clears
 * `descriptionAt` (the job then takes it first). The job writes with
 * `context.descriptionJob` and is left alone.
 */
export function descriptionOutdated(fields: string[]): CollectionBeforeChangeHook {
  return ({ data, originalDoc, operation, context }) => {
    if (context?.descriptionJob) return data
    if (operation === 'create') return { ...data, descriptionAt: null }
    const changed = fields.some((f) => f in data && norm(data[f]) !== norm(originalDoc?.[f]))
    return changed ? { ...data, descriptionAt: null } : data
  }
}
