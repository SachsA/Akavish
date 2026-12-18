// ─── The TikTok block on a Discord card (2026-12-08) ─────────────────────────
// Discord is where the editor publishes, so it's our "Post to TikTok" page.
// It follows TikTok's content sharing guidelines for Direct Post:
//   - the account it goes to (creator info, asked fresh for each card);
//   - a preview of the image, the title and the text, which can be edited;
//   - visibility from the account's own options, in a menu with NO default:
//     left empty, nothing goes to TikTok;
//   - comments off unless ticked (and not offered when the account turned
//     them off); music off unless ticked;
//   - commercial content disclosure off unless ticked, with the label TikTok
//     will add, and branded content never "only me";
//   - the consent sentence with its links, and a note that the post can take
//     a few minutes to show.
// In English, like the audit's demo. Pure and unit-tested; the clicks are
// handled in scout/interactions.ts.
// Draft mode (2026-12-18, config.ts): the account's only option is `DRAFT`
// ("Send to my TikTok drafts", still no default); comments, music and
// disclosure aren't offered: TikTok asks them when the editor posts the
// draft from the app.

import type { Privacy } from './tiktok'

export interface TikTokCreator {
  nickname: string
  username: string
  privacyOptions: Privacy[]
  commentDisabled: boolean
}

export interface TikTokChoice {
  privacy?: Privacy | null
  comments?: boolean
  music?: boolean
  yourBrand?: boolean
  branded?: boolean
  title: string
  description: string
  /** The editor changed the text: a new draft version keeps it. */
  textEdited?: boolean
  /** TikTok's own card (article published without a draft card): waits for its button. */
  standalone?: boolean
  creator?: TikTokCreator
}

export const PRIVACY_LABEL: Record<Privacy, string> = {
  PUBLIC_TO_EVERYONE: 'Everyone',
  MUTUAL_FOLLOW_FRIENDS: 'Friends',
  FOLLOWER_OF_CREATOR: 'Followers',
  SELF_ONLY: 'Only me',
  DRAFT: 'Send to my TikTok drafts',
}

/** The block is in draft mode (the account's options are the draft alone). */
export const isDraft = (c: Pick<TikTokChoice, 'creator'>) =>
  Boolean(c.creator?.privacyOptions.includes('DRAFT'))

export const FIELD_NAME = '🎵 TikTok'
const MUSIC_URL = 'https://www.tiktok.com/legal/page/global/music-usage-confirmation/en'
const BRANDED_URL = 'https://www.tiktok.com/legal/page/global/bc-policy/en'
const Button = { PRIMARY: 1, SECONDARY: 2, SUCCESS: 3 } as const

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

/** The consent sentence TikTok asks for, with its links. */
export function consentLine(c: Pick<TikTokChoice, 'branded'>): string {
  return c.branded
    ? `By posting, you agree to TikTok's [Branded Content Policy](${BRANDED_URL}) and [Music Usage Confirmation](${MUSIC_URL}).`
    : `By posting, you agree to TikTok's [Music Usage Confirmation](${MUSIC_URL}).`
}

/** The label TikTok will add, or null without disclosure. */
export function disclosureLabel(c: Pick<TikTokChoice, 'yourBrand' | 'branded'>): string | null {
  if (c.branded) return 'Your photo will be labeled as "Paid partnership".'
  if (c.yourBrand) return 'Your photo will be labeled as "Promotional content".'
  return null
}

/** Why the choice can't be posted as it is, or null. */
export function choiceProblem(c: TikTokChoice): string | null {
  if (!c.privacy) return null
  if (c.creator && !c.creator.privacyOptions.includes(c.privacy))
    return 'This visibility is not available for this account any more: pick another one.'
  if (c.branded && c.privacy === 'SELF_ONLY')
    return 'Branded content visibility cannot be set to private.'
  return null
}

/** The field shown in the card's embed. */
export function tiktokField(c: TikTokChoice): { name: string; value: string } {
  if (isDraft(c)) {
    const lines = [
      `Account: **${c.creator?.nickname || 'connected'}**`,
      `Title: ${clip(c.title, 90)}`,
      `Text: ${clip(c.description.replace(/\s+/g, ' '), 220)}`,
      c.privacy === 'DRAFT'
        ? 'Draft: **sent to your TikTok inbox** when published. Open the notification in the TikTok app, then pick the visibility, music and comments and post it.'
        : 'Draft: *not chosen: nothing sent to TikTok*',
    ]
    return { name: FIELD_NAME, value: clip(lines.join('\n'), 1024) }
  }
  const who = c.creator
    ? `Account: **${c.creator.nickname || c.creator.username}**${c.creator.username ? ` (@${c.creator.username})` : ''}`
    : 'Account: not connected'
  const lines = [
    who,
    `Title: ${clip(c.title, 90)}`,
    `Text: ${clip(c.description.replace(/\s+/g, ' '), 220)}`,
    c.privacy
      ? `Visibility: **${PRIVACY_LABEL[c.privacy]}**`
      : 'Visibility: *not chosen: not posted on TikTok*',
    `Comments: ${c.comments ? 'on' : 'off'}${c.creator?.commentDisabled ? ' (turned off in the account’s settings)' : ''} · Music: ${c.music ? 'on' : 'off'}`,
    `Commercial content: ${disclosureLabel(c) ?? 'not disclosed'}`,
    choiceProblem(c) ? `⚠️ ${choiceProblem(c)}` : null,
    consentLine(c),
    'After posting, it can take a few minutes to show on the profile.',
  ]
  return { name: FIELD_NAME, value: clip(lines.filter(Boolean).join('\n'), 1024) }
}

/**
 * The menus and buttons, keyed by article. `post`: the card is TikTok's own
 * (an article published elsewhere) and has a "Post to TikTok" button; on a
 * draft card, "Publier" posts both.
 */
export function tiktokRows(articleId: number | string, c: TikTokChoice, post = false): unknown[] {
  const buttons = {
    type: 1,
    components: [
      ...(post
        ? [
            {
              type: 2,
              style: Button.SUCCESS,
              label: isDraft(c) ? 'Send to TikTok drafts' : 'Post to TikTok',
              custom_id: `tt:post:${articleId}`,
            },
          ]
        : []),
      {
        type: 2,
        style: Button.SECONDARY,
        label: 'Edit TikTok text',
        custom_id: `tt:text:${articleId}`,
      },
    ],
  }
  if (isDraft(c))
    return [
      {
        type: 1,
        components: [
          {
            type: 3,
            custom_id: `tt:priv:${articleId}`,
            placeholder: 'TikTok draft (empty: nothing sent to TikTok)',
            min_values: 0,
            max_values: 1,
            options: [
              { label: PRIVACY_LABEL.DRAFT, value: 'DRAFT', default: c.privacy === 'DRAFT' },
            ],
          },
        ],
      },
      buttons,
    ]
  const options = (c.creator?.privacyOptions ?? []).filter((p) => !(c.branded && p === 'SELF_ONLY'))
  const extras = [
    ...(c.creator?.commentDisabled
      ? []
      : [{ label: 'Allow comments', value: 'comments', default: Boolean(c.comments) }]),
    { label: 'Add recommended music', value: 'music', default: Boolean(c.music) },
    {
      label: 'Disclose: promotes your own brand',
      value: 'brand',
      description: 'Labeled "Promotional content"',
      default: Boolean(c.yourBrand),
    },
    {
      label: 'Disclose: branded content (paid partnership)',
      value: 'branded',
      description: 'Labeled "Paid partnership"; cannot be private',
      default: Boolean(c.branded),
    },
  ]
  return [
    {
      type: 1,
      components: [
        {
          type: 3,
          custom_id: `tt:priv:${articleId}`,
          placeholder: 'TikTok visibility (empty: not posted on TikTok)',
          min_values: 0,
          max_values: 1,
          options: options.map((p) => ({
            label: PRIVACY_LABEL[p],
            value: p,
            default: c.privacy === p,
          })),
        },
      ],
    },
    {
      type: 1,
      components: [
        {
          type: 3,
          custom_id: `tt:opts:${articleId}`,
          placeholder: 'TikTok: comments, music, commercial content (all off)',
          min_values: 0,
          max_values: extras.length,
          options: extras,
        },
      ],
    },
    buttons,
  ]
}

/** The choice after a pick in one of the menus. */
export function applyPick(c: TikTokChoice, menu: 'priv' | 'opts', values: string[]): TikTokChoice {
  if (menu === 'priv') return { ...c, privacy: (values[0] as Privacy | undefined) ?? null }
  const has = (v: string) => values.includes(v)
  const next = {
    ...c,
    comments: has('comments') && !c.creator?.commentDisabled,
    music: has('music'),
    yourBrand: has('brand'),
    branded: has('branded'),
  }
  // Branded content can't be private: TikTok's guidelines say to switch it to public and tell the user.
  if (next.branded && next.privacy === 'SELF_ONLY') {
    const pub = c.creator?.privacyOptions.includes('PUBLIC_TO_EVERYONE')
    next.privacy = pub ? 'PUBLIC_TO_EVERYONE' : null
  }
  return next
}

interface MessageLike {
  embeds?: Array<
    { fields?: Array<{ name: string; value: string; inline?: boolean }> } & Record<string, unknown>
  >
  components?: unknown[]
}

const isTikTokRow = (row: unknown) =>
  ((row as { components?: Array<{ custom_id?: string }> }).components ?? []).some((c) =>
    c.custom_id?.startsWith('tt:'),
  )

/**
 * The message with its TikTok block redrawn from the choice: the field in
 * the first embed and the TikTok rows. Everything else stays as it was.
 */
export function redrawBlock<M extends MessageLike>(
  message: M,
  articleId: number | string,
  c: TikTokChoice,
  post: boolean,
): M {
  const [first, ...rest] = message.embeds ?? []
  const fields = (first?.fields ?? []).filter((f) => f.name !== FIELD_NAME)
  const at = (first?.fields ?? []).findIndex((f) => f.name === FIELD_NAME)
  const field = tiktokField(c)
  if (at >= 0) fields.splice(at, 0, field)
  else fields.push(field)
  return {
    ...message,
    embeds: [{ ...(first ?? {}), fields }, ...rest],
    components: [
      ...(message.components ?? []).filter((r) => !isTikTokRow(r)),
      ...tiktokRows(articleId, c, post),
    ],
  }
}
