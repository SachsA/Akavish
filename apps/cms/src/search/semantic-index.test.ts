import { describe, expect, it } from 'vitest'
import {
  chunkWords,
  EMBED_DIMENSIONS,
  EMBED_MODEL,
  passagesHash,
  passagesOf,
  voyageEmbed,
  VoyageError,
} from './semantic-index'

const words = (n: number, from = 0) => Array.from({ length: n }, (_, i) => `w${from + i}`).join(' ')

const lexical = (...paragraphs: string[]) => ({
  root: {
    type: 'root',
    children: paragraphs.map((t) => ({
      type: 'paragraph',
      children: [{ type: 'text', text: t, format: 0 }],
    })),
  },
})

describe('chunkWords', () => {
  it('keeps a short text whole and cuts a long one with overlap', () => {
    expect(chunkWords('')).toEqual([])
    expect(chunkWords('a  b\nc')).toEqual(['a b c'])
    const chunks = chunkWords(words(700), 300, 50)
    expect(chunks).toHaveLength(3)
    expect(chunks[0].split(' ')).toHaveLength(300)
    // 250 new words a chunk: the second starts at w250, the last ends at w699.
    expect(chunks[1].startsWith('w250 ')).toBe(true)
    expect(chunks[2].endsWith('w699')).toBe(true)
  })
})

describe('passagesOf', () => {
  const article = {
    id: 1,
    title: 'Geralt will not be playable in The Witcher 4',
    excerpt: 'CD Projekt Red confirms Ciri leads.',
    content: lexical('First paragraph.', words(400)),
    game: { name: 'The Witcher 4' },
    tags: [{ name: 'RPG' }, { name: 'CD Projekt Red' }, 7],
    fr: {
      title: 'Geralt ne sera pas jouable dans The Witcher 4',
      excerpt: 'CD Projekt Red confirme.',
      content: lexical('Premier paragraphe.'),
      status: 'auto',
    },
  }

  it('starts with a header: title, excerpt, game, tags', () => {
    const en = passagesOf(article, 'en')
    expect(en[0]).toEqual({
      locale: 'en',
      position: 0,
      text: 'Geralt will not be playable in The Witcher 4\nCD Projekt Red confirms Ciri leads.\nGame: The Witcher 4\nTags: RPG, CD Projekt Red',
    })
    expect(en.length).toBeGreaterThan(2)
    expect(en[1].text.startsWith('First paragraph.')).toBe(true)
    expect(en.map((p) => p.position)).toEqual(en.map((_, i) => i))
  })

  it('has French passages only once translated', () => {
    const fr = passagesOf(article, 'fr')
    expect(fr[0].text.split('\n')[2]).toBe('Jeu: The Witcher 4')
    expect(fr).toHaveLength(2)
    expect(passagesOf({ ...article, fr: { ...article.fr, status: 'pending' } }, 'fr')).toEqual([])
    expect(passagesOf({ ...article, fr: null }, 'fr')).toEqual([])
  })

  it('hashes the text: same passages, same hash', () => {
    const a = passagesHash(passagesOf(article, 'en'))
    expect(passagesHash(passagesOf(article, 'en'))).toBe(a)
    expect(passagesHash(passagesOf({ ...article, excerpt: 'Changed.' }, 'en'))).not.toBe(a)
  })
})

describe('voyageEmbed', () => {
  it('asks voyage-4 for 1024 dimensions and returns the vectors in order', async () => {
    let sent: Record<string, unknown> = {}
    const vec = (x: number) => Array.from({ length: EMBED_DIMENSIONS }, () => x)
    const out = await voyageEmbed(['a', 'b'], 'document', {
      apiKey: 'k',
      fetch: async (_url, init) => {
        sent = JSON.parse(String(init.body))
        return Response.json({
          data: [
            { embedding: vec(2), index: 1 },
            { embedding: vec(1), index: 0 },
          ],
          usage: { total_tokens: 12 },
        })
      },
    })
    expect(sent).toMatchObject({
      input: ['a', 'b'],
      model: EMBED_MODEL,
      input_type: 'document',
      output_dimension: EMBED_DIMENSIONS,
    })
    expect(out.tokens).toBe(12)
    expect(out.vectors[0][0]).toBe(1)
    expect(out.vectors[1][0]).toBe(2)
  })

  it('throws with the status on an error', async () => {
    const err = await voyageEmbed(['a'], 'query', {
      apiKey: 'k',
      fetch: async () => new Response('slow down', { status: 429 }),
    }).catch((e) => e)
    expect(err).toBeInstanceOf(VoyageError)
    expect((err as VoyageError).status).toBe(429)
  })
})
