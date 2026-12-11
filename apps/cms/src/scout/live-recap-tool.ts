// ─── Editors' tool: write a live's recap again ──────────────────────────────
//   POST /api/scout/live-recap { event: id }
// The recap article of a live that has one gets a new body, written from the
// live's entries as the recap is now (the biggest announcements on top as
// cards, the rest by importance, each game in bold with its page and trailer):
// title, excerpt, hook, cover and status stay as they are, the French version
// follows by itself. Answers at once (202) and writes in the background: the
// article's updatedAt and the "[scout] live recap" log line tell when it's
// done. Made for the TGA 2026 recap (2026-12-11). Editors only.

import type { PayloadRequest } from 'payload'
import { isEditorUser } from '../access/roles'
import type { SettingsDoc } from './context'
import { draftRecap, type EventDoc } from './live'
import { highlightSlugs } from './recap-highlights'
import { makeContext } from './run'

export const liveRecapHandler = async (req: PayloadRequest): Promise<Response> => {
  if (!isEditorUser(req.user)) return Response.json({ error: 'editors only' }, { status: 403 })
  const body = ((await req.json?.().catch(() => ({}))) ?? {}) as { event?: unknown }
  const id = Number(body.event)
  if (!Number.isInteger(id) || id <= 0)
    return Response.json({ error: 'event: an id' }, { status: 400 })
  const ev = (await req.payload
    .findByID({ collection: 'scout-events' as never, id, depth: 0, overrideAccess: true })
    .catch(() => null)) as unknown as EventDoc | null
  const recap = ev?.recapArticle
  const recapId = recap == null ? null : typeof recap === 'object' ? recap.id : Number(recap)
  if (!ev || !recapId)
    return Response.json({ error: 'no such event with a recap' }, { status: 404 })
  const ctx = makeContext(req.payload)
  if (ctx.config.dryRun)
    return Response.json({ error: 'scout in dry run (no API key)' }, { status: 503 })
  const settings = (await req.payload.findGlobal({
    slug: 'scout-settings',
    overrideAccess: true,
  })) as unknown as SettingsDoc
  const article = (await req.payload.findByID({
    collection: 'articles',
    id: recapId,
    depth: 0,
    draft: true,
    overrideAccess: true,
  })) as unknown as { _status?: string }
  // A few minutes for a big show: answered at once, written in the background
  // (the "[scout] live recap" log line says when it's done or why it failed).
  void (async () => {
    try {
      const { content } = await draftRecap(ctx, settings, ev)
      await req.payload.update({
        collection: 'articles',
        id: recapId,
        data: { content } as never,
        overrideAccess: true,
        ...(article._status === 'draft' ? { draft: true } : {}),
      })
      req.payload.logger.info({
        msg: '[scout] live recap written again',
        article: recapId,
        highlights: highlightSlugs(content),
      })
    } catch (err) {
      req.payload.logger.error({
        msg: '[scout] live recap failed',
        article: recapId,
        error: err instanceof Error ? err.message : String(err),
      })
    }
  })()
  return Response.json({ article: recapId, started: true }, { status: 202 })
}
