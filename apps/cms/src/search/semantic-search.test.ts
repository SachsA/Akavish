import { describe, expect, it } from 'vitest'
import { anyWords, keepRelevant, MIN_SCORE, scoreMode } from './semantic-search'

describe('anyWords', () => {
  it('keeps letters and digits, any of them, once', () => {
    expect(anyWords('GTA 6 record speedrun')).toBe('gta | 6 | record | speedrun')
    expect(anyWords("l'histoire & KOTOR? kotor")).toBe('histoire | kotor')
    expect(anyWords('recette de crêpes')).toBe('recette | crêpes')
    expect(anyWords('the witcher 4')).toBe('witcher | 4')
    expect(anyWords('!!!')).toBe('')
  })
})

describe('keepRelevant', () => {
  it('keeps the hits above the floor and close to the best', () => {
    const hits = (...scores: number[]) => scores.map((score, id) => ({ id, score }))
    expect(keepRelevant(hits(0.7, 0.6, 0.54, 0.5)).map((h) => h.score)).toEqual([0.7, 0.6])
    expect(keepRelevant(hits(0.5, 0.45, 0.4)).map((h) => h.score)).toEqual([0.5, 0.45])
    expect(keepRelevant(hits(MIN_SCORE - 0.01, 0.3))).toEqual([])
    expect(keepRelevant([])).toEqual([])
  })
})

describe('scoreMode', () => {
  it('counts hits at 1, 3 and 10, the mean reciprocal rank and by kind', () => {
    const s = scoreMode('site', [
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
