import { describe, expect, it } from 'vitest'
import { coverFit, eyebrow, titleSize, wholeCover } from './card'
import { socialConfig } from './config'
import { oauthHeader, pageAccess, resetPageCache } from './networks'
import {
  cardSig,
  cardUrl,
  checkCardSig,
  excluded,
  instagramSlot,
  networkOn,
  reportLine,
  encodedUrl,
  retryButtons,
  retryClicked,
} from './post'
import {
  discordAnnouncement,
  facebookMessage,
  hashtag,
  hashtags,
  instagramCaption,
  tiktokText,
  xText,
  type SocialArticle,
} from './text'
import { authorizeUrl, checkState, photoBody, signState } from './tiktok'
import {
  applyPick,
  choiceProblem,
  consentLine,
  redrawBlock,
  tiktokField,
  tiktokRows,
  type TikTokChoice,
} from './tiktok-block'

const A: SocialArticle = {
  id: 12,
  title: 'Ghost of Yōtei gets a New Game+ mode next week',
  excerpt: 'Sucker Punch adds New Game+ and a harder difficulty on December 15.',
  category: 'news',
  game: 'Ghost of Yōtei',
  url: 'https://akavish.gg/article/ghost-of-yotei-new-game-plus',
  coverUrl: 'https://media.akavish.gg/ghost.webp',
}

describe('text', () => {
  it('hashtags', () => {
    expect(hashtag('Ghost of Yōtei')).toBe('GhostOfYotei')
    expect(hashtag('EA SPORTS FC 26')).toBe('EASPORTSFC26')
    expect(hashtag('!!!')).toBe('')
    expect(hashtags({ game: 'Counter-Strike 2', category: 'esport' })).toEqual([
      '#CounterStrike2',
      '#esports',
      '#gaming',
      '#gamingnews',
    ])
    expect(hashtags({ game: null, category: 'news' })).toEqual(['#gaming', '#gamingnews'])
  })
  it('discord embed', () => {
    const m = discordAnnouncement(A)
    expect(m.allowed_mentions).toEqual({ parse: [] })
    expect(m.embeds[0]).toMatchObject({
      title: A.title,
      url: A.url,
      image: { url: A.coverUrl },
      footer: { text: 'News · akavish.gg' },
    })
  })
  it('facebook, instagram, tiktok, x', () => {
    expect(facebookMessage(A)).toBe(A.excerpt)
    expect(facebookMessage({ ...A, excerpt: null })).toBe(A.title)
    const ig = instagramCaption(A)
    expect(ig.startsWith(A.title)).toBe(true)
    expect(ig).toContain('link in bio')
    expect(ig).toContain('#GhostOfYotei')
    expect(ig).not.toContain('https://')
    const tt = tiktokText({ ...A, title: 'x'.repeat(120) })
    expect(tt.title.length).toBe(90)
    expect(tt.description).toContain('Full story: link in bio')
    const x = xText({ ...A, title: 'y'.repeat(400) })
    expect(x.endsWith(`\n\n${A.url}`)).toBe(true)
    expect(x.length - A.url.length + 23).toBeLessThanOrEqual(280)
  })
})

describe('card', () => {
  it('eyebrow and title size', () => {
    expect(eyebrow('review', 8.5)).toBe('Review · 8.5/10')
    expect(eyebrow('conference')).toBe('Showcase')
    expect(eyebrow(null)).toBe('News')
    expect(eyebrow('review', 9, 'fr')).toBe('Test · 9/10')
    expect(eyebrow('news', null, 'fr')).toBe('Actu')
    expect(titleSize('short', 'og')).toBe(60)
    expect(titleSize('short', 'tt')).toBeGreaterThan(titleSize('x'.repeat(120), 'tt'))
  })
  it('signed URLs', () => {
    const cfg = { serverUrl: 'https://cms.akavish.gg', secret: 's3cret' }
    const url = cardUrl(cfg, 42, 'tt', 'v1')
    expect(url).toMatch(
      /^https:\/\/cms\.akavish\.gg\/api\/social\/card\/42\/tt\/[0-9a-f]{24}\.jpg\?v=v1$/,
    )
    expect(checkCardSig('s3cret', '42', 'tt', cardSig('s3cret', 42, 'tt'))).toBe(true)
    expect(checkCardSig('s3cret', '43', 'tt', cardSig('s3cret', 42, 'tt'))).toBe(false)
    expect(checkCardSig('s3cret', '42', 'ig', cardSig('s3cret', 42, 'tt'))).toBe(false)
    expect(checkCardSig('other', '42', 'tt', cardSig('s3cret', 42, 'tt'))).toBe(false)
    expect(checkCardSig('s3cret', '42', 'tt', 'short')).toBe(false)
  })
})

describe('config and rules', () => {
  it('networks need their variables', () => {
    expect(socialConfig({})).toMatchObject({ webUrl: 'http://localhost:3000' })
    expect(socialConfig({}).meta).toBeUndefined()
    const c = socialConfig({
      META_SYSTEM_TOKEN: 't',
      TIKTOK_CLIENT_KEY: 'k',
      X_API_KEY: 'a',
      SOCIAL_DISCORD_WEBHOOK_URL: ' https://discord.com/api/webhooks/1/x ',
    })
    expect(c.meta).toEqual({ token: 't', instagramId: undefined, version: 'v24.0' })
    expect(socialConfig({ META_SYSTEM_TOKEN: 't', META_PAGE_ID: '9' }).meta?.pageId).toBe('9')
    expect(c.tiktok).toBeUndefined()
    expect(c.x).toBeUndefined()
    expect(c.discordWebhook).toBe('https://discord.com/api/webhooks/1/x')
  })
  it('switches default on, X off', () => {
    expect(networkOn({}, 'instagram')).toBe(true)
    expect(networkOn({}, 'x')).toBe(false)
    expect(networkOn({ networks: { x: true, facebook: false } }, 'x')).toBe(true)
    expect(networkOn({ networks: { facebook: false } }, 'facebook')).toBe(false)
  })
  it('esport results stay off', () => {
    expect(excluded({ esportKind: 'result' })).toBeTruthy()
    expect(excluded({ esportKind: 'final' })).toBeNull()
    expect(excluded(null)).toBeNull()
  })
  it('report line', () => {
    const line = reportLine(
      [
        { network: 'discord', status: 'posted' },
        { network: 'instagram', status: 'posted', url: 'https://instagram.com/p/1' },
        { network: 'facebook', status: 'failed', detail: 'Facebook 400: bad' },
        { network: 'tiktok', status: 'processing' },
      ],
      'Title',
    )
    expect(
      reportLine(
        [
          {
            network: 'tiktok',
            status: 'failed',
            detail: 'url_ownership_unverified see https://developers.tiktok.com/doc/x',
          },
        ],
        'T',
      ),
    ).toContain('see <https://developers.tiktok.com/doc/x>')
    expect(line).toBe(
      '📣 **Réseaux** · « Title » : Discord ✅ · [Instagram](<https://instagram.com/p/1>) ✅ · Facebook ❌ Facebook 400: bad · TikTok ⏳ (en cours chez TikTok)',
    )
  })
})

describe('X signature', () => {
  it('matches the reference example (OAuth 1.0a)', () => {
    const header = oauthHeader(
      {
        apiKey: 'xvz1evFS4wEEPTGEFPHBog',
        apiSecret: 'kAcSOqF21Fu85e7zjz7ZN2U4ZRhfV3WpwPAoE3Z7kBw',
        accessToken: '370773112-GmHxMAgYyLbNEtIKZeRNFsMKPR9EyMZeS9weJAEb',
        accessSecret: 'LswwdoUaIvS8ltyTt5jkRh4J50vUPVVHtR2YPi5kE',
      },
      'POST',
      'https://api.twitter.com/1.1/statuses/update.json?include_entities=true',
      'kYjzVBB8Y0ZFabxSWbWovY3uYSQ2pTgmZeNu2VS4cg',
      '1318622958',
      { status: 'Hello Ladies + Gentlemen, a signed OAuth request!' },
    )
    expect(header).toContain('oauth_signature="hCtSmYh%2BiHYCEqBWrE7C7hYmtUk%3D"')
  })
})

describe('tiktok', () => {
  it('state is signed and expires', () => {
    const s = signState('k', 1_000_000)
    expect(checkState('k', s, 1_000_000 + 60_000)).toBe(true)
    expect(checkState('k', s, 1_000_000 + 16 * 60_000)).toBe(false)
    expect(checkState('other', s, 1_000_000)).toBe(false)
    expect(checkState('k', null)).toBe(false)
  })
  it('authorize URL', () => {
    const u = new URL(
      authorizeUrl(
        {
          ...socialConfig({
            TIKTOK_CLIENT_KEY: 'ck',
            TIKTOK_CLIENT_SECRET: 'cs',
            TIKTOK_MODE: 'direct',
            SERVER_URL: 'https://cms.akavish.gg',
          }),
        },
        'st',
      ),
    )
    expect(u.searchParams.get('client_key')).toBe('ck')
    expect(u.searchParams.get('scope')).toBe('user.info.basic,video.publish')
    // Draft mode by default (2026-12-18): uploads to the inbox.
    const draft = new URL(
      authorizeUrl(socialConfig({ TIKTOK_CLIENT_KEY: 'ck', TIKTOK_CLIENT_SECRET: 'cs' }), 'st'),
    )
    expect(draft.searchParams.get('scope')).toBe('user.info.basic,video.upload')
    expect(u.searchParams.get('redirect_uri')).toBe(
      'https://cms.akavish.gg/api/social/tiktok/callback',
    )
  })
  it('photo body', () => {
    expect(
      photoBody({
        title: 'T',
        description: 'D',
        privacy: 'SELF_ONLY',
        allowComments: false,
        autoMusic: true,
        yourBrand: true,
        brandedContent: false,
        imageUrl: 'https://cms.akavish.gg/x.jpg',
      }),
    ).toEqual({
      media_type: 'PHOTO',
      post_mode: 'DIRECT_POST',
      post_info: {
        title: 'T',
        description: 'D',
        privacy_level: 'SELF_ONLY',
        disable_comment: true,
        auto_add_music: true,
        brand_content_toggle: false,
        brand_organic_toggle: true,
      },
      source_info: {
        source: 'PULL_FROM_URL',
        photo_cover_index: 0,
        photo_images: ['https://cms.akavish.gg/x.jpg'],
      },
    })
  })
})

describe('tiktok draft mode', () => {
  const draft: TikTokChoice = {
    title: 'Title',
    description: 'Text',
    creator: {
      nickname: 'Akavish',
      username: '',
      privacyOptions: ['DRAFT'],
      commentDisabled: false,
    },
  }
  it('one choice, no default, no options menu', () => {
    const rows = tiktokRows(7, draft, true) as Array<{ components: Array<Record<string, unknown>> }>
    const menu = rows[0].components[0] as { options: Array<{ value: string; default: boolean }> }
    expect(menu.options).toEqual([
      { label: 'Send to my TikTok drafts', value: 'DRAFT', default: false },
    ])
    expect(JSON.stringify(rows)).not.toContain('tt:opts:')
    expect(JSON.stringify(rows)).toContain('Send to TikTok drafts')
    expect(tiktokField(draft).value).toContain('nothing sent to TikTok')
    expect(tiktokField({ ...draft, privacy: 'DRAFT' }).value).toContain('sent to your TikTok inbox')
  })
  it('the draft body', () => {
    const b = photoBody({
      title: 'T',
      description: 'D',
      privacy: 'DRAFT',
      allowComments: false,
      autoMusic: false,
      yourBrand: false,
      brandedContent: false,
      imageUrl: 'https://cms.akavish.gg/x.jpg',
    })
    expect(b).toEqual({
      media_type: 'PHOTO',
      post_mode: 'MEDIA_UPLOAD',
      post_info: { title: 'T', description: 'D' },
      source_info: {
        source: 'PULL_FROM_URL',
        photo_cover_index: 0,
        photo_images: ['https://cms.akavish.gg/x.jpg'],
      },
    })
  })
})

describe('tiktok block', () => {
  const base: TikTokChoice = {
    title: 'Title',
    description: 'Text',
    creator: {
      nickname: 'Akavish',
      username: 'akavish.gg',
      privacyOptions: ['PUBLIC_TO_EVERYONE', 'FOLLOWER_OF_CREATOR', 'SELF_ONLY'],
      commentDisabled: false,
    },
  }
  it('no default visibility; empty = no TikTok', () => {
    const rows = tiktokRows(7, base) as Array<{ components: Array<Record<string, unknown>> }>
    const menu = rows[0].components[0] as {
      custom_id: string
      min_values: number
      options: Array<{ default: boolean }>
    }
    expect(menu.custom_id).toBe('tt:priv:7')
    expect(menu.min_values).toBe(0)
    expect(menu.options.every((o) => !o.default)).toBe(true)
    const opts = rows[1].components[0] as { options: Array<{ value: string; default: boolean }> }
    expect(opts.options.map((o) => o.value)).toEqual(['comments', 'music', 'brand', 'branded'])
    expect(opts.options.every((o) => !o.default)).toBe(true)
    expect(JSON.stringify(rows)).not.toContain('tt:post:')
    expect(JSON.stringify(tiktokRows(7, base, true))).toContain('tt:post:7')
    expect(tiktokField(base).value).toContain('not posted on TikTok')
    expect(tiktokField(base).value).toContain('@akavish.gg')
  })
  it('comments not offered when the account turned them off', () => {
    const c = { ...base, creator: { ...base.creator!, commentDisabled: true } }
    const rows = tiktokRows(7, c) as Array<{
      components: Array<{ options: Array<{ value: string }> }>
    }>
    expect(rows[1].components[0].options.map((o) => o.value)).not.toContain('comments')
    expect(applyPick(c, 'opts', ['comments']).comments).toBe(false)
  })
  it('disclosure labels and consent', () => {
    expect(consentLine({})).toContain('Music Usage Confirmation')
    expect(consentLine({})).not.toContain('Branded Content Policy')
    expect(consentLine({ branded: true })).toContain('Branded Content Policy')
    const brand = applyPick(base, 'opts', ['brand'])
    expect(tiktokField(brand).value).toContain('"Promotional content"')
    const both = applyPick(base, 'opts', ['brand', 'branded'])
    expect(tiktokField(both).value).toContain('"Paid partnership"')
  })
  it('branded content is never private', () => {
    const priv = applyPick(base, 'priv', ['SELF_ONLY'])
    expect(priv.privacy).toBe('SELF_ONLY')
    const branded = applyPick(priv, 'opts', ['branded'])
    expect(branded.privacy).toBe('PUBLIC_TO_EVERYONE')
    const rows = tiktokRows(7, branded) as Array<{
      components: Array<{ options: Array<{ value: string }> }>
    }>
    expect(rows[0].components[0].options.map((o) => o.value)).not.toContain('SELF_ONLY')
    expect(choiceProblem({ ...branded, privacy: 'SELF_ONLY' })).toMatch(/cannot be set to private/)
    expect(applyPick(branded, 'priv', []).privacy).toBeNull()
  })
  it('redraws only its own part', () => {
    const message = {
      embeds: [
        { title: 'Draft', fields: [{ name: 'Score', value: '80' }, tiktokField(base)] },
        { title: 'TikTok preview' },
      ],
      components: [
        { type: 1, components: [{ type: 2, custom_id: 'scout:publish:3' }] },
        ...tiktokRows(7, base),
      ],
    }
    const next = redrawBlock(message, 7, applyPick(base, 'priv', ['PUBLIC_TO_EVERYONE']), false)
    expect(next.embeds[0].fields!.map((f) => f.name)).toEqual(['Score', '🎵 TikTok'])
    expect(next.embeds[0].fields![1].value).toContain('Visibility: **Everyone**')
    expect(next.embeds[1]).toEqual({ title: 'TikTok preview' })
    expect(next.components).toHaveLength(4)
    expect(JSON.stringify(next.components[0])).toContain('scout:publish:3')
    expect(JSON.stringify(next.components[1])).toContain('"default":true')
  })
})

describe('Facebook Page from the system user token', () => {
  const answer = (body: unknown) => async () => Response.json(body)
  const meta = { token: 'SYS', version: 'v24.0' }
  it('the one Page it manages, else the one called Akavish', async () => {
    resetPageCache()
    expect(
      await pageAccess(
        meta,
        answer({
          data: [
            {
              id: '5',
              name: 'Akavish',
              access_token: 'PT',
              instagram_business_account: { id: 'IG' },
            },
          ],
        }),
      ),
    ).toMatchObject({ pageId: '5', token: 'PT', instagramId: 'IG' })
    resetPageCache()
    expect(
      await pageAccess(
        meta,
        answer({
          data: [
            { id: '1', name: 'Other', access_token: 'A' },
            { id: '2', name: 'akavish', access_token: 'B' },
          ],
        }),
      ),
    ).toMatchObject({ pageId: '2', token: 'B' })
    resetPageCache()
    await expect(
      pageAccess(
        meta,
        answer({
          data: [
            { id: '1', name: 'A' },
            { id: '2', name: 'B' },
          ],
        }),
      ),
    ).rejects.toThrow(/META_PAGE_ID/)
    resetPageCache()
    await expect(pageAccess(meta, answer({ data: [] }))).rejects.toThrow(/manages no Page/)
  })
  it('META_PAGE_ID when set', async () => {
    resetPageCache()
    const urls: string[] = []
    const r = await pageAccess({ ...meta, pageId: '9' }, async (url) => {
      urls.push(url)
      return Response.json({ id: '9', access_token: 'PT' })
    })
    expect(r).toMatchObject({ pageId: '9', token: 'PT' })
    expect(urls[0]).toContain('/v24.0/9?')
  })
  it('instagram: 5 minutes between two posts', () => {
    const now = new Date('2026-12-09T12:10:00Z')
    expect(instagramSlot(null, now)).toBeNull()
    expect(instagramSlot('2026-12-09T12:04:00Z', now)).toBeNull()
    expect(instagramSlot('2026-12-09T12:08:00Z', now)?.toISOString()).toBe(
      '2026-12-09T12:13:00.000Z',
    )
    expect(
      reportLine([{ network: 'instagram', status: 'queued', detail: 'dans 3 min' }], 'T'),
    ).toBe('📣 **Réseaux** · « T » : Instagram ⏳ (dans 3 min, pour espacer)')
  })
  it('a cover shown whole, like on the site', () => {
    expect(wholeCover({ width: 1920, height: 1080, format: 'jpeg' })).toBe(false)
    expect(wholeCover({ width: 938, height: 400, format: 'jpeg' })).toBe(true)
    expect(wholeCover({ width: 2400, height: 1000, format: 'jpeg' })).toBe(true)
    expect(wholeCover({ width: 1200, height: 1200, format: 'jpeg' })).toBe(true)
    expect(wholeCover({ width: 1600, height: 831, format: 'png' })).toBe(true)
    expect(wholeCover({})).toBe(false)
  })
  it('a cover in its box: cut only when its shape is close to the box', () => {
    const photo = { width: 1920, height: 1080, format: 'jpeg' }
    // Instagram (1080×860) and TikTok (1080×1150): a 16:9 photo is shown whole.
    expect(coverFit(photo, 1080, 860)).toBe('fit')
    expect(coverFit(photo, 1080, 1150)).toBe('fit')
    expect(coverFit({ width: 2160, height: 1440, format: 'jpeg' }, 1080, 860)).toBe('fit')
    // The share image (1200×630): close enough, cut.
    expect(coverFit(photo, 1200, 630)).toBe('crop')
    expect(coverFit({ width: 1350, height: 1080, format: 'jpeg' }, 1080, 860)).toBe('crop')
    // A logo: whole and padded, whatever the box.
    expect(coverFit({ width: 1600, height: 831, format: 'png' }, 1200, 630)).toBe('whole')
  })
})

describe('encodedUrl', () => {
  it('encodes the spaces of an uploaded file name, and only once', () => {
    expect(encodedUrl('https://media.akavish.gg/Screenshot 2026-12-17 at 12.27.04.png')).toBe(
      'https://media.akavish.gg/Screenshot%202026-12-17%20at%2012.27.04.png',
    )
    expect(encodedUrl('https://media.akavish.gg/a%20b.png')).toBe(
      'https://media.akavish.gg/a%20b.png',
    )
    expect(encodedUrl('not a url')).toBeNull()
  })
})

describe('retry buttons', () => {
  it('adds one button per failed network, none when nothing failed', () => {
    expect(retryButtons([{ network: 'discord', status: 'posted' }], 7)).toEqual([])
    const rows = retryButtons(
      [
        { network: 'discord', status: 'posted' },
        { network: 'facebook', status: 'failed', detail: 'x' },
        { network: 'tiktok', status: 'failed', detail: 'y' },
        { network: 'instagram', status: 'queued', detail: 'dans 5 min' },
      ],
      7,
    ) as Array<{ components: Array<{ label: string; custom_id: string }> }>
    expect(rows[0].components.map((b) => [b.label, b.custom_id])).toEqual([
      ['🔁 Relancer Facebook', 'soc:retry:7:facebook'],
      ['🔁 Relancer TikTok', 'soc:retry:7:tiktok'],
    ])
  })

  it('greys out the clicked button only', () => {
    const rows = retryButtons(
      [
        { network: 'facebook', status: 'failed' },
        { network: 'tiktok', status: 'failed' },
      ],
      7,
    )
    const after = retryClicked(rows, 'soc:retry:7:tiktok') as Array<{
      components: Array<{ label: string; disabled?: boolean }>
    }>
    expect(after[0].components).toMatchObject([
      { label: '🔁 Relancer Facebook' },
      { label: '⏳ TikTok relancé', disabled: true },
    ])
    expect(after[0].components[0].disabled).toBeUndefined()
  })
})
