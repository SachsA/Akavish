import { describe, expect, it } from 'vitest'
import { splitPhotoCredit } from './photo-credit'

describe('splitPhotoCredit', () => {
  it('splits the caption from the credit', () => {
    expect(splitPhotoCredit('Memento, LEC 2026 · Wojciech Wandzel / Riot Games')).toEqual({
      caption: 'Memento, LEC 2026',
      credit: 'Wojciech Wandzel / Riot Games',
    })
  })
  it('a credit alone stays whole', () => {
    expect(splitPhotoCredit(' Riot Games ')).toEqual({ caption: null, credit: 'Riot Games' })
  })
  it('cuts at the last separator', () => {
    expect(splitPhotoCredit('A · B · PGL')).toEqual({ caption: 'A · B', credit: 'PGL' })
  })
})
