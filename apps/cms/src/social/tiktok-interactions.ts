// Clicks in the TikTok block of a Discord card (tiktok-block.ts): custom ids
// `tt:<action>:<articleId>`. Called by scout/interactions.ts once Discord's
// signature and the owner are checked. Answers within Discord's 3 seconds:
// no TikTok call here, the creator info was saved with the card.

import type { Payload } from 'payload'
import { InteractionType, ResponseType, ephemeral, modalValues } from '../scout/discord-bot'
import { getRow, queueSocialPost, saveRow } from './post'
import {
  applyPick,
  choiceProblem,
  isDraft,
  PRIVACY_LABEL,
  redrawBlock,
  type TikTokChoice,
} from './tiktok-block'

export interface TikTokInteraction {
  type: number
  data?: {
    custom_id?: string
    values?: string[]
    components?: Array<{ components?: Array<{ custom_id?: string; value?: string }> }>
  }
  message?: {
    embeds?: Array<Record<string, unknown>>
    components?: unknown[]
  }
}

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })

const hasPostButton = (components?: unknown[]) =>
  JSON.stringify(components ?? []).includes('"tt:post:')

export async function handleTikTokInteraction(
  payload: Payload,
  i: TikTokInteraction,
): Promise<Response> {
  const [, action, idRaw] = (i.data?.custom_id ?? '').split(':')
  const articleId = Number(idRaw)
  const row = Number.isFinite(articleId) ? await getRow(payload, articleId, 'tiktok') : null
  if (!row || row.status !== 'offered' || !row.options)
    return json(ephemeral('This TikTok card is closed (already posted or skipped).'))
  const choice = row.options as TikTokChoice
  const message = i.message ?? {}
  const post = hasPostButton(message.components)
  const redraw = (c: TikTokChoice) =>
    json({
      type: ResponseType.UPDATE_MESSAGE,
      data: redrawBlock(message as never, articleId, c, post),
    })

  if (i.type === InteractionType.COMPONENT && (action === 'priv' || action === 'opts')) {
    const next = applyPick(choice, action, i.data?.values ?? [])
    await saveRow(payload, articleId, 'tiktok', { options: next })
    return redraw(next)
  }

  if (i.type === InteractionType.COMPONENT && action === 'text') {
    return json({
      type: ResponseType.MODAL,
      data: {
        custom_id: `tt:textmodal:${articleId}`,
        title: 'TikTok text',
        components: [
          {
            type: 1,
            components: [
              {
                type: 4,
                custom_id: 'title',
                style: 1,
                label: 'Title',
                required: false,
                max_length: 90,
                value: choice.title,
              },
            ],
          },
          {
            type: 1,
            components: [
              {
                type: 4,
                custom_id: 'description',
                style: 2,
                label: 'Description (hashtags included)',
                required: false,
                max_length: 2000,
                value: choice.description,
              },
            ],
          },
        ],
      },
    })
  }

  if (i.type === InteractionType.MODAL_SUBMIT && action === 'textmodal') {
    const v = modalValues(i.data)
    const next: TikTokChoice = {
      ...choice,
      title: v.title ?? choice.title,
      description: v.description ?? choice.description,
      textEdited: true,
    }
    await saveRow(payload, articleId, 'tiktok', { options: next })
    return redraw(next)
  }

  if (i.type === InteractionType.COMPONENT && action === 'post') {
    if (!choice.privacy)
      return json(
        ephemeral(
          isDraft(choice)
            ? 'Pick "Send to my TikTok drafts" first.'
            : 'Pick a TikTok visibility first.',
        ),
      )
    const problem = choiceProblem(choice)
    if (problem) return json(ephemeral(problem))
    await queueSocialPost(payload, articleId, { delayMs: 0, networks: ['tiktok'] })
    const [first, ...rest] = (message.embeds ?? []) as Array<Record<string, unknown>>
    return json({
      type: ResponseType.UPDATE_MESSAGE,
      data: {
        embeds: [
          {
            ...(first ?? {}),
            color: 0x10b981,
            footer: {
              text:
                choice.privacy === 'DRAFT'
                  ? 'Sent to your TikTok drafts: open the notification in the TikTok app to post it (a minute or two).'
                  : `Sent to TikTok (${PRIVACY_LABEL[choice.privacy]}). It can take a few minutes to show on the profile.`,
            },
          },
          ...rest,
        ],
        components: [],
      },
    })
  }

  return json(ephemeral('Unknown TikTok action.'))
}

/** For the draft card's "Publier": what TikTok will do, or why it can't. */
export async function tiktokOnPublish(
  payload: Payload,
  articleId: number,
): Promise<{ problem?: string; status: string }> {
  const row = await getRow(payload, articleId, 'tiktok')
  const choice = row?.status === 'offered' ? (row.options as TikTokChoice | null) : null
  if (!choice?.privacy) return { status: '' }
  const problem = choiceProblem(choice)
  if (problem) return { problem, status: '' }
  if (choice.privacy === 'DRAFT')
    return { status: ' · TikTok : brouillon dans ton TikTok, dans ~3 min' }
  return { status: ` · TikTok : ${PRIVACY_LABEL[choice.privacy]}, dans ~3 min` }
}
