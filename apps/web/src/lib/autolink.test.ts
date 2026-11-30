import { describe, expect, it } from 'vitest'
import { linkify, type AutoLink } from './autolink'

const links: AutoLink[] = [
  { href: '/esport/teams/cs2-spirit', names: ['Spirit', 'Team Spirit'], caseSensitive: true },
  { href: '/esport/teams/cs2-mouz', names: ['MOUZ'], caseSensitive: true },
  { href: '/esport/competitions/cs2-blast-rivals', names: ['BLAST Rivals'], caseSensitive: false },
]

describe('linkify', () => {
  it('links every mention, the longest name at a spot', () => {
    expect(linkify('Team Spirit beat MOUZ at blast rivals; Spirit again', links)).toEqual([
      { text: 'Team Spirit', href: '/esport/teams/cs2-spirit' },
      { text: ' beat ' },
      { text: 'MOUZ', href: '/esport/teams/cs2-mouz' },
      { text: ' at ' },
      { text: 'blast rivals', href: '/esport/competitions/cs2-blast-rivals' },
      { text: '; ' },
      { text: 'Spirit', href: '/esport/teams/cs2-spirit' },
      { text: ' again' },
    ])
  })
  it('keeps case for teams and whole words only', () => {
    expect(linkify('the spirit of MOUZESPORTS', links)).toEqual([{ text: 'the spirit of MOUZESPORTS' }])
  })
})
