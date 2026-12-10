import { describe, expect, it } from 'vitest'
import { articleText, cleanHook, hookNeed, hookPrompt, needsRedo } from './hook'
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
    expect(cleanHook('x'.repeat(91))).toBeNull()
    expect(cleanHook('x'.repeat(90))).toBe('x'.repeat(90))
    expect(cleanHook('')).toBeNull()
    expect(cleanHook(undefined)).toBeNull()
    // Acronyms are fine.
    expect(cleanHook('GTA VI on PS5 first, PC later.')).toBe('GTA VI on PS5 first, PC later.')
  })
  it('what the job writes: both, the French alone, or nothing', () => {
    const pub = { status: 'published' }
    expect(hookNeed({ ...pub })).toBe('both')
    expect(hookNeed({ ...pub, hook: '  ' })).toBe('both')
    expect(hookNeed({ status: 'draft' })).toBe('not-published')
    // An esport result: never (a hook would hint at the score).
    expect(hookNeed({ ...pub, spoiler: true })).toBe('spoiler')
    expect(hookNeed({ ...pub, hook: 'H' })).toBe('has-one')
    expect(hookNeed({ ...pub, hook: 'H', fr: { title: 'T' } })).toBe('french')
    expect(hookNeed({ ...pub, hook: 'H', fr: { title: 'T', status: 'pending' } })).toBe('has-one')
    expect(hookNeed({ ...pub, hook: 'H', fr: { title: 'T', hook: 'HF' } })).toBe('has-one')
  })
  it('redone: too long for the cards, or on an esport result', () => {
    const pub = { status: 'published' }
    expect(needsRedo({ ...pub, hook: 'x'.repeat(81) })).toBe(true)
    expect(needsRedo({ ...pub, hook: 'x'.repeat(75) })).toBe(false)
    expect(needsRedo({ ...pub, hook: 'Short.', fr: { title: 'T', hook: 'x'.repeat(91) } })).toBe(
      true,
    )
    expect(needsRedo({ ...pub, hook: 'Short.', spoiler: true })).toBe(true)
    expect(needsRedo({ ...pub, hook: 'Short.', fr: { title: 'T', hook: 'Court.' } })).toBe(false)
    expect(needsRedo({ ...pub })).toBe(false)
    expect(needsRedo({ status: 'draft', hook: 'x'.repeat(100) })).toBe(false)
  })
  it('the prompt: the article as text, its hook when it has one', () => {
    expect(articleText(doc('Studio X lays off 40 people.'))).toBe(
      'Studio X lays off 40 people.\nItem',
    )
    expect(articleText(null)).toBe('')
    expect(articleText(doc('a'.repeat(50)), 10)).toBe('aaaaaaaaaa…')
    const p = JSON.parse(
      hookPrompt({ id: 1, title: 'T', excerpt: 'E', content: doc('Body'), hook: ' H ' }),
    )
    expect(p).toMatchObject({ headline: 'T', summary: 'E', hook: 'H', article: 'Body\nItem' })
    expect(JSON.parse(hookPrompt({ id: 1, title: 'T' })).hook).toBeUndefined()
  })
  it('an article without a hook keeps its fingerprint (no new translation of the old ones)', () => {
    const a = { title: 'T', excerpt: 'E', content: null, seo: null }
    expect(sourceHash({ ...a, hook: '' })).toBe(sourceHash(a))
    expect(sourceHash({ ...a, hook: null })).toBe(sourceHash(a))
    expect(sourceHash({ ...a, hook: 'H' })).not.toBe(sourceHash(a))
  })
})
