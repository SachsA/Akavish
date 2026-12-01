// ─── An announced event → the events calendar (2026-12-01) ──────────────────
// A story announcing an upcoming showcase, awards show or expo (a Devolver
// Direct's date) carries the draft tool's `event` (cleanEvent in
// draft-prompt.ts). It goes into the Events collection (/conferences/calendar)
// when the editor publishes the story, like the game facts: a rejected draft
// changes nothing. An event already in the calendar (same name, a few days
// around) is completed, never duplicated: a time announced later is added,
// empty links filled; what an editor typed is kept.

import type { ScoutContext } from './context'
import type { CleanEvent } from './draft-prompt'

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '')

export interface ExistingEvent {
  id: number | string
  name: string
  startAt: string
  timeKnown?: boolean | null
  endAt?: string | null
  location?: string | null
  streamUrl?: string | null
  officialUrl?: string | null
  summary?: string | null
  summaryFr?: string | null
}

/** The calendar's event this one is (same name, starting within 3 days), if any. Pure. */
export function findSameEvent(ev: CleanEvent, list: ExistingEvent[]): ExistingEvent | null {
  const key = norm(ev.name)
  const t = Date.parse(ev.startAt)
  return (
    list.find((e) => {
      const k = norm(e.name)
      const close = Math.abs(Date.parse(e.startAt) - t) <= 3 * 86_400_000
      return (
        close &&
        (k === key || (k.length >= 8 && key.includes(k)) || (key.length >= 8 && k.includes(key)))
      )
    }) ?? null
  )
}

/** What to change on an existing event: a time now known, empty fields filled. Pure. */
export function eventUpdate(ev: CleanEvent, old: ExistingEvent): Record<string, unknown> {
  const data: Record<string, unknown> = {}
  if (ev.timeKnown && !old.timeKnown) Object.assign(data, { startAt: ev.startAt, timeKnown: true })
  for (const [k, v] of [
    ['endAt', ev.endAt],
    ['location', ev.location],
    ['streamUrl', ev.streamUrl],
    ['officialUrl', ev.officialUrl],
    ['summary', ev.summary],
    ['summaryFr', ev.summaryFr],
  ] as const)
    if (v && !old[k]) data[k] = v
  return data
}

/** "Devolver Direct … · 3 déc., 23:00 (Paris)": the Discord card's line. Pure. */
export function describeEvent(ev: CleanEvent): string {
  const d = new Date(ev.startAt)
  const day = d.toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
    timeZone: 'Europe/Paris',
  })
  const time = ev.timeKnown
    ? `, ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })} (Paris)`
    : ''
  return `Calendrier : ${ev.name} · ${day}${time}`
}

/** Add the event to the calendar, or complete the one already there. Returns what was done. */
export async function applyEventFacts(
  ctx: ScoutContext,
  ev: CleanEvent | null | undefined,
): Promise<string | null> {
  if (!ev) return null
  const t = Date.parse(ev.startAt)
  const { docs } = await ctx.payload.find({
    collection: 'events' as never,
    where: {
      and: [
        { startAt: { greater_than_equal: new Date(t - 3 * 86_400_000).toISOString() } },
        { startAt: { less_than_equal: new Date(t + 3 * 86_400_000).toISOString() } },
      ],
    },
    limit: 50,
    depth: 0,
    overrideAccess: true,
  })
  const same = findSameEvent(ev, docs as unknown as ExistingEvent[])
  if (same) {
    const data = eventUpdate(ev, same)
    if (Object.keys(data).length)
      await ctx.payload.update({
        collection: 'events' as never,
        id: same.id,
        data: data as never,
        overrideAccess: true,
      })
    return `${same.name}: ${Object.keys(data).length ? 'completed' : 'already there'}`
  }
  await ctx.payload.create({
    collection: 'events' as never,
    data: {
      name: ev.name,
      kind: ev.kind,
      startAt: ev.startAt,
      timeKnown: ev.timeKnown,
      ...(ev.endAt ? { endAt: ev.endAt } : {}),
      ...(ev.location ? { location: ev.location } : {}),
      ...(ev.streamUrl ? { streamUrl: ev.streamUrl } : {}),
      ...(ev.officialUrl ? { officialUrl: ev.officialUrl } : {}),
      ...(ev.summary ? { summary: ev.summary } : {}),
      ...(ev.summaryFr ? { summaryFr: ev.summaryFr } : {}),
    } as never,
    overrideAccess: true,
  })
  return `${ev.name}: added`
}
