import type { Payload } from 'payload'
import { beforeEach, describe, expect, it } from 'vitest'
import { addTrailers, highlightGames, linkItemTrailers, listedGames } from './trailers'
import { toLexical } from './draft-prompt'
import {
  channelMatches,
  findTrailers,
  pickTrailer,
  resetYoutubeQuota,
  showName,
  type YtVideo,
  channelFromHeadline,
} from './youtube'

const v = (
  id: string,
  title: string,
  channelId = 'UCaaaaaaaaaaaaaaaaaaaaaa',
  channelTitle = 'X',
): YtVideo => ({
  id,
  title,
  channelId,
  channelTitle,
  publishedAt: '2026-12-04T20:00:00Z',
  url: `https://www.youtube.com/watch?v=${id}`,
})

describe('pickTrailer', () => {
  it('the game in the title, a trailer first', () => {
    const videos = [
      v('a', 'Thief: The Dark Project Remastered - Gameplay'),
      v('b', 'Thief: The Dark Project Remastered | Official Launch Trailer'),
      v('c', 'Metro 2039 - Reveal'),
    ]
    expect(pickTrailer('Thief: The Dark Project Remastered', videos)?.id).toBe('b')
    expect(pickTrailer('Metro 2039', videos)?.id).toBe('c')
  })
  it('never a whole show, a stream or a reaction; nothing for a name too short', () => {
    expect(
      pickTrailer('Light No Fire', [
        v('a', 'PC Gaming Show 2026 Full Show (Light No Fire, Metro…)'),
        v('b', 'Light No Fire trailer reaction'),
      ]),
    ).toBeNull()
    expect(pickTrailer('Ys', [v('a', 'Ys trailer')])).toBeNull()
  })
  it('accents and punctuation aside', () => {
    expect(
      pickTrailer('Leviatán Rising', [v('a', 'LEVIATAN RISING – Announcement Trailer')])?.id,
    ).toBe('a')
  })
})

describe('channelMatches', () => {
  it("the company's own channel, a plain suffix allowed", () => {
    expect(channelMatches('Ubisoft North America', 'Ubisoft')).toBe(true)
    expect(channelMatches('Team17 Games', 'Team17')).toBe(true)
    expect(channelMatches('Naughty Dog', 'Naughty Dog')).toBe(true)
    expect(channelMatches('Ubisoft', 'Ubisoft Montreal')).toBe(true)
  })
  it('not a fan, news or reupload channel', () => {
    expect(channelMatches('Ubisoft Fan Trailers', 'Ubisoft')).toBe(false)
    expect(channelMatches('IGN', 'Naughty Dog')).toBe(false)
    expect(channelMatches('Naughty Dog Reacts', 'Naughty Dog')).toBe(false)
  })
})

describe('findTrailers', () => {
  beforeEach(() => resetYoutubeQuota())
  const NIGHTDIVE = 'UCnightdive000000000000a'
  const SHOW = 'UCshow0000000000000000aa'
  const companies: Array<Record<string, unknown>> = [{ id: 1, name: 'Nightdive Studios' }]
  const updates: Array<Record<string, unknown>> = []
  const payload = {
    find: async ({ collection }: { collection: string }) => ({
      docs: collection === 'companies' ? companies : [],
    }),
    update: async ({ data }: { data: Record<string, unknown> }) => {
      updates.push(data)
      Object.assign(companies[0], data)
      return {}
    },
  } as unknown as Payload
  const calls: string[] = []
  const fetchImpl = async (url: string) => {
    calls.push(url)
    const u = new URL(url)
    const path = u.pathname.split('/').pop()
    if (path === 'search' && u.searchParams.get('type') === 'channel')
      return Response.json({
        items: [{ id: { channelId: NIGHTDIVE }, snippet: { title: 'Nightdive Studios' } }],
      })
    if (path === 'playlistItems') {
      const list = u.searchParams.get('playlistId')
      const item = (id: string, title: string, ch: string) => ({
        snippet: {
          title,
          publishedAt: '2026-12-04T20:10:00Z',
          channelId: ch,
          channelTitle: 'c',
          resourceId: { videoId: id },
        },
      })
      if (list === `UU${NIGHTDIVE.slice(2)}`)
        return Response.json({
          items: [item('t1', 'Thief: The Dark Project Remastered - Launch Trailer', NIGHTDIVE)],
        })
      if (list === `UU${SHOW.slice(2)}`)
        return Response.json({
          items: [
            item('t2', 'The Talos Principle 3 - World Premiere Trailer | PC Gaming Show', SHOW),
          ],
        })
      return Response.json({ items: [] })
    }
    if (path === 'search')
      return Response.json({
        items: [
          {
            id: { videoId: 'x1' },
            snippet: {
              title: 'Grave Seasons Trailer',
              channelId: 'UCfan000000000000000000a',
              channelTitle: 'GameTrailersHD',
            },
          },
        ],
      })
    return new Response('', { status: 404 })
  }

  it("takes each game's trailer from its studio's, the show's or a platform's channel; a search only from them", async () => {
    const found = await findTrailers(payload, {
      key: 'k',
      fetchImpl,
      since: new Date('2026-12-04T18:00:00Z'),
      showChannels: [SHOW],
      games: [
        { game: 'Thief: The Dark Project Remastered', companies: ['Nightdive Studios'] },
        { game: 'The Talos Principle 3', companies: [] },
        { game: 'Grave Seasons', companies: [] },
      ],
    })
    expect(found.get('Thief: The Dark Project Remastered')?.id).toBe('t1')
    expect(found.get('The Talos Principle 3')?.id).toBe('t2')
    // Found by a search, but on a reupload channel: left out.
    expect(found.has('Grave Seasons')).toBe(false)
    // The studio's channel was found once and kept on its Company.
    expect(updates[0]).toMatchObject({ youtubeChannelId: NIGHTDIVE })
    expect(calls.every((c) => c.includes('key=k'))).toBe(true)
  })

  it('without a key, nothing is asked', async () => {
    calls.length = 0
    expect(
      (
        await findTrailers(payload, {
          fetchImpl,
          since: new Date(),
          games: [{ game: 'A game', companies: [] }],
        })
      ).size,
    ).toBe(0)
    expect(calls).toHaveLength(0)
  })
})

describe('a recap with its trailers', () => {
  const content = toLexical(
    [
      { type: 'paragraph', text: 'The show had 15 premieres.' },
      {
        type: 'list',
        items: [
          '**Metro 2039** · Feb 4. 4A Games’ new Metro.',
          '**Grave Seasons** · March 9. A farming game.',
        ],
      },
    ],
    [{ name: 'PC Gamer', url: 'https://pcgamer.com/x', title: 'Everything announced' }],
    [
      {
        title: 'PC Gaming Show 2026',
        channel: 'PC Gamer',
        url: 'https://www.youtube.com/watch?v=show',
      },
    ],
  )

  it('reads the games listed in bold', () => {
    expect(listedGames(content)).toEqual(['Metro 2039', 'Grave Seasons'])
  })

  it('links each trailer at the end of its item, not again in Watch, once', () => {
    const trailers = new Map([
      [
        'Metro 2039',
        {
          url: 'https://www.youtube.com/watch?v=m',
          title: 'Metro 2039 Reveal Trailer',
          channelTitle: 'Deep Silver',
        },
      ],
    ])
    const out = addTrailers(content, trailers) as {
      root: { children: Array<Record<string, unknown>> }
    }
    const json = JSON.stringify(out)
    expect(json).toContain('"text":"▶ Trailer"')
    const kids = out.root.children
    const watch = kids.findIndex((n) => JSON.stringify(n).includes('"text":"Watch"'))
    expect(JSON.stringify(kids[watch + 1])).not.toContain('Metro 2039 Reveal Trailer')
    expect(JSON.stringify(kids[watch + 1])).toContain('PC Gaming Show 2026')
    // Again: nothing doubled.
    const twice = JSON.stringify(addTrailers(out, trailers))
    expect(twice.split('watch?v=m').length).toBe(json.split('watch?v=m').length)
    // None found: unchanged.
    expect(addTrailers(content, new Map())).toBe(content)
  })
})

describe('linkItemTrailers', () => {
  const t = (s: string, format = 0) => ({ type: 'text', text: s, format })
  const li = (...children: unknown[]) => ({ type: 'listitem', children })
  const content = {
    root: {
      type: 'root',
      children: [
        {
          type: 'list',
          children: [
            li(t('BioShock Memento Mori: the next BioShock, no date.')),
            li(t('BioShock: a remake of the first game, early 2028.')),
            li(t('Metro 2039 · 4 February 2027')),
            li(t('Best RPG: The Blood of Dawnwalker.')),
            li(t('Star Wars: Zero Company gets a date.')),
          ],
        },
      ],
    },
  }
  const trailers = [
    { names: ['BioShock Memento Mori'], url: 'https://youtu.be/mm' },
    { names: ['BioShock Remake', 'BioShock'], url: 'https://youtu.be/re' },
    { names: ['Metro 2039'], url: 'https://youtu.be/me' },
    { names: ['The Blood of Dawnwalker'], url: 'https://youtu.be/bd' },
    { names: ['Star Wars: KOTOR Remake'], url: 'https://youtu.be/kr' },
  ]
  const items = (c: unknown) =>
    (
      c as { root: { children: Array<{ children: Array<{ children: unknown[] }> }> } }
    ).root.children[0].children.map((i) => JSON.stringify(i.children))

  it('puts each trailer in the line of its announcement, no list of its own', () => {
    const { content: out, linked } = linkItemTrailers(content, trailers)
    const [mm, re, me, bd, sw] = items(out)
    expect(mm).toContain('youtu.be/mm')
    expect(re).toContain('youtu.be/re')
    expect(re).not.toContain('youtu.be/mm')
    expect(me).toContain('▶ Trailer')
    // An award: the game after the colon.
    expect(bd).toContain('youtu.be/bd')
    // Another Star Wars game: not the KOTOR trailer.
    expect(sw).not.toContain('youtu.be')
    expect(linked).toHaveLength(4)
    expect(JSON.stringify(out)).not.toContain('Watch')
    // Again: nothing doubled.
    expect(linkItemTrailers(out, trailers).linked).toEqual([])
  })
})

describe('highlightGames', () => {
  const t = (s: string, format = 0) => ({ type: 'text', text: s, format })
  const yt = (url: string, label = 'Trailer') => ({
    type: 'link',
    children: [t(label)],
    fields: { linkType: 'custom', url },
  })
  const li = (...children: unknown[]) => ({ type: 'listitem', children })
  const content = {
    root: {
      type: 'root',
      children: [
        {
          type: 'list',
          children: [
            li(
              t('BioShock Memento Mori: the next BioShock, no date.'),
              t(' · '),
              yt('https://youtu.be/mm'),
            ),
            li(t('Best RPG: The Blood of Dawnwalker.')),
            li(t('Secret Level: season 2 teased.')),
            li(t('Metro 2039', 1), t(' · Feb 4.')),
            li(t('PC Gamer: '), yt('https://pcgamer.com/x', 'Everything announced')),
          ],
        },
      ],
    },
  }
  const games = [
    { names: ['BioShock Memento Mori'], slug: 'bioshock-memento-mori' },
    { names: ['The Blood of Dawnwalker'], slug: 'the-blood-of-dawnwalker' },
    { names: ['Metro 2039'], slug: 'metro-2039' },
  ]
  const items = (c: unknown) =>
    (
      c as { root: { children: Array<{ children: Array<{ children: unknown[] }> }> } }
    ).root.children[0].children.map((i) => i.children)

  it('puts the game in bold, linking its page, and the trailer discreet', () => {
    const out = highlightGames(content, games)
    const [bio, rpg, secret, metro, source] = items(out)
    expect(bio[0]).toMatchObject({
      type: 'link',
      fields: { url: '/game/bioshock-memento-mori' },
      children: [{ text: 'BioShock Memento Mori', format: 1 }],
    })
    expect(bio[1]).toMatchObject({ text: ': the next BioShock, no date.' })
    expect(JSON.stringify(bio)).toContain('"text":" "')
    expect(JSON.stringify(bio)).toContain('▶ Trailer')
    expect(JSON.stringify(bio)).not.toContain(' · ')
    // An award: the game after the colon.
    expect(rpg[0]).toMatchObject({ text: 'Best RPG: ' })
    expect(rpg[1]).toMatchObject({ fields: { url: '/game/the-blood-of-dawnwalker' } })
    // No known game: its subject in bold, no link.
    expect(secret[0]).toMatchObject({ text: 'Secret Level', format: 1 })
    // Already in bold (a draft's recap): now with its page.
    expect(metro[0]).toMatchObject({ type: 'link', fields: { url: '/game/metro-2039' } })
    // A source line: untouched.
    expect(source[0]).toMatchObject({ text: 'PC Gamer: ', format: 0 })
    // Again: nothing changes.
    expect(JSON.stringify(highlightGames(out, games))).toBe(JSON.stringify(out))
  })
})

describe('showName', () => {
  it('the show without its year or subtitle', () => {
    expect(showName('The Game Awards 2026')).toBe('The Game Awards')
    expect(showName('PC Gaming Show: Most Wanted 2026')).toBe('PC Gaming Show')
    expect(showName('Nintendo Direct – December 2026')).toBe('Nintendo Direct')
  })
})

describe('the show a recap headline names (12-10)', () => {
  it('its name, then shorter, until a channel by that name', async () => {
    resetYoutubeQuota()
    const asked: string[] = []
    const fake = (async (url: string) => {
      const q = new URL(url).searchParams.get('q') ?? ''
      asked.push(q)
      return Response.json({
        items:
          q === 'Day of the Devs'
            ? [{ id: { channelId: 'UCdotd' }, snippet: { title: 'Day of the Devs' } }]
            : [{ id: { channelId: 'UCx' }, snippet: { title: 'Something Else' } }],
      })
    }) as never
    expect(
      await channelFromHeadline(
        fake,
        'k',
        'Day of the Devs TGA edition: Salt and Sacrilege announced among 21 indie games',
      ),
    ).toBe('UCdotd')
    expect(asked).toEqual(['Day of the Devs TGA edition', 'Day of the Devs TGA', 'Day of the Devs'])
    asked.length = 0
    expect(await channelFromHeadline(fake, 'k', 'Every reveal: a recap')).toBeNull()
    expect(asked.length).toBeLessThanOrEqual(4)
  })
})
