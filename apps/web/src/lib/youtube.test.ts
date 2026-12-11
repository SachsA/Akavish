import { describe, expect, it } from 'vitest'
import { firstVideo, isVideoList, youtubeEmbed, youtubeId } from './youtube'

const ID = 'QdBZY2fkU-0'
const link = (url: string, text = 'Trailer') => ({
  type: 'link',
  fields: { url },
  children: [{ type: 'text', text }],
})
const text = (t: string) => ({ type: 'text', text: t })

describe('youtubeId', () => {
  it('reads every kind of YouTube URL', () => {
    for (const url of [
      `https://www.youtube.com/watch?v=${ID}`,
      `https://youtube.com/watch?v=${ID}&t=30s`,
      `https://m.youtube.com/watch?v=${ID}`,
      `https://youtu.be/${ID}`,
      `https://youtu.be/${ID}?si=abc`,
      `https://www.youtube.com/embed/${ID}`,
      `https://www.youtube.com/shorts/${ID}`,
      `https://www.youtube-nocookie.com/embed/${ID}`,
    ])
      expect(youtubeId(url)).toBe(ID)
  })

  it('refuses anything else', () => {
    expect(youtubeId('https://www.youtube.com/@rockstargames')).toBeNull()
    expect(youtubeId('https://notyoutube.com/watch?v=' + ID)).toBeNull()
    expect(youtubeId('https://www.youtube.com/watch?v=short')).toBeNull()
    expect(youtubeId('/game/gta-6')).toBeNull()
    expect(youtubeId(null)).toBeNull()
  })

  it('plays in the privacy-enhanced player', () => {
    expect(youtubeEmbed(ID)).toBe(`https://www.youtube-nocookie.com/embed/${ID}?autoplay=1&rel=0`)
  })
})

describe('isVideoList', () => {
  it('a Watch list: text then one YouTube link per item', () => {
    expect(
      isVideoList({
        type: 'list',
        children: [
          {
            type: 'listitem',
            children: [text('Rockstar Games: '), link(`https://youtu.be/${ID}`, 'Trailer 3')],
          },
          { type: 'listitem', children: [link(`https://www.youtube.com/watch?v=${ID}`)] },
        ],
      }),
    ).toBe(true)
  })

  it('not a list of sources, nor a recap line with its trailer at the end', () => {
    expect(
      isVideoList({
        type: 'list',
        children: [{ type: 'listitem', children: [text('IGN: '), link('https://ign.com/x')] }],
      }),
    ).toBe(false)
    expect(
      isVideoList({
        type: 'list',
        children: [
          {
            type: 'listitem',
            children: [
              link('/game/bioshock', 'BioShock'),
              text(': a remake. '),
              link(`https://youtu.be/${ID}`),
            ],
          },
        ],
      }),
    ).toBe(false)
  })
})

describe('firstVideo', () => {
  it('finds the trailer of a line', () => {
    const item = {
      type: 'listitem',
      children: [link('/game/x', 'X'), text(': y. '), link(`https://youtu.be/${ID}`)],
    }
    expect(firstVideo(item)?.id).toBe(ID)
    expect(firstVideo({ type: 'listitem', children: [text('nothing')] })).toBeNull()
  })
})
