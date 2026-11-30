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
  it('a precise edition wins over its competition; a yearless name skips a dated mention', () => {
    const ed: AutoLink[] = [
      { href: '/esport/competitions/cs2-iem', names: ['IEM'], caseSensitive: false },
      {
        href: '/esport/competitions/cs2-iem/cologne-2026',
        names: ['IEM Cologne 2026'],
        caseSensitive: false,
        yearless: true,
      },
      {
        href: '/esport/competitions/cs2-iem/cologne-2025',
        names: ['IEM Cologne 2025', 'IEM Cologne'],
        caseSensitive: false,
        yearless: true,
      },
    ]
    expect(linkify('IEM Cologne 2026, IEM Cologne and IEM Cologne 2024 at IEM', ed)).toEqual([
      { text: 'IEM Cologne 2026', href: '/esport/competitions/cs2-iem/cologne-2026' },
      { text: ', ' },
      { text: 'IEM Cologne', href: '/esport/competitions/cs2-iem/cologne-2025' },
      { text: ' and ' },
      { text: 'IEM', href: '/esport/competitions/cs2-iem' },
      { text: ' Cologne 2024 at ' },
      { text: 'IEM', href: '/esport/competitions/cs2-iem' },
    ])
  })
})
