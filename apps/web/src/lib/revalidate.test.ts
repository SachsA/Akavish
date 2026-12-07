import { describe, expect, it } from 'vitest'
import { MAX_TAGS, TAGS, cleanTags, isValidSecret } from './revalidate'

describe('isValidSecret', () => {
  it('accepts the exact secret only', () => {
    expect(isValidSecret('s3cret-value', 's3cret-value')).toBe(true)
    expect(isValidSecret('s3cret-valuX', 's3cret-value')).toBe(false)
    expect(isValidSecret('short', 's3cret-value')).toBe(false)
  })

  it('refuses everything when no secret is configured or none is given', () => {
    expect(isValidSecret('anything', undefined)).toBe(false)
    expect(isValidSecret('anything', '')).toBe(false)
    expect(isValidSecret(null, 's3cret-value')).toBe(false)
  })
})

describe('cleanTags', () => {
  it('keeps the known shapes, once each', () => {
    expect(cleanTags(['articles', 'article:gta-6-trailer', 'game:gta-6', 'articles', 'platform:ps5', 'article-extras'])).toEqual([
      'articles',
      'article:gta-6-trailer',
      'game:gta-6',
      'platform:ps5',
      'article-extras',
    ])
  })

  it('keeps a tournament page tag (its bracket was read again)', () => {
    expect(cleanTags([TAGS.esportStage('cs-go-cct-europe-2026-group-stage'), 'esport'])).toEqual([
      'esport-stage:cs-go-cct-europe-2026-group-stage',
    ])
  })

  it('keeps the esport page tags (2026-12-07), an edition with its path', () => {
    expect(
      cleanTags([
        TAGS.esportPlayer('zywoo'),
        TAGS.esportTeam('cs2-vitality'),
        TAGS.esportCompetition('cs2-iem'),
        TAGS.esportEdition('cs2-iem/cologne-major-2026'),
        TAGS.esportTeamMatches(3455),
        'esport-edition:a/b/c',
        'esport-edition:nopath',
      ])
    ).toEqual([
      'esport-player:zywoo',
      'esport-team:cs2-vitality',
      'esport-competition:cs2-iem',
      'esport-edition:cs2-iem/cologne-major-2026',
      'esport-team-matches:3455',
    ])
  })

  it('keeps the events calendar tag', () => {
    expect(cleanTags([TAGS.events])).toEqual(['events'])
  })

  it('drops anything else', () => {
    expect(cleanTags(['cms', 'foo:bar', 'game:', 'game:a b', 42, null])).toEqual([])
    expect(cleanTags('articles')).toEqual([])
    expect(cleanTags(undefined)).toEqual([])
  })

  it('caps the list', () => {
    const many = Array.from({ length: MAX_TAGS + 20 }, (_, i) => `game:g${i}`)
    expect(cleanTags(many)).toHaveLength(MAX_TAGS)
  })
})

describe('TAGS', () => {
  it('builds the strings the CMS sends (apps/cms/src/lib/revalidate-web.ts)', () => {
    expect(TAGS.article('a')).toBe('article:a')
    expect(TAGS.game('b')).toBe('game:b')
    expect(TAGS.tag('c')).toBe('tag:c')
    expect(TAGS.author('d')).toBe('author:d')
    expect(TAGS.company('e')).toBe('company:e')
    expect(TAGS.platform('f')).toBe('platform:f')
  })
})
