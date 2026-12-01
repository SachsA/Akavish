import { describe, expect, it } from 'vitest'
import { cleanEvent } from './draft-prompt'
import { describeEvent, eventUpdate, findSameEvent } from './event-facts'

const NOW = new Date('2026-12-01T12:00:00Z')

describe('cleanEvent (2026-12-01)', () => {
  it('keeps an announced showcase, time in UTC', () => {
    expect(
      cleanEvent(
        {
          name: "Devolver Direct: Volvy's Game Factory",
          kind: 'showcase',
          start: '2026-12-03T22:00Z',
          stream_url: 'https://www.youtube.com/@DevolverDigital',
          official_url: 'javascript:alert(1)',
          summary: 'A twisted factory tour.',
        },
        NOW,
      ),
    ).toEqual({
      name: "Devolver Direct: Volvy's Game Factory",
      kind: 'showcase',
      startAt: '2026-12-03T22:00:00.000Z',
      timeKnown: true,
      endAt: null,
      location: null,
      streamUrl: 'https://www.youtube.com/@DevolverDigital',
      officialUrl: null,
      summary: 'A twisted factory tour.',
      summaryFr: null,
    })
  })
  it('a date alone: time unknown; an expo keeps its last day', () => {
    const e = cleanEvent(
      { name: 'gamescom 2027', kind: 'expo', start: '2027-08-25', end: '2027-08-29' },
      NOW,
    )
    expect(e?.timeKnown).toBe(false)
    expect(e?.startAt).toBe('2027-08-25T00:00:00.000Z')
    expect(e?.endAt).toBe('2027-08-29T00:00:00.000Z')
  })
  it('drops a past event, a missing date, an unknown kind becomes a showcase', () => {
    expect(cleanEvent({ name: 'Old show', kind: 'showcase', start: '2026-11-01' }, NOW)).toBeNull()
    expect(cleanEvent({ name: 'No date', kind: 'showcase' }, NOW)).toBeNull()
    expect(cleanEvent({ name: 'X Direct', kind: 'party', start: '2026-12-05' }, NOW)?.kind).toBe(
      'showcase',
    )
  })
})

describe('the calendar (findSameEvent, eventUpdate, describeEvent)', () => {
  const ev = cleanEvent(
    { name: "Devolver Direct: Volvy's Game Factory", kind: 'showcase', start: '2026-12-03T22:00Z' },
    NOW,
  )!
  const existing = [
    { id: 1, name: 'The Game Awards 2026', startAt: '2026-12-11T01:00:00.000Z', timeKnown: true },
    {
      id: 39,
      name: "Devolver Direct: Volvy's Game Factory",
      startAt: '2026-12-03T00:00:00.000Z',
      timeKnown: false,
      officialUrl: 'https://www.devolverdigital.com',
    },
  ]
  it('finds the same event a few days around, not another one', () => {
    expect(findSameEvent(ev, existing)?.id).toBe(39)
    expect(findSameEvent({ ...ev, name: 'Nintendo Direct' }, existing)).toBeNull()
  })
  it('completes it: the time now known, empty links, never what is there', () => {
    expect(
      eventUpdate(
        { ...ev, officialUrl: 'https://other.example', streamUrl: 'https://youtube.com/x' },
        existing[1],
      ),
    ).toEqual({
      startAt: '2026-12-03T22:00:00.000Z',
      timeKnown: true,
      streamUrl: 'https://youtube.com/x',
    })
  })
  it('says it on the Discord card in Paris time', () => {
    expect(describeEvent(ev)).toBe(
      "Calendrier : Devolver Direct: Volvy's Game Factory · 3 déc., 23:00 (Paris)",
    )
  })
})
