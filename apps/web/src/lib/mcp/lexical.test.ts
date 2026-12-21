import { describe, expect, it } from 'vitest'
import { DEFAULT_CONTENT_MAX_CHARS, lexicalToText, truncateText } from './lexical'

const doc = (...children: unknown[]) => JSON.stringify({ root: { type: 'root', children } })

describe('lexicalToText', () => {
  it('converts headings, paragraphs, inline formatting, quotes and lists', () => {
    const content = doc(
      { type: 'heading', tag: 'h2', children: [{ type: 'text', text: 'Overview' }] },
      {
        type: 'paragraph',
        children: [
          { type: 'text', text: 'Hello ' },
          { type: 'text', text: 'bold', format: 1 },
          { type: 'text', text: ' and ' },
          { type: 'text', text: 'italic', format: 2 },
          { type: 'text', text: ' and ' },
          { type: 'text', text: 'code', format: 16 },
          { type: 'text', text: ' and ' },
          { type: 'text', text: 'old', format: 4 },
        ],
      },
      {
        type: 'quote',
        children: [{ type: 'text', text: 'First line' }, { type: 'linebreak' }, { type: 'text', text: 'Second line' }],
      },
      {
        type: 'list',
        listType: 'bullet',
        children: [
          { type: 'listitem', children: [{ type: 'text', text: 'Item A' }] },
          { type: 'listitem', children: [{ type: 'text', text: 'Item B' }] },
        ],
      },
      {
        type: 'list',
        listType: 'number',
        children: [
          { type: 'listitem', children: [{ type: 'text', text: 'First' }] },
          { type: 'listitem', children: [{ type: 'text', text: 'Second' }] },
        ],
      }
    )

    const { text, truncated } = lexicalToText(content)
    expect(truncated).toBe(false)
    expect(text).toBe(
      [
        '## Overview',
        'Hello **bold** and *italic* and `code` and ~~old~~',
        '> First line\n> Second line',
        '- Item A\n- Item B',
        '1. First\n2. Second',
      ].join('\n\n')
    )
  })

  it('absolutizes internal links for EN and FR and keeps external links intact', () => {
    const content = doc({
      type: 'paragraph',
      children: [
        { type: 'text', text: 'See ' },
        {
          type: 'link',
          fields: { url: '/game/gta-vi' },
          children: [{ type: 'text', text: 'GTA VI' }],
        },
        { type: 'text', text: ' or ' },
        {
          type: 'link',
          fields: { url: 'https://example.com/source' },
          children: [{ type: 'text', text: 'Source' }],
        },
      ],
    })

    expect(lexicalToText(content, { locale: 'en' }).text).toBe(
      'See [GTA VI](http://localhost:3000/game/gta-vi) or [Source](https://example.com/source)'
    )
    expect(lexicalToText(content, { locale: 'fr' }).text).toBe(
      'See [GTA VI](http://localhost:3000/fr/game/gta-vi) or [Source](https://example.com/source)'
    )
  })

  it('formats YouTube "Watch" video lists cleanly', () => {
    const content = doc({
      type: 'list',
      listType: 'bullet',
      children: [
        {
          type: 'listitem',
          children: [
            { type: 'text', text: 'Rockstar Games: ' },
            {
              type: 'link',
              fields: { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
              children: [{ type: 'text', text: 'Trailer 3' }],
            },
          ],
        },
      ],
    })

    expect(lexicalToText(content).text).toBe(
      '- Rockstar Games · Trailer 3: https://www.youtube.com/watch?v=dQw4w9WgXcQ'
    )
  })

  it('handles highlight lists and unknown container nodes', () => {
    const content = doc(
      {
        type: 'list',
        highlights: true,
        listType: 'bullet',
        children: [
          {
            type: 'listitem',
            children: [
              {
                type: 'link',
                fields: { url: '/game/metro-2039' },
                children: [{ type: 'text', text: 'Metro 2039' }],
              },
              { type: 'text', text: ': revealed for 2027.' },
            ],
          },
        ],
      },
      {
        type: 'custom-wrapper',
        children: [{ type: 'paragraph', children: [{ type: 'text', text: 'Nested paragraph' }] }],
      }
    )

    expect(lexicalToText(content).text).toBe(
      '- [Metro 2039](http://localhost:3000/game/metro-2039): revealed for 2027.\n\nNested paragraph'
    )
  })

  it('returns empty text for invalid or empty JSON', () => {
    expect(lexicalToText('not json')).toEqual({ text: '', truncated: false })
    expect(lexicalToText('{}')).toEqual({ text: '', truncated: false })
    expect(lexicalToText('')).toEqual({ text: '', truncated: false })
  })

  it('truncates long articles around DEFAULT_CONTENT_MAX_CHARS with a localized notice', () => {
    const paragraph = 'Gaming news update. '.repeat(500)
    const content = doc({ type: 'paragraph', children: [{ type: 'text', text: paragraph }] })

    const en = lexicalToText(content, { locale: 'en' })
    expect(en.truncated).toBe(true)
    expect(en.text).toContain('[Content truncated')
    expect(en.text.length).toBeLessThanOrEqual(DEFAULT_CONTENT_MAX_CHARS + 100)

    const fr = lexicalToText(content, { locale: 'fr' })
    expect(fr.truncated).toBe(true)
    expect(fr.text).toContain('[Contenu tronqué')
  })
})

describe('truncateText', () => {
  it('prefers paragraph boundaries when available', () => {
    const input = `${'a'.repeat(80)}\n\n${'b'.repeat(40)}`
    const result = truncateText(input, 100, 'en')
    expect(result.truncated).toBe(true)
    expect(result.text.startsWith(`${'a'.repeat(80)}\n\n[Content truncated`)).toBe(true)
  })
})
