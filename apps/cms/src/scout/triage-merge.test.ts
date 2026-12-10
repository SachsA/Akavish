import { describe, expect, it } from 'vitest'
import { keyWords, oddMerge, secondLookPrompt } from './triage-prompt'

const story = (title: string, category = 'news') => ({ id: 1, title, category })

describe('a second look at odd merges (12-10)', () => {
  it('the ones Haiku filed wrongly', () => {
    expect(
      oddMerge(
        { title: 'NAVI defeat FUT 2-0 to reach semis in Singapore' },
        story('Minecraft Switch 2 edition gets updated control scheme'),
      ),
    ).toBe(true)
    // Same event, other teams: another match.
    expect(
      oddMerge(
        { title: 'NAVI put down FUT and head to PGL Major Singapore 2026 Semi-Finals' },
        story('G2 beat NIP 2-0 to reach PGL Major Singapore semi-finals', 'esport'),
      ),
    ).toBe(true)
    expect(
      oddMerge(
        { title: 'GTA 6 Is Now Reportedly One Of The Top 10 Best-Selling Games Ever' },
        story('The Game Awards 2026 premieres live: when and where to watch', 'conference'),
      ),
    ).toBe(true)
  })
  it('the right ones are left alone', () => {
    expect(
      oddMerge(
        { title: 'Xbox’s New Doombox Console Is Dressed Better Than You Are' },
        story(
          'Xbox unveils Doctor Doom-themed Xbox Series X console giveaway for Avengers: Doomsday',
        ),
      ),
    ).toBe(false)
    expect(
      oddMerge(
        { title: 'Vitality beat MOUZ to reach the final', summary: 'ZywOo again' },
        story('Vitality reach the PGL Major Singapore final', 'esport'),
      ),
    ).toBe(false)
    // One side names a team the other doesn't: fine (NAVI vs Natus Vincere).
    expect(
      oddMerge(
        { title: 'NAVI knock FURIA out in Singapore' },
        story('Natus Vincere eliminate FURIA from the Singapore Major', 'esport'),
      ),
    ).toBe(false)
  })
  it('key words: 4+ letters, not common ones, and acronyms', () => {
    const k = keyWords('G2 beat NIP 2-0 to reach PGL Major Singapore semi-finals')
    expect([...k.acronyms].sort()).toEqual(['g2', 'nip', 'pgl'])
    expect(k.words.has('singapore')).toBe(true)
    expect(k.words.has('reach')).toBe(false)
  })
  it('the second look says what looked wrong', () => {
    const p = secondLookPrompt(
      [{ index: 0, title: 'NAVI defeat FUT', summary: '', source: 'HLTV' }],
      [story('Minecraft Switch 2 edition')],
      [],
      new Map([[0, story('Minecraft Switch 2 edition')]]),
    )
    expect(p).toMatch(/\[0\] was filed under S1 "Minecraft Switch 2 edition"/)
    expect(p).toMatch(/New items:/)
  })
})
