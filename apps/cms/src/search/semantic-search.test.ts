import { describe, expect, it } from 'vitest'
import { anyWords, fuse, scoreMode } from './semantic-search'

describe('anyWords', () => {
  it('keeps letters and digits, any of them, once', () => {
    expect(anyWords('GTA 6 record speedrun')).toBe('gta | 6 | record | speedrun')
    expect(anyWords("l'histoire & KOTOR? kotor")).toBe('l | histoire | kotor')
    expect(anyWords('!!!')).toBe('')
  })
})

describe('fuse', () => {
  it('ranks first what both rankings put high', () => {
    const out = fuse([
      [1, 2, 3],
      [3, 1, 4],
    ])
    expect(out.map((o) => o.id)).toEqual([1, 3, 2, 4])
  })
})

describe('scoreMode', () => {
  it('counts hits at 1, 3 and 10, the mean reciprocal rank and by kind', () => {
    const s = scoreMode('hybrid', [
      { q: 'a', kind: 'exact', rank: 1, top3: [], ms: 5 },
      { q: 'b', kind: 'vague', rank: 3, top3: [], ms: 9 },
      { q: 'c', kind: 'vague', rank: 7, top3: [], ms: 7 },
      { q: 'd', kind: 'typo', rank: null, top3: [], ms: 6 },
    ])
    expect(s).toMatchObject({ hit1: 0.25, hit3: 0.5, hit10: 0.75, msMedian: 7 })
    expect(s.mrr).toBeCloseTo((1 + 1 / 3 + 1 / 7) / 4, 3)
    expect(s.byKind.vague).toEqual({ n: 2, hit3: 1 })
  })
})
