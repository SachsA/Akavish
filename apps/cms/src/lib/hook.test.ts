import { describe, expect, it } from 'vitest'
import { articleText, cleanHook, hookPrompt } from './hook'
import { sourceHash } from './translate'

const doc = (t: string) => ({
  root: {
    type: 'root',
    children: [
      { type: 'paragraph', children: [{ type: 'text', text: t }] },
      {
        type: 'list',
        children: [{ type: 'listitem', children: [{ type: 'text', text: 'Item', format: 1 }] }],
      },
    ],
  },
})

describe('hook lines', () => {
  it('kept as one honest line', () => {
    expect(cleanHook('  "The leaked roadmap dates three updates, if it\'s real."  ')).toBe(
      "The leaked roadmap dates three updates, if it's real.",
    )
    expect(cleanHook('Le studio dit quels projets\n survivent.')).toBe(
      'Le studio dit quels projets survivent.',
    )
    expect(cleanHook("You won't believe this")).toBeNull()
    expect(cleanHook('Vous n’allez jamais croire ça')).toBeNull()
    expect(cleanHook('Huge news !')).toBeNull()
    expect(cleanHook('A new map 🔥')).toBeNull()
    expect(cleanHook('Here’s why it matters')).toBeNull()
    expect(cleanHook('x'.repeat(121))).toBeNull()
    expect(cleanHook('')).toBeNull()
    expect(cleanHook(undefined)).toBeNull()
    // Acronyms are fine.
    expect(cleanHook('GTA VI on PS5 first, PC later.')).toBe('GTA VI on PS5 first, PC later.')
  })
  it('the prompt: the article as text, the spoiler rule when needed', () => {
    expect(articleText(doc('Studio X lays off 40 people.'))).toBe(
      'Studio X lays off 40 people.\nItem',
    )
    expect(articleText(null)).toBe('')
    expect(articleText(doc('a'.repeat(50)), 10)).toBe('aaaaaaaaaa…')
    const p = JSON.parse(
      hookPrompt({ id: 1, title: 'T', excerpt: 'E', content: doc('Body'), spoiler: true }),
    )
    expect(p).toMatchObject({ headline: 'T', summary: 'E', article: 'Body\nItem' })
    expect(p.spoiler).toMatch(/never give away/)
    expect(JSON.parse(hookPrompt({ id: 1, title: 'T' })).spoiler).toBeUndefined()
  })
  it('an article without a hook keeps its fingerprint (no new translation of the old ones)', () => {
    const a = { title: 'T', excerpt: 'E', content: null, seo: null }
    expect(sourceHash({ ...a, hook: '' })).toBe(sourceHash(a))
    expect(sourceHash({ ...a, hook: null })).toBe(sourceHash(a))
    expect(sourceHash({ ...a, hook: 'H' })).not.toBe(sourceHash(a))
  })
})
