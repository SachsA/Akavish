// ─── Web push (2026-11-25) ────────────────────────────────────────────────────
// Every notification of the bell (lib/esport-follows.ts, comment-notify.ts, game-notify.ts) is also pushed to the
// browsers the reader turned push on in (collection push-subscriptions), so it
// shows even with the site closed. Standard Web Push with VAPID keys
// (VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT on Railway; the public
// key also as NEXT_PUBLIC_VAPID_PUBLIC_KEY on Vercel). Off without them.
//
// The text is written here, in the subscription's language; a result leaves
// the score out for a reader who hides scores (notify.hideScores).

import type { Payload } from 'payload'
// web-push 4 is an ES module with named exports only (no default, 2026-12-07).
import * as webpush from 'web-push'
import { whoText } from './comment-notify'

export type PushKind =
  | 'match_start'
  | 'match_end'
  | 'article'
  | 'comment_reply'
  | 'comment_like'
  | 'game_article'
  | 'game_release'
  | 'game_date'
  | 'reader_follow'
  | 'reader_friend'

const MONTHS = {
  en: [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ],
  fr: [
    'janvier',
    'février',
    'mars',
    'avril',
    'mai',
    'juin',
    'juillet',
    'août',
    'septembre',
    'octobre',
    'novembre',
    'décembre',
  ],
}

/** A release as words: "March 12, 2027", "12 mars 2027", "Q1 2027", "2027", "TBA". Pure, tested. */
export function releaseText(date: unknown, precision: unknown, locale: 'en' | 'fr'): string {
  const fr = locale === 'fr'
  if (precision === 'tba' || typeof date !== 'string' || !date) return fr ? 'date à venir' : 'TBA'
  const d = new Date(`${date.slice(0, 10)}T00:00:00.000Z`)
  const y = d.getUTCFullYear()
  const m = MONTHS[locale][d.getUTCMonth()]
  if (precision === 'year') return String(y)
  if (precision === 'quarter') return `${fr ? 'T' : 'Q'}${Math.floor(d.getUTCMonth() / 3) + 1} ${y}`
  if (precision === 'month') return fr ? `${m} ${y}` : `${m} ${y}`
  return fr ? `${d.getUTCDate()} ${m} ${y}` : `${m} ${d.getUTCDate()}, ${y}`
}

let configured: boolean | null = null

/** VAPID keys set (and loaded once). */
export function pushReady(): boolean {
  if (configured !== null) return configured
  const pub = process.env.VAPID_PUBLIC_KEY?.trim()
  const priv = process.env.VAPID_PRIVATE_KEY?.trim()
  const subject = process.env.VAPID_SUBJECT?.trim() || 'mailto:hello@akavish.gg'
  if (!pub || !priv) return (configured = false)
  try {
    webpush.setVapidDetails(subject, pub, priv)
    configured = true
  } catch {
    configured = false
  }
  return configured
}

type Team = { name?: string }
const name = (t: unknown) => (t as Team)?.name || '?'

/** The notification's title and body, in English or French (pure, tested). */
export function pushText(
  kind: PushKind,
  data: Record<string, unknown>,
  locale: 'en' | 'fr',
  hideScores: boolean,
): { title: string; body: string } {
  const fr = locale === 'fr'
  const a = name(data.t1)
  const b = name(data.t2)
  const where = [data.event, data.stage].filter(Boolean).join(' · ')
  if (kind === 'match_start') {
    return { title: fr ? `${a} contre ${b} a commencé` : `${a} vs ${b} has started`, body: where }
  }
  if (kind === 'match_end') {
    const score =
      !hideScores && data.s1 != null && data.s2 != null ? `${a} ${data.s1} – ${data.s2} ${b}` : null
    return {
      title: fr ? `${a} contre ${b} est terminé` : `${a} vs ${b} is over`,
      body: [score ?? (fr ? 'Score masqué' : 'Score hidden'), where].filter(Boolean).join(' · '),
    }
  }
  if (kind === 'game_article') {
    const game = String(data.game ?? '')
    const n = Number(data.count) || 1
    return {
      title:
        n > 1
          ? fr
            ? `${n} nouveaux articles sur ${game}`
            : `${n} new articles about ${game}`
          : fr
            ? `Nouvel article sur ${game}`
            : `New article about ${game}`,
      body:
        hideScores && data.spoiler === true
          ? fr
            ? 'Résultat masqué'
            : 'Result hidden'
          : String(data.title ?? ''),
    }
  }
  if (kind === 'game_release') {
    const game = String(data.game ?? '')
    return {
      title: fr ? `${game} est sorti` : `${game} is out`,
      body: fr ? 'Un jeu de vos envies' : 'From your wishlist',
    }
  }
  if (kind === 'game_date') {
    const game = String(data.game ?? '')
    const when = releaseText(data.date, data.precision, locale)
    const before = (data.before ?? {}) as { date?: unknown; precision?: unknown }
    const had = before.precision && before.precision !== 'tba'
    return {
      title: fr
        ? `${game} : ${had ? 'nouvelle date' : 'date annoncée'}`
        : `${game}: ${had ? 'new release date' : 'release date announced'}`,
      body: had
        ? `${when} (${fr ? 'avant' : 'was'} ${releaseText(before.date, before.precision, locale)})`
        : when,
    }
  }
  if (kind === 'reader_follow' || kind === 'reader_friend') {
    const who = String(data.name ?? '')
    return kind === 'reader_friend'
      ? {
          title: fr ? `${who} vous suit aussi` : `${who} follows you back`,
          body: fr ? 'Vous êtes amis maintenant' : "You're friends now",
        }
      : {
          title: fr ? `${who} vous suit` : `${who} follows you`,
          body: fr ? 'Voir son backlog' : 'See their backlog',
        }
  }
  if (kind === 'comment_reply' || kind === 'comment_like') {
    const names = Array.isArray(data.names) ? (data.names as string[]) : []
    const who = whoText(names, Number(data.count) || 1, locale)
    const many = Number(data.count) > 1
    const title =
      kind === 'comment_like'
        ? fr
          ? `${who} ${many ? 'ont aimé' : 'a aimé'} votre commentaire`
          : `${who} liked your comment`
        : fr
          ? `${who} ${many ? 'ont répondu' : 'a répondu'} à votre commentaire`
          : `${who} replied to your comment`
    return { title, body: String(data.snippet ?? '') }
  }
  const teams = Array.isArray(data.teams) ? data.teams.join(', ') : ''
  return {
    title: fr ? `Actu sur ${teams}` : `News about ${teams}`,
    // A result article for a reader who hides results: its title would give it away.
    body:
      hideScores && data.spoiler === true
        ? fr
          ? 'Résultat masqué'
          : 'Result hidden'
        : String(data.title ?? ''),
  }
}

/** How long a push service keeps trying: a match start is stale fast. */
const TTL: Record<PushKind, number> = {
  match_start: 1800,
  match_end: 6 * 3600,
  article: 24 * 3600,
  comment_reply: 24 * 3600,
  comment_like: 24 * 3600,
  game_article: 24 * 3600,
  game_release: 24 * 3600,
  game_date: 24 * 3600,
  reader_follow: 7 * 24 * 3600,
  reader_friend: 7 * 24 * 3600,
}

const webUrl = () => (process.env.WEB_URL || 'http://localhost:3000').replace(/\/+$/, '')

/** Push one notification to every browser of the reader. Best-effort: never throws. */
export async function sendPush(
  payload: Payload,
  readerId: number | string,
  n: { kind: PushKind; data: Record<string, unknown>; url: string; tag: string },
  hideScores: boolean,
): Promise<number> {
  if (!pushReady()) return 0
  const { docs } = await payload.find({
    collection: 'push-subscriptions' as never,
    where: { reader: { equals: readerId } },
    limit: 20,
    depth: 0,
    pagination: false,
    overrideAccess: true,
  })
  let sent = 0
  for (const s of docs as unknown as Array<{
    id: number
    endpoint: string
    p256dh: string
    auth: string
    locale?: string
  }>) {
    const locale = s.locale === 'fr' ? 'fr' : 'en'
    const text = pushText(n.kind, n.data, locale, hideScores)
    const url = `${webUrl()}${locale === 'fr' ? '/fr' : ''}${n.url}`
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify({ ...text, url, tag: n.tag }),
        { TTL: TTL[n.kind], timeout: 10_000 },
      )
      sent++
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode
      if (status === 404 || status === 410) {
        // The browser dropped it (unsubscribed, data cleared): forget it.
        await payload
          .delete({ collection: 'push-subscriptions' as never, id: s.id, overrideAccess: true })
          .catch(() => undefined)
      } else {
        payload.logger.warn({ msg: '[push] send failed', status, error: String(err) })
      }
    }
  }
  return sent
}
