// ─── Game lists: the website's calls (lib/game-list.ts, lib/game-create.ts) ───
// Same shape as the follows (lib/readers.ts): the web checks the Clerk
// session, then calls these with READER_API_SECRET. Reading and removing need
// the Clerk id only; adding (a list, a run, a new game page) needs the full
// profile of a verified, unbanned account.
//
//   GET    /api/reader-api/games?clerkId                 → the whole page
//   POST   /api/reader-api/games { profile, gameId, status, platform?, format? }
//   DELETE /api/reader-api/games { clerkId, gameId, listOnly? } → out of every list, history included (listOnly: the list only)
//   GET    /api/reader-api/games/one?clerkId&game        → one game (the button on its page)
//   POST   /api/reader-api/games/order { clerkId, games } → the order of Prochains
//   POST   /api/reader-api/games/runs { profile, gameId, run }
//   PATCH  /api/reader-api/games/runs { profile, runId, run }
//   DELETE /api/reader-api/games/runs { clerkId, runId }
//   GET    /api/reader-api/games/search?q                → the library, then IGDB
//   POST   /api/reader-api/games/create { profile, igdbId } → the game's page, made if needed
//   POST   /api/reader-api/games/visibility { clerkId, visibility }

import type { PayloadHandler } from 'payload'
import {
  articleIdOf,
  checkSecret,
  ensureReader,
  findReader,
  isClerkId,
  json,
  readBody,
  writerFrom,
} from './readers'
import {
  addRun,
  cleanVisibility,
  deleteRun,
  gameInList,
  listGames,
  orderNext,
  removeEntry,
  setEntry,
  updateRun,
  visibilityOf,
} from './game-list'
import { createFromIgdb, searchGames } from './game-create'

const STATUS: Record<string, number> = {
  'not-found': 404,
  'not-released': 409,
  'too-many-games': 409,
  'too-many-runs': 409,
  'too-many-next': 409,
  'too-many-created': 409,
  unavailable: 503,
}
const refused = (error: string) => json({ error }, STATUS[error] ?? 400)

export const readerGamesHandler: PayloadHandler = async (req) => {
  const denied = checkSecret(req.headers)
  if (denied) return denied

  if (req.method === 'GET') {
    const clerkId = req.searchParams.get('clerkId')
    if (!isClerkId(clerkId)) return json({ error: 'invalid clerkId' }, 400)
    const reader = await findReader(req.payload, clerkId)
    if (!reader) return json({ entries: [], runs: [], games: {}, visibility: visibilityOf({}) })
    return json({
      ...(await listGames(req.payload, reader.id)),
      visibility: visibilityOf(reader as never),
    })
  }

  const body = await readBody(req)
  const gameId = articleIdOf(body.gameId)

  if (req.method === 'DELETE') {
    if (!isClerkId(body.clerkId)) return json({ error: 'invalid clerkId' }, 400)
    if (gameId === null) return json({ error: 'invalid gameId' }, 400)
    const reader = await ensureReader(req.payload, body.clerkId)
    await removeEntry(req.payload, reader.id, gameId, body.listOnly === true)
    return json({ removed: true })
  }
  const writer = await writerFrom(req.payload, body.profile)
  if ('error' in writer) return writer.error
  if (gameId === null) return json({ error: 'invalid gameId' }, 400)
  const outcome = await setEntry(req.payload, writer.reader.id, gameId, {
    status: body.status,
    platform: body.platform,
    format: body.format,
  })
  if (!outcome.ok) return refused(outcome.error)
  return json(await gameInList(req.payload, writer.reader.id, gameId))
}

export const readerGameOneHandler: PayloadHandler = async (req) => {
  const denied = checkSecret(req.headers)
  if (denied) return denied
  const clerkId = req.searchParams.get('clerkId')
  if (!isClerkId(clerkId)) return json({ error: 'invalid clerkId' }, 400)
  const gameId = articleIdOf(req.searchParams.get('game'))
  if (gameId === null) return json({ error: 'invalid gameId' }, 400)
  const reader = await findReader(req.payload, clerkId)
  return json(reader ? await gameInList(req.payload, reader.id, gameId) : { entry: null, runs: [] })
}

export const readerGamesOrderHandler: PayloadHandler = async (req) => {
  const denied = checkSecret(req.headers)
  if (denied) return denied
  const body = await readBody(req)
  if (!isClerkId(body.clerkId)) return json({ error: 'invalid clerkId' }, 400)
  const games = (Array.isArray(body.games) ? body.games : [])
    .map(articleIdOf)
    .filter((n): n is number => n !== null)
    .slice(0, 50)
  const reader = await ensureReader(req.payload, body.clerkId)
  await orderNext(req.payload, reader.id, games)
  return json({ ordered: true })
}

export const readerGameRunsHandler: PayloadHandler = async (req) => {
  const denied = checkSecret(req.headers)
  if (denied) return denied
  const body = await readBody(req)

  if (req.method === 'DELETE') {
    if (!isClerkId(body.clerkId)) return json({ error: 'invalid clerkId' }, 400)
    const runId = articleIdOf(body.runId)
    if (runId === null) return json({ error: 'invalid runId' }, 400)
    const reader = await ensureReader(req.payload, body.clerkId)
    return (await deleteRun(req.payload, reader.id, runId))
      ? json({ deleted: true })
      : refused('not-found')
  }
  const writer = await writerFrom(req.payload, body.profile)
  if ('error' in writer) return writer.error
  if (req.method === 'PATCH') {
    const runId = articleIdOf(body.runId)
    if (runId === null) return json({ error: 'invalid runId' }, 400)
    const outcome = await updateRun(req.payload, writer.reader.id, runId, body.run)
    return outcome.ok ? json({ id: outcome.id }) : refused(outcome.error)
  }
  const gameId = articleIdOf(body.gameId)
  if (gameId === null) return json({ error: 'invalid gameId' }, 400)
  const outcome = await addRun(req.payload, writer.reader.id, gameId, body.run)
  return outcome.ok ? json({ id: outcome.id }) : refused(outcome.error)
}

export const readerGameSearchHandler: PayloadHandler = async (req) => {
  const denied = checkSecret(req.headers)
  if (denied) return denied
  return json(await searchGames(req.payload, req.searchParams.get('q')))
}

export const readerGameCreateHandler: PayloadHandler = async (req) => {
  const denied = checkSecret(req.headers)
  if (denied) return denied
  const body = await readBody(req)
  const writer = await writerFrom(req.payload, body.profile)
  if ('error' in writer) return writer.error
  const outcome = await createFromIgdb(req.payload, writer.reader.id, body.igdbId)
  return outcome.ok ? json(outcome) : refused(outcome.error)
}

export const readerListVisibilityHandler: PayloadHandler = async (req) => {
  const denied = checkSecret(req.headers)
  if (denied) return denied
  const body = await readBody(req)
  if (!isClerkId(body.clerkId)) return json({ error: 'invalid clerkId' }, 400)
  const reader = await ensureReader(req.payload, body.clerkId)
  const next = { ...visibilityOf(reader as never), ...cleanVisibility(body.visibility) }
  await req.payload.update({
    collection: 'readers',
    id: reader.id,
    data: { listVisibility: next } as never,
    overrideAccess: true,
  })
  return json({ visibility: next })
}
