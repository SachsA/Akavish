import { describe, expect, it } from 'vitest'
import { mapArticle, mediaAlt, mediaFit, mediaFocus, mediaUrl, toPaginated, type PayloadArticle } from './payload'

const CMS = 'https://cms.test'

function rawArticle(overrides: Partial<PayloadArticle> = {}): PayloadArticle {
  return {
    id: 7,
    slug: 'gta-6-date',
    title: 'GTA 6 date',
    excerpt: 'It is out.',
    content: { root: { children: [] } },
    category: 'leak',
    status: 'published',
    publishedAt: '2026-11-01T10:00:00.000Z',
    createdAt: '2026-11-01T09:00:00.000Z',
    updatedAt: '2026-11-01T11:00:00.000Z',
    ...overrides,
  }
}

describe('mediaUrl', () => {
  it('returns undefined for a missing upload', () => {
    expect(mediaUrl(null, CMS)).toBeUndefined()
    expect(mediaUrl(undefined, CMS)).toBeUndefined()
  })

  it('makes relative paths absolute against the CMS origin', () => {
    expect(mediaUrl({ url: '/api/media/file/a.jpg' }, CMS)).toBe(`${CMS}/api/media/file/a.jpg`)
  })

  it('leaves absolute URLs (R2) untouched', () => {
    expect(mediaUrl({ url: 'https://pub.r2.dev/a.jpg' }, CMS)).toBe('https://pub.r2.dev/a.jpg')
  })

  it('prefers the requested size when it exists', () => {
    const m = { url: '/a.jpg', sizes: { hero: { url: '/a-1920.jpg' } } }
    expect(mediaUrl(m, CMS, 'hero')).toBe(`${CMS}/a-1920.jpg`)
  })

  it('falls back to the original when the size is missing (Sharp never upscales)', () => {
    const m = { url: '/small.jpg', sizes: { hero: { url: undefined } } }
    expect(mediaUrl(m, CMS, 'hero')).toBe(`${CMS}/small.jpg`)
  })

  it('takes the next size down rather than a heavy original', () => {
    const m = {
      url: '/big.png',
      filesize: 2_700_000,
      sizes: { hero: { url: undefined }, card: { url: '/big-960x540.webp' } },
    }
    expect(mediaUrl(m, CMS, 'hero')).toBe(`${CMS}/big-960x540.webp`)
    // A light original is still better than a smaller size.
    expect(mediaUrl({ ...m, filesize: 200_000 }, CMS, 'hero')).toBe(`${CMS}/big.png`)
  })
})

describe('mediaAlt', () => {
  it('returns the trimmed alt text of a populated upload', () => {
    expect(mediaAlt({ url: '/a.jpg', alt: '  A cover  ' })).toBe('A cover')
  })

  it('is undefined when the upload is unpopulated, missing or has a blank alt', () => {
    expect(mediaAlt('42')).toBeUndefined()
    expect(mediaAlt(null)).toBeUndefined()
    expect(mediaAlt({ url: '/a.jpg', alt: '   ' })).toBeUndefined()
    expect(mediaAlt({ url: '/a.jpg' })).toBeUndefined()
  })
})

describe('mapArticle', () => {
  it('maps a fully populated article', () => {
    const a = mapArticle(
      rawArticle({
        coverImage: {
          url: '/a.jpg',
          alt: 'Trevor on a jet ski',
          sizes: { hero: { url: '/a-1920.jpg' }, card: { url: '/a-960.jpg' } },
        },
        author: { id: 1, slug: 'akavish', name: 'Akavish', avatar: 'https://cdn.test/me.png' },
        game: { id: 2, name: 'GTA VI', slug: 'gta-vi' },
        tags: [{ slug: 'gta' }, { slug: 'openworld' }, {}],
        seo: { title: null, description: 'Custom description' },
      }),
      CMS,
    )

    expect(a.id).toBe('7')
    expect(a.coverImage).toBe(`${CMS}/a-1920.jpg`)
    expect(a.coverImageCard).toBe(`${CMS}/a-960.jpg`)
    expect(a.coverImageAlt).toBe('Trevor on a jet ski')
    expect(a.featured).toBe(false)
    expect(a.aiAssisted).toBe(false)
    expect(a.score).toBeUndefined()
    expect(mapArticle(rawArticle({ category: 'review', score: 8.5 }), CMS).score).toBe(8.5)
    expect(a.hook).toBeUndefined()
    const h = mapArticle(
      rawArticle({ hook: ' Three updates dated. ', fr: { title: 'T', hook: 'Trois mises à jour.' } }),
      CMS,
    )
    expect([h.hook, h.fr?.hook]).toEqual(['Three updates dated.', 'Trois mises à jour.'])
    expect(mapArticle(rawArticle({ hook: '  ' }), CMS).hook).toBeUndefined()
    expect(a.author).toMatchObject({ id: '1', slug: 'akavish', name: 'Akavish' })
    expect(a.author.avatar).toBe('https://cdn.test/me.png')
    expect(a.game).toMatchObject({ id: '2', slug: 'gta-vi', name: 'GTA VI' })
    // Tags without a slug are dropped rather than producing a `/tag/` link.
    expect(a.tags).toEqual(['gta', 'openworld'])
    expect(a.seo).toEqual({ title: undefined, description: 'Custom description' })
  })

  it('serialises Lexical JSON content to a string', () => {
    const a = mapArticle(rawArticle(), CMS)
    expect(typeof a.content).toBe('string')
    expect(JSON.parse(a.content)).toEqual({ root: { children: [] } })
  })

  it('turns a null publishedAt into undefined', () => {
    expect(mapArticle(rawArticle({ publishedAt: null }), CMS).publishedAt).toBeUndefined()
  })

  it('survives unpopulated relationships (depth=0 returns bare IDs)', () => {
    const a = mapArticle(rawArticle({ author: '1', game: '2' }), CMS)
    expect(a.author).toMatchObject({ id: '', name: 'Akavish' })
    expect(a.game).toBeUndefined()
  })
})

describe('mapArticle: cover credit', () => {
  it('maps the credit, blank → none', () => {
    expect(
      mapArticle(rawArticle({ coverImage: { url: '/x.jpg', alt: 'A', credit: ' BLAST / Luc Bouchon ' } }), CMS)
        .coverImageCredit,
    ).toBe('BLAST / Luc Bouchon')
    expect(mapArticle(rawArticle({ coverImage: { url: '/x.jpg', alt: 'A', credit: ' ' } }), CMS).coverImageCredit).toBeUndefined()
  })
})

describe('mapArticle: the French version', () => {
  it('maps fr when it has a title, with the French cover alt', () => {
    const a = mapArticle(
      rawArticle({
        coverImage: { url: '/x.jpg', alt: 'Key art', altFr: 'Visuel' },
        fr: { title: 'Titre', excerpt: 'Chapô', content: { root: { children: [1] } }, seoTitle: null, status: 'auto' },
      }),
      CMS,
    )
    expect(a.fr).toEqual({
      title: 'Titre',
      excerpt: 'Chapô',
      content: '{"root":{"children":[1]}}',
      seo: { title: undefined, description: undefined },
      coverImageAlt: 'Visuel',
      status: 'auto',
    })
  })

  it('no French title, no French version', () => {
    expect(mapArticle(rawArticle({ fr: { title: null } }), CMS).fr).toBeUndefined()
    expect(mapArticle(rawArticle(), CMS).fr).toBeUndefined()
  })
})

describe('toPaginated', () => {
  it("converts Payload's envelope into the shared shape", () => {
    const res = toPaginated(
      { docs: [1, 2], totalDocs: 12, page: 2, limit: 2, totalPages: 6 },
      (n: number) => n * 10,
    )
    expect(res).toEqual({ data: [10, 20], total: 12, page: 2, perPage: 2, totalPages: 6 })
  })
})

describe('cover shape and focal point', () => {
  it('shows logos, square, tall and very wide pictures whole, crops the rest', () => {
    const m = (width: number, height: number, mimeType = 'image/jpeg') => ({ url: '/a', width, height, mimeType })
    expect(mediaFit(m(1920, 1080))).toBeUndefined()
    expect(mediaFit(m(1500, 1000))).toBeUndefined() // a 3:2 photo
    expect(mediaFit(m(548, 364))).toBe('contain') // too small to fill the article's top
    expect(mediaFit(m(1233, 1059))).toBe('contain') // Lynn Vision's logo
    expect(mediaFit(m(720, 1079))).toBe('contain') // a tall photo
    expect(mediaFit(m(3000, 1000))).toBe('contain')
    expect(mediaFit(m(938, 400))).toBe('contain') // two logos side by side (12-10)
    expect(mediaFit(m(1920, 960))).toBeUndefined() // 2:1, still a photo
    expect(mediaFit(m(1600, 831, 'image/png'))).toBe('contain') // Fire Flux's logo
    expect(mediaFit(m(1920, 1080, 'image/png'))).toBeUndefined() // a PNG screenshot
    expect(mediaFit({ url: '/a' })).toBeUndefined()
    expect(mediaFit('/a.jpg')).toBeUndefined()
  })

  it('gives the focal point only when it was moved', () => {
    expect(mediaFocus({ url: '/a.jpg', focalX: 50, focalY: 50 })).toBeUndefined()
    expect(mediaFocus({ url: '/a.jpg', focalX: 50, focalY: 20 })).toEqual({ x: 50, y: 20 })
  })
})
