import { describe, expect, it } from 'vitest'
import { highlightMediaIds } from './recap'

describe('highlightMediaIds', () => {
  it('reads the images of the biggest announcements only', () => {
    const content = JSON.stringify({
      root: {
        type: 'root',
        children: [
          {
            type: 'list',
            highlights: true,
            children: [
              { type: 'listitem', media: 12 },
              { type: 'listitem' },
              { type: 'listitem', media: 7 },
            ],
          },
          { type: 'list', children: [{ type: 'listitem', media: 99 }] },
        ],
      },
    })
    expect(highlightMediaIds(content)).toEqual([12, 7])
  })

  it('copes with no content or broken JSON', () => {
    expect(highlightMediaIds(null)).toEqual([])
    expect(highlightMediaIds('{')).toEqual([])
  })
})
