import { describe, expect, it } from 'vitest'
import { descriptionIn, descriptionOf } from './esport-description'

describe('esport description', () => {
  it('reads both languages, French falling back to English', () => {
    const d = descriptionOf({
      description: ' ZywOo is a French player. ',
      descriptionFr: 'ZywOo est un joueur français.',
    })
    expect(descriptionIn(d, 'en')).toBe('ZywOo is a French player.')
    expect(descriptionIn(d, 'fr')).toBe('ZywOo est un joueur français.')
    expect(descriptionIn(descriptionOf({ description: 'Only English.' }), 'fr')).toBe('Only English.')
  })
  it('none: nothing to show', () => {
    expect(descriptionOf({ description: '', descriptionFr: 'x' })).toBeNull()
    expect(descriptionOf(null)).toBeNull()
    expect(descriptionIn(null, 'fr')).toBeNull()
  })
})
