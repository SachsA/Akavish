import { describe, expect, it } from 'vitest'
import { highlightSlugs, markHighlights } from './recap-highlights'

const t = (s: string, format = 0) => ({ type: 'text', text: s, format })
const game = (name: string, slug: string) => ({
  type: 'link',
  fields: { url: `/game/${slug}` },
  children: [t(name, 1)],
})
const li = (...children: unknown[]) => ({ type: 'listitem', children })
const content = {
  root: {
    type: 'root',
    children: [
      { type: 'paragraph', children: [t('The show.')] },
      { type: 'heading', tag: 'h2', children: [t('The biggest announcements')] },
      {
        type: 'list',
        children: [
          li(game('BioShock Memento Mori', 'bioshock-memento-mori'), t(': the next BioShock.')),
          li(game('The Witcher 4', 'the-witcher-4'), t(': 2028.')),
          li(t('Secret Level', 1), t(': season 2.')),
        ],
      },
      { type: 'heading', tag: 'h2', children: [t('Release dates')] },
      { type: 'list', children: [li(game('Metro 2039', 'metro-2039'), t(': 4 February 2027.'))] },
    ],
  },
}

describe('recap highlights', () => {
  it('reads the games of the biggest announcements only', () => {
    expect(highlightSlugs(content)).toEqual(['bioshock-memento-mori', 'the-witcher-4'])
  })

  it('marks that list for the cards, each item with its image when found', () => {
    const out = markHighlights(content, { 'bioshock-memento-mori': 12 }) as typeof content
    const [, , list, , other] = out.root.children as Array<{
      highlights?: boolean
      children: Array<{ media?: number }>
    }>
    expect(list.highlights).toBe(true)
    expect(list.children.map((i) => i.media)).toEqual([12, undefined, undefined])
    expect(other.highlights).toBeUndefined()
    // The input is left as it was.
    expect(JSON.stringify(content)).not.toContain('highlights')
  })

  it('leaves a recap without that heading alone', () => {
    const plain = { root: { type: 'root', children: [content.root.children[4]] } }
    expect(highlightSlugs(plain)).toEqual([])
    expect(markHighlights(plain, {})).toBe(plain)
  })
})
