// ─── Posting new articles on the social networks (2026-12-08) ────────────────
// An article's first publication (Articles afterChange) queues `socialPost`
// for 2 to 3 minutes later, so the page and its share image are live when
// the networks read them. The job posts once per network (a row in
// social-posts each, never twice), then reports in the scout's Discord
// channel. Not posted: the morning esport results (and any esport results
// story), live page updates (they aren't publications) and corrections.
//   Discord, Facebook, Instagram: automatic.
//   TikTok, draft mode (default, 2026-12-21): automatic too, as a draft in
//     the account's TikTok inbox, posted later by the editor from the app.
//   TikTok, direct mode (TIKTOK_MODE=direct): only with a visibility picked
//     on the Discord card (tiktok-block.ts). A draft card carries the block,
//     "Publier" posts both; an article published another way (/admin, a live
//     page, a recap) gets a TikTok card of its own after the others.
//   X: off by default; scout stories at or above a score, under a monthly cap.

import { sql } from '@payloadcms/db-postgres'
import { createHmac, timingSafeEqual } from 'node:crypto'
import type { Payload, PayloadHandler, PayloadRequest } from 'payload'
import { isEditorUser } from '../access/roles'
import type { FetchLike } from '../scout/anthropic'
import { COLORS, sendBotMessage } from '../scout/discord-bot'
import { makeContext } from '../scout/run'
import { scoutConfig } from '../scout/config'
import { NETWORKS, socialConfig, type Network, type SocialConfig } from './config'
import { postDiscord, postFacebook, postInstagram, postX, type Posted } from './networks'
import {
  discordAnnouncement,
  facebookMessage,
  instagramCaption,
  tiktokText,
  xText,
  type SocialArticle,
  tagged,
} from './text'
import {
  accessToken,
  creatorInfo,
  postPhoto,
  postStatus,
  tiktokConnected,
  type Privacy,
} from './tiktok'
import {
  choiceProblem,
  isDraft,
  PRIVACY_LABEL,
  tiktokField,
  tiktokRows,
  type TikTokChoice,
} from './tiktok-block'
import type { CardVariant } from './card'
import { cardFallback } from './card-route'

/** Between the publication and the posts. */
export const SOCIAL_DELAY_MS = 150_000
/**
 * Between two Instagram posts. A burst reads as spam: on 12-09 the account was
 * blocked until a check after ~20 posts in a few hours (8 in one minute, the
 * reposts after the card incident). A post that comes too soon is put off to
 * its slot (its row "queued", an Instagram-only job then).
 */
export const INSTAGRAM_GAP_MS = 5 * 60_000
/**
 * Between two TikTok drafts (12-23): the same pace as Instagram. Drafts sent
 * back to back (several articles published in a row) failed on TikTok's side;
 * one too soon is put off to its slot the same way ("queued", a TikTok-only job).
 */
export const TIKTOK_GAP_MS = 5 * 60_000
/** What X charges for a post with a link (2026). */
export const X_POST_COST_USD = 0.2

export type RowStatus = 'offered' | 'queued' | 'processing' | 'posted' | 'skipped' | 'failed'
export interface SocialRow {
  id: number
  article: number | { id: number }
  network: Network
  status: RowStatus
  url?: string | null
  externalId?: string | null
  error?: string | null
  options?: TikTokChoice | null
}

interface SettingsDoc {
  networks?: Partial<Record<Network, boolean | null>>
  xMinScore?: number | null
  xMonthlyCapUsd?: number | null
}

interface ArticleDoc {
  id: number
  title: string
  slug: string
  excerpt?: string | null
  category?: string | null
  status?: string | null
  _status?: string | null
  game?: { name?: string } | number | null
  coverImage?: { url?: string | null } | number | null
}

// ─── Card image URLs (signed: drafts aren't public) ──────────────────────────

export function cardSig(secret: string, id: number | string, variant: CardVariant): string {
  return createHmac('sha256', secret).update(`card:${id}:${variant}`).digest('hex').slice(0, 24)
}

export function checkCardSig(
  secret: string,
  id: string,
  variant: CardVariant,
  sig: string,
): boolean {
  const want = cardSig(secret, id, variant)
  return sig.length === want.length && timingSafeEqual(Buffer.from(sig), Buffer.from(want))
}

/** `v` changes the URL when the article does (Discord and Instagram cache images by URL). */
export function cardUrl(
  cfg: Pick<SocialConfig, 'serverUrl' | 'secret'>,
  id: number | string,
  variant: CardVariant,
  v?: string | number,
): string {
  return `${cfg.serverUrl}/api/social/card/${id}/${variant}/${cardSig(cfg.secret, id, variant)}.jpg${v !== undefined ? `?v=${encodeURIComponent(String(v))}` : ''}`
}

// ─── Rows ────────────────────────────────────────────────────────────────────

export async function getRow(
  payload: Payload,
  articleId: number,
  network: Network,
): Promise<SocialRow | null> {
  const { docs } = await payload.find({
    collection: 'social-posts' as never,
    where: { and: [{ article: { equals: articleId } }, { network: { equals: network } }] },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return (docs[0] as unknown as SocialRow) ?? null
}

export async function saveRow(
  payload: Payload,
  articleId: number,
  network: Network,
  data: Partial<Omit<SocialRow, 'id' | 'article' | 'network'>> & { postedAt?: string },
): Promise<SocialRow> {
  const row = await getRow(payload, articleId, network)
  if (row)
    return (await payload.update({
      collection: 'social-posts' as never,
      id: row.id,
      data: data as never,
      overrideAccess: true,
    })) as unknown as SocialRow
  return (await payload.create({
    collection: 'social-posts' as never,
    data: { article: articleId, network, ...data } as never,
    overrideAccess: true,
  })) as unknown as SocialRow
}

/** Whether this server can post on a network at all (its keys are set). */
export function configured(cfg: SocialConfig, network: Network): boolean {
  if (network === 'discord') return !!cfg.discordWebhook
  if (network === 'facebook' || network === 'instagram') return !!cfg.meta
  if (network === 'x') return !!cfg.x
  return !!cfg.tiktok
}

/** A claim left "processing" longer than this was cut (a redeploy mid-post): a manual retry may take it. */
export const STALE_CLAIM_MS = 15 * 60_000

/**
 * Take an article's post on one network for this run, in one statement, before
 * posting: a new row (the unique article + network index lets only one run
 * make it) or a row whose status may be posted from, switched to "processing"
 * only if it still has it. False: another run has it, or it's done.
 * (2026-12-15: the same job ran twice in the same second and the Luminosity
 * article went out twice on Discord, Facebook and Instagram; both runs had
 * read "not posted yet" before either had posted.)
 */
export async function claimRow(
  payload: Payload,
  articleId: number,
  network: Network,
  from: RowStatus[],
  opts: { staleProcessing?: boolean; now?: Date } = {},
): Promise<boolean> {
  const row = await getRow(payload, articleId, network)
  if (!row) {
    try {
      await payload.create({
        collection: 'social-posts' as never,
        data: { article: articleId, network, status: 'processing' } as never,
        overrideAccess: true,
      })
      return true
    } catch {
      return false // made by the other run a moment ago
    }
  }
  const staleBefore = new Date((opts.now ?? new Date()).getTime() - STALE_CLAIM_MS).toISOString()
  const db = payload.db as unknown as { drizzle: { execute: (q: unknown) => Promise<unknown> } }
  const res = (await db.drizzle.execute(sql`
    UPDATE "social_posts" SET "status" = 'processing', "updated_at" = now()
    WHERE "id" = ${Number(row.id)}
      AND ("status"::text IN ${from}
        OR (${opts.staleProcessing === true} AND "status" = 'processing' AND "updated_at" < ${staleBefore}))
    RETURNING "id"`)) as { rows?: unknown[] } | unknown[]
  const rows = Array.isArray(res) ? res : (res.rows ?? [])
  return rows.length > 0
}

async function settingsOf(payload: Payload): Promise<SettingsDoc> {
  return (await payload.findGlobal({
    slug: 'social-settings' as never,
    overrideAccess: true,
  })) as unknown as SettingsDoc
}

/** Defaults: everything on but X. */
export function networkOn(s: SettingsDoc, n: Network): boolean {
  const v = s.networks?.[n]
  return v === undefined || v === null ? n !== 'x' : v
}

// ─── The article as the networks see it ──────────────────────────────────────

async function loadArticle(payload: Payload, id: number, draft = false): Promise<ArticleDoc> {
  return (await payload.findByID({
    collection: 'articles',
    id,
    depth: 1,
    draft,
    overrideAccess: true,
  })) as unknown as ArticleDoc
}

export function socialArticle(
  a: ArticleDoc,
  cfg: Pick<SocialConfig, 'webUrl' | 'serverUrl'>,
): SocialArticle {
  const cover = a.coverImage && typeof a.coverImage === 'object' ? (a.coverImage.url ?? null) : null
  return {
    id: a.id,
    title: a.title,
    excerpt: a.excerpt ?? null,
    category: a.category ?? null,
    game: a.game && typeof a.game === 'object' ? (a.game.name ?? null) : null,
    url: `${cfg.webUrl}/article/${a.slug}`,
    coverUrl: cover
      ? encodedUrl(cover.startsWith('http') ? cover : `${cfg.serverUrl}${cover}`)
      : null,
  }
}

/**
 * A URL the networks take: an image uploaded as "Screenshot 2026-12-17 at
 * 12.27.04.png" has spaces in its R2 URL, and Discord refused the whole embed
 * (400 {"embeds":["0"]}, 2026-12-17). `%` already there stays as it is.
 */
export function encodedUrl(raw: string): string | null {
  try {
    return new URL(raw).href
  } catch {
    return null
  }
}

/** The scout story behind an article, if any (score, esport kind). */
async function storyOf(payload: Payload, articleId: number) {
  const { docs } = await payload.find({
    collection: 'scout-stories',
    where: { article: { equals: articleId } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return (docs[0] as unknown as { score?: number; esportKind?: string | null } | undefined) ?? null
}

/** Esport results (the morning round-up) stay off the networks. */
export function excluded(story: { esportKind?: string | null } | null): string | null {
  return story?.esportKind === 'result' ? 'esport results' : null
}

// ─── Instagram's and TikTok's pace ───────────────────────────────────────────

/** When the next post on a paced network may go, or null for now. Pure, tested. */
export function instagramSlot(
  lastPostedAt: string | null | undefined,
  now: Date,
  gapMs = INSTAGRAM_GAP_MS,
): Date | null {
  if (!lastPostedAt) return null
  const at = Date.parse(lastPostedAt) + gapMs
  return Number.isFinite(at) && at > now.getTime() ? new Date(at) : null
}

async function lastPost(payload: Payload, network: 'instagram' | 'tiktok'): Promise<string | null> {
  const { docs } = await payload.find({
    collection: 'social-posts' as never,
    where: {
      and: [
        { network: { equals: network } },
        { status: { equals: 'posted' } },
        { postedAt: { exists: true } },
      ],
    },
    sort: '-postedAt',
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return (docs[0] as unknown as { postedAt?: string } | undefined)?.postedAt ?? null
}

// The social queue runs its jobs side by side: one post at a time per paced
// network in this server, so each one sees the one before.
const turns: Record<'instagram' | 'tiktok', Promise<unknown>> = {
  instagram: Promise.resolve(),
  tiktok: Promise.resolve(),
}
function oneAtATime<T>(network: 'instagram' | 'tiktok', fn: () => Promise<T>): Promise<T> {
  const run = turns[network].then(fn, fn)
  turns[network] = run.catch(() => undefined)
  return run
}

/** A slot later than now: the row "queued" and a job of its own for then. */
async function putOff(
  payload: Payload,
  articleId: number,
  network: 'instagram' | 'tiktok',
  at: Date,
  retryFailed?: boolean,
) {
  await saveRow(payload, articleId, network, { status: 'queued', error: null })
  await queueSocialPost(payload, articleId, {
    networks: [network],
    delayMs: at.getTime() - Date.now(),
    ...(retryFailed ? { retryFailed: true } : {}),
  })
}

const inMinutes = (at: Date) =>
  `dans ${Math.max(1, Math.round((at.getTime() - Date.now()) / 60_000))} min`

// ─── Queue ───────────────────────────────────────────────────────────────────

export async function queueSocialPost(
  payload: Payload,
  articleId: number,
  opts: {
    delayMs?: number
    networks?: Network[]
    retryFailed?: boolean
    req?: PayloadRequest
  } = {},
) {
  await payload.jobs.queue({
    task: 'socialPost' as never,
    input: {
      articleId,
      ...(opts.networks ? { networks: opts.networks.join(',') } : {}),
      ...(opts.retryFailed ? { retryFailed: true } : {}),
    } as never,
    queue: 'social',
    waitUntil: new Date(Date.now() + (opts.delayMs ?? SOCIAL_DELAY_MS)),
    ...(opts.req ? { req: opts.req } : {}),
  })
}

// ─── TikTok's block (draft cards and its own card) ───────────────────────────

/**
 * The TikTok choice for an article's card: the creator info asked now, the
 * editor's earlier picks kept, the text redone from the article unless they
 * edited it. Null when TikTok is off, not set up or not connected (no block).
 */
export async function prepareTikTok(
  payload: Payload,
  article: SocialArticle,
  cfg: SocialConfig = socialConfig(),
  fetchImpl: FetchLike = fetch,
  standalone = false,
): Promise<TikTokChoice | null> {
  if (!cfg.tiktok || !networkOn(await settingsOf(payload), 'tiktok')) return null
  // Draft mode: no block, no preview; TikTok goes with the others (Alex, 12-21).
  if (cfg.tiktok.mode === 'draft') return null
  if (!(await tiktokConnected(payload))) return null
  const articleId = Number(article.id)
  const row = await getRow(payload, articleId, 'tiktok')
  if (row && row.status !== 'offered') return null
  const info = await creatorInfo(await accessToken(payload, cfg, fetchImpl), fetchImpl)
  if (!info.privacyOptions.length) return null
  const before = row?.options ?? null
  const text = before?.textEdited
    ? { title: before.title, description: before.description }
    : tiktokText(article)
  const choice: TikTokChoice = {
    privacy: before?.privacy ?? null,
    comments: Boolean(before?.comments) && !info.commentDisabled,
    music: Boolean(before?.music),
    yourBrand: Boolean(before?.yourBrand),
    branded: Boolean(before?.branded),
    ...text,
    ...(before?.textEdited ? { textEdited: true } : {}),
    ...(standalone || before?.standalone ? { standalone: true } : {}),
    creator: {
      nickname: info.nickname,
      username: info.username,
      privacyOptions: info.privacyOptions,
      commentDisabled: info.commentDisabled,
    },
  }
  if (choice.privacy && !info.privacyOptions.includes(choice.privacy)) choice.privacy = null
  await saveRow(payload, articleId, 'tiktok', { status: 'offered', options: choice })
  return choice
}

/** Draft mode's "creator": the account connected, and the draft as its only option. */
async function draftCreator(payload: Payload) {
  const s = (await payload.findGlobal({
    slug: 'social-settings' as never,
    overrideAccess: true,
  })) as unknown as { tiktok?: { connectedAs?: string | null } }
  return {
    nickname: s.tiktok?.connectedAs ?? '',
    username: '',
    privacyOptions: ['DRAFT'] as Privacy[],
    commentDisabled: false,
  }
}

/** The TikTok preview embed under the card. */
export function previewEmbed(cfg: SocialConfig, articleId: number | string, v?: string | number) {
  return {
    title: 'TikTok preview',
    color: 0x000000,
    image: { url: cardUrl(cfg, articleId, 'tt', v) },
  }
}

/** TikTok's own card, for an article published without a draft card. */
async function sendTikTokCard(
  payload: Payload,
  a: SocialArticle,
  choice: TikTokChoice,
  cfg: SocialConfig,
  v: string,
) {
  const bot = scoutConfig().bot
  if (!bot) return
  await sendBotMessage(bot, {
    content: isDraft(choice)
      ? `**TikTok** : « ${a.title} » est publié. Choisis « Send to my TikTok drafts » puis le bouton pour l'envoyer en brouillon dans ton TikTok, ou ignore ce message.`
      : `**TikTok** : « ${a.title} » est publié. Choisis une visibilité pour le poster sur TikTok, ou ignore ce message.`,
    embeds: [
      {
        title: a.title.slice(0, 256),
        url: a.url,
        color: COLORS.draft,
        fields: [tiktokField(choice)],
      },
      previewEmbed(cfg, a.id, v) as never,
    ],
    components: tiktokRows(a.id, choice, true),
  })
}

// ─── The job ─────────────────────────────────────────────────────────────────

export interface NetworkResult {
  network: Network
  status: RowStatus | 'off'
  detail?: string
  url?: string
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function xSpentThisMonth(payload: Payload, now: Date): Promise<number> {
  const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
  const { docs } = await payload.find({
    collection: 'scout-usage',
    where: {
      and: [
        { purpose: { equals: 'social-x' } },
        { createdAt: { greater_than_equal: since.toISOString() } },
      ],
    },
    limit: 0,
    pagination: false,
    depth: 0,
    select: { costUsd: true },
    overrideAccess: true,
  })
  return (docs as unknown as Array<{ costUsd?: number }>).reduce((s, d) => s + (d.costUsd ?? 0), 0)
}

/** TikTok: post the photo with the editor's choice, then follow it for up to two minutes. */
async function postTikTok(
  payload: Payload,
  cfg: SocialConfig,
  a: SocialArticle,
  choice: TikTokChoice,
  v: string,
  fetchImpl: FetchLike,
  wait: (ms: number) => Promise<unknown>,
): Promise<NetworkResult> {
  const articleId = Number(a.id)
  const token = await accessToken(payload, cfg, fetchImpl)
  const draft = choice.privacy === 'DRAFT'
  // Asked again right before posting, as TikTok's guidelines want (Direct Post).
  const info = draft ? await draftCreator(payload) : await creatorInfo(token, fetchImpl)
  const fresh = { ...choice, creator: { ...info } }
  const problem = choiceProblem(fresh)
  if (problem) throw new Error(problem)
  const publishId = await postPhoto(
    token,
    {
      title: choice.title,
      description: choice.description,
      privacy: choice.privacy!,
      allowComments: Boolean(choice.comments) && !info.commentDisabled,
      autoMusic: Boolean(choice.music),
      yourBrand: Boolean(choice.yourBrand),
      brandedContent: Boolean(choice.branded),
      imageUrl: cardUrl(cfg, articleId, 'tt', v),
    },
    fetchImpl,
  )
  await saveRow(payload, articleId, 'tiktok', {
    status: 'processing',
    externalId: publishId,
    error: null,
  })
  for (let i = 0; i < 12; i++) {
    await wait(10_000)
    const s = await postStatus(token, publishId, fetchImpl).catch(() => null)
    if (!s) continue
    if (s.status === 'FAILED') throw new Error(`TikTok: ${s.failReason ?? 'failed'}`)
    // A draft: in the account's TikTok inbox, posted from the app.
    if (draft && s.status === 'SEND_TO_USER_INBOX') {
      await saveRow(payload, articleId, 'tiktok', {
        status: 'posted',
        postedAt: new Date().toISOString(),
      })
      return { network: 'tiktok', status: 'posted', detail: 'brouillon dans ton TikTok' }
    }
    if (s.status === 'PUBLISH_COMPLETE') {
      const url =
        s.postId && info.username
          ? `https://www.tiktok.com/@${info.username}/photo/${s.postId}`
          : undefined
      await saveRow(payload, articleId, 'tiktok', {
        status: 'posted',
        ...(url ? { url } : {}),
        postedAt: new Date().toISOString(),
      })
      return { network: 'tiktok', status: 'posted', detail: PRIVACY_LABEL[choice.privacy!], url }
    }
  }
  return { network: 'tiktok', status: 'processing', detail: 'still processing on TikTok' }
}

export async function runSocialPost(
  payload: Payload,
  input: { articleId: number; networks?: Network[]; retryFailed?: boolean },
  deps: {
    cfg?: SocialConfig
    fetch?: FetchLike
    wait?: (ms: number) => Promise<unknown>
    now?: Date
    report?: (results: NetworkResult[], a: SocialArticle) => Promise<void>
    instagramGapMs?: number
    tiktokGapMs?: number
  } = {},
): Promise<NetworkResult[]> {
  const cfg = deps.cfg ?? socialConfig()
  const fetchImpl = deps.fetch ?? fetch
  const wait = deps.wait ?? sleep
  const now = deps.now ?? new Date()
  const doc = await loadArticle(payload, input.articleId)
  if (doc.status !== 'published' || doc._status !== 'published') return []
  const story = await storyOf(payload, doc.id)
  if (excluded(story)) return []
  const settings = await settingsOf(payload)
  const a = socialArticle(doc, cfg)
  const v = String(Date.parse((doc as unknown as { updatedAt?: string }).updatedAt ?? '') || 0)
  const results: NetworkResult[] = []

  for (const network of input.networks ?? NETWORKS) {
    if (!networkOn(settings, network)) continue
    const row = await getRow(payload, doc.id, network)
    // A manual retry: a failed post, or one cut mid-way (claimRow checks it's stale).
    const redo = input.retryFailed && (row?.status === 'failed' || row?.status === 'processing')
    // "queued": an Instagram post or a TikTok draft put off to its slot (instagramSlot).
    if (row && row.status !== 'offered' && row.status !== 'queued' && !redo) continue
    // TikTok has its own steps (its card, its button); every other network is
    // taken by this run before anything is sent, or left to the run that has it.
    // In draft mode TikTok is one of them (12-21).
    const ownSteps = network === 'tiktok' && cfg.tiktok?.mode !== 'draft'
    if (
      !ownSteps &&
      configured(cfg, network) &&
      !(await claimRow(
        payload,
        doc.id,
        network,
        ['offered', 'queued', ...(input.retryFailed ? (['failed'] as const) : [])],
        { staleProcessing: input.retryFailed, now },
      ))
    )
      continue
    try {
      let posted: Posted | null = null
      if (network === 'discord') {
        if (!cfg.discordWebhook) continue
        posted = await postDiscord(
          cfg.discordWebhook,
          discordAnnouncement({ ...a, url: tagged(a.url, 'discord') }),
          fetchImpl,
        )
      } else if (network === 'facebook') {
        if (!cfg.meta) continue
        posted = await postFacebook(
          cfg.meta,
          { message: facebookMessage(a), link: tagged(a.url, 'facebook') },
          fetchImpl,
        )
      } else if (network === 'instagram') {
        const meta = cfg.meta
        if (!meta) continue
        const turn = await oneAtATime(
          'instagram',
          async (): Promise<{ at: Date } | { done: Posted }> => {
            const at = instagramSlot(
              await lastPost(payload, 'instagram'),
              new Date(),
              deps.instagramGapMs ?? INSTAGRAM_GAP_MS,
            )
            if (at) {
              await putOff(payload, doc.id, 'instagram', at, input.retryFailed)
              return { at }
            }
            const done = await postInstagram(
              meta,
              { imageUrl: cardUrl(cfg, doc.id, 'ig', v), caption: instagramCaption(a) },
              fetchImpl,
              wait,
            )
            // Saved before the next one looks at the last post.
            await saveRow(payload, doc.id, network, {
              status: 'posted',
              externalId: done.id,
              ...(done.url ? { url: done.url } : {}),
              error: null,
              postedAt: new Date().toISOString(),
            })
            return { done }
          },
        )
        if ('at' in turn) {
          results.push({ network, status: 'queued', detail: inMinutes(turn.at) })
          continue
        }
        posted = turn.done
      } else if (network === 'x') {
        if (!cfg.x) continue
        const min = settings.xMinScore ?? 80
        if ((story?.score ?? 0) < min) {
          await saveRow(payload, doc.id, 'x', { status: 'skipped', error: `score below ${min}` })
          results.push({ network, status: 'skipped', detail: `score < ${min}` })
          continue
        }
        const cap = settings.xMonthlyCapUsd ?? 20
        if ((await xSpentThisMonth(payload, now)) + X_POST_COST_USD > cap) {
          await saveRow(payload, doc.id, 'x', {
            status: 'skipped',
            error: `monthly cap of $${cap} reached`,
          })
          results.push({ network, status: 'skipped', detail: 'monthly cap reached' })
          continue
        }
        posted = await postX(cfg.x, xText({ ...a, url: tagged(a.url, 'x') }), fetchImpl)
        await payload.create({
          collection: 'scout-usage',
          data: { kind: 'x', purpose: 'social-x', costUsd: X_POST_COST_USD } as never,
          overrideAccess: true,
        })
      } else if (network === 'tiktok') {
        if (!cfg.tiktok) continue
        // Draft mode: sent with the other networks, the article's own text;
        // the editor posts it from the TikTok app (it can take a while to open).
        // One draft every TIKTOK_GAP_MS, like Instagram.
        if (cfg.tiktok.mode === 'draft') {
          const turn = await oneAtATime(
            'tiktok',
            async (): Promise<{ at: Date } | { done: NetworkResult }> => {
              const at = instagramSlot(
                await lastPost(payload, 'tiktok'),
                new Date(),
                deps.tiktokGapMs ?? TIKTOK_GAP_MS,
              )
              if (at) {
                await putOff(payload, doc.id, 'tiktok', at, input.retryFailed)
                return { at }
              }
              return {
                done: await postTikTok(
                  payload,
                  cfg,
                  a,
                  { ...tiktokText(a), privacy: 'DRAFT' },
                  v,
                  fetchImpl,
                  wait,
                ),
              }
            },
          )
          results.push(
            'at' in turn ? { network, status: 'queued', detail: inMinutes(turn.at) } : turn.done,
          )
          continue
        }
        const choice = row?.options ?? null
        if (row && choice?.privacy) {
          results.push(await postTikTok(payload, cfg, a, choice, v, fetchImpl, wait))
        } else if (row?.options?.standalone) {
          // TikTok's own card is waiting for its button.
          continue
        } else if (row) {
          // Offered on the draft card, no visibility picked: no TikTok.
          await saveRow(payload, doc.id, 'tiktok', {
            status: 'skipped',
            error: 'no visibility picked',
          })
          results.push({ network, status: 'skipped', detail: 'not chosen' })
        } else {
          // Published without a draft card: TikTok gets a card of its own.
          const offered = await prepareTikTok(payload, a, cfg, fetchImpl, true)
          if (offered) {
            await sendTikTokCard(payload, a, offered, cfg, v)
            results.push({ network, status: 'offered', detail: 'card sent' })
          }
        }
        continue
      }
      if (!posted) continue
      if (network !== 'instagram')
        await saveRow(payload, doc.id, network, {
          status: 'posted',
          externalId: posted.id,
          ...(posted.url ? { url: posted.url } : {}),
          error: null,
          postedAt: new Date().toISOString(),
        })
      // Instagram took the cover alone: the card couldn't be drawn (card-route.ts).
      const fallback = network === 'instagram' ? cardFallback(doc.id, 'ig') : null
      results.push({
        network,
        status: 'posted',
        url: posted.url,
        ...(fallback ? { detail: `cover seule, carte impossible : ${fallback}` } : {}),
      })
    } catch (err) {
      const message = (err instanceof Error ? err.message : String(err)).slice(0, 500)
      payload.logger.warn({ msg: '[social] post failed', network, article: doc.id, error: message })
      await saveRow(payload, doc.id, network, { status: 'failed', error: message }).catch(
        () => undefined,
      )
      results.push({ network, status: 'failed', detail: message })
    }
  }
  if (results.length) await (deps.report ?? reportToDiscord(payload))(results, a)
  return results
}

const NAME: Record<Network, string> = {
  discord: 'Discord',
  facebook: 'Facebook',
  instagram: 'Instagram',
  tiktok: 'TikTok',
  x: 'X',
}

/** One line per article in the scout channel (French, like the rest of it). Pure, tested. */
export function reportLine(results: NetworkResult[], title: string): string {
  const parts = results.map((r) => {
    const name = r.url ? `[${NAME[r.network]}](<${r.url}>)` : NAME[r.network]
    if (r.status === 'posted') return `${name} ✅${r.detail ? ` (${r.detail})` : ''}`
    if (r.status === 'processing') return `${name} ⏳ (en cours chez TikTok)`
    if (r.status === 'queued') return `${name} ⏳ (${r.detail ?? 'plus tard'}, pour espacer)`
    if (r.status === 'offered') return `${name} : carte envoyée`
    if (r.status === 'skipped') return `${name} : non (${r.detail ?? ''})`
    // <url>: no preview of the network's documentation under the line.
    return `${name} ❌ ${(r.detail ?? '').replace(/(https?:\/\/[^\s>]+)/g, '<$1>')}`
  })
  return `📣 **Réseaux** · « ${title} » : ${parts.join(' · ')}`.slice(0, 1900)
}

/**
 * One "🔁 Relancer <network>" button per failed network under the report line
 * (`soc:retry:<articleId>:<network>`, scout/interactions.ts), each on its own.
 * None when nothing failed. Pure, tested.
 */
export function retryButtons(results: NetworkResult[], articleId: number): unknown[] {
  const failed = [...new Set(results.filter((r) => r.status === 'failed').map((r) => r.network))]
  if (!failed.length) return []
  return [
    {
      type: 1,
      components: failed.slice(0, 5).map((network) => ({
        type: 2,
        style: 2,
        label: `🔁 Relancer ${NAME[network]}`,
        custom_id: `soc:retry:${articleId}:${network}`,
      })),
    },
  ]
}

function reportToDiscord(payload: Payload) {
  return async (results: NetworkResult[], a: SocialArticle) => {
    const ctx = makeContext(payload)
    // Buttons need the bot (a plain webhook can't carry them).
    const components = ctx.config.bot ? retryButtons(results, Number(a.id)) : []
    await ctx
      .notify({
        content: reportLine(results, a.title),
        ...(components.length ? { components } : {}),
      } as never)
      .catch(() => undefined)
  }
}

/**
 * A click on "🔁 Relancer <network>" (scout/interactions.ts, owner checked):
 * that network alone goes back in the queue now, the button turns into
 * "relancé". The run reports in a new line, with a button again if it fails.
 */
export async function handleRetryInteraction(
  payload: Payload,
  customId: string,
  message: { components?: unknown[] } = {},
): Promise<Record<string, unknown>> {
  const [, , idRaw, net] = customId.split(':')
  const articleId = Number(idRaw)
  const network = net as Network
  const say = (content: string) => ({
    type: 4,
    data: { content, flags: 64, allowed_mentions: { parse: [] } },
  })
  if (!Number.isFinite(articleId) || !NETWORKS.includes(network)) return say('Bouton inconnu.')
  const row = await getRow(payload, articleId, network)
  if (row?.status === 'posted') return say(`Déjà publié sur ${NAME[network]}.`)
  await queueSocialPost(payload, articleId, { delayMs: 0, networks: [network], retryFailed: true })
  return { type: 7, data: { components: retryClicked(message.components, customId) } }
}

/** The clicked button greyed out as "relancé", the others left as they are. Pure, tested. */
export function retryClicked(components: unknown[] | undefined, customId: string): unknown[] {
  return (components ?? []).map((row) => {
    const r = row as { components?: Array<Record<string, unknown>> }
    return {
      ...r,
      components: (r.components ?? []).map((b) =>
        b.custom_id === customId
          ? {
              ...b,
              label: `⏳ ${String(b.label ?? '').replace(/^🔁 Relancer /, '')} relancé`,
              disabled: true,
            }
          : b,
      ),
    }
  })
}

// ─── Endpoint ────────────────────────────────────────────────────────────────

/**
 * POST /api/social/post { article: id or slug, networks?: ["instagram"] }
 * (editors): post now on the networks it isn't on yet, failed ones included.
 */
export const socialPostHandler: PayloadHandler = async (req) => {
  if (!isEditorUser(req.user)) return Response.json({ error: 'editors only' }, { status: 403 })
  const body = ((await req.json?.().catch(() => ({}))) ?? {}) as {
    article?: unknown
    networks?: unknown
  }
  const ref = String(body.article ?? '').trim()
  if (!ref) return Response.json({ error: 'article: an id or a slug' }, { status: 400 })
  const { docs } = await req.payload.find({
    collection: 'articles',
    where: /^\d+$/.test(ref) ? { id: { equals: Number(ref) } } : { slug: { equals: ref } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const a = docs[0] as unknown as { id: number } | undefined
  if (!a) return Response.json({ error: 'no such article' }, { status: 404 })
  const networks = Array.isArray(body.networks)
    ? (body.networks.filter((n) => NETWORKS.includes(n as Network)) as Network[])
    : undefined
  await queueSocialPost(req.payload, a.id, { delayMs: 0, networks, retryFailed: true })
  return Response.json({ queued: true, article: a.id, networks: networks ?? NETWORKS })
}
