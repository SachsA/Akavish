import { describe, expect, it } from 'vitest'
import { duration, parisHour, spendSpike } from './checks'
import { deployDrift, deploys } from './deploy'
import { growth, withSample, type MemorySample } from './memory'
import { diffAlerts, messages, type MonitorState } from './run'
import { isoWeek, summaryDue } from './summary'

const at = (iso: string) => new Date(iso)

describe('helpers', () => {
  it('durations and Paris hours', () => {
    expect(duration(30_000)).toBe('1 min')
    expect(duration(12 * 60_000)).toBe('12 min')
    expect(duration(200 * 60_000)).toBe('3 h 20')
    expect(duration(120 * 60_000)).toBe('2 h')
    expect(duration(5 * 86_400_000)).toBe('5 j')
    expect(parisHour(at('2026-12-23T06:30:00Z'))).toBe(7) // winter: UTC+1
    expect(parisHour(at('2026-07-01T21:30:00Z'))).toBe(23) // summer: UTC+2
  })

  it('a spend spike: twice the week and at least 2 $', () => {
    expect(spendSpike(1.5, [0.2, 0.2])).toBe(false) // under 2 $
    expect(spendSpike(5, [3, 3, 3])).toBe(false) // 5 < 2 × 3
    expect(spendSpike(5, [1, 1, 1])).toBe(true)
    expect(spendSpike(3, [])).toBe(true)
  })

  it('ISO weeks and the Monday summary', () => {
    expect(isoWeek(at('2026-12-28T10:00:00Z'))).toBe('2026-W53')
    expect(isoWeek(at('2027-01-04T10:00:00Z'))).toBe('2027-W01')
    expect(isoWeek(at('2026-12-23T10:00:00Z'))).toBe('2026-W52')
    const monday9 = at('2026-12-28T08:05:00Z') // 9:05 in Paris
    expect(summaryDue({}, monday9)).toBe(true)
    expect(summaryDue({ lastSummary: '2026-W53' }, monday9)).toBe(false)
    expect(summaryDue({}, at('2026-12-28T07:30:00Z'))).toBe(false) // 8:30
    expect(summaryDue({}, at('2026-12-29T09:00:00Z'))).toBe(false) // Tuesday
  })
})

describe('diffAlerts', () => {
  const t0 = at('2026-12-23T10:00:00Z')
  const later = (min: number) => new Date(t0.getTime() + min * 60_000)

  it('new, quiet, repeated after 6 h, recovered; a scope not checked keeps its alerts', () => {
    let state: MonitorState = { open: {} }
    const r1 = diffAlerts(
      state,
      [
        { scope: 'queue', findings: [{ key: 'socialPost', text: 'File bloquée' }] },
        { scope: 'index', findings: [{ key: 'late', text: 'Index en retard' }] },
      ],
      t0,
    )
    expect(r1.lines).toEqual(['🔴 File bloquée', '🔴 Index en retard'])
    expect(r1.state.week).toEqual({ id: '2026-W52', opened: { queue: 1, index: 1 } })
    state = r1.state

    // 5 minutes later: same problems, nothing said; the index wasn't checked.
    const r2 = diffAlerts(
      state,
      [{ scope: 'queue', findings: [{ key: 'socialPost', text: 'File bloquée (2)' }] }],
      later(5),
    )
    expect(r2.lines).toEqual([])
    expect(r2.state.open['queue:socialPost'].text).toBe('File bloquée (2)')
    expect(r2.state.open['index:late']).toBeTruthy()

    // 6 hours later: said again.
    const r3 = diffAlerts(
      r2.state,
      [{ scope: 'queue', findings: [{ key: 'socialPost', text: 'File bloquée' }] }],
      later(360),
    )
    expect(r3.lines).toEqual(['🔴 Toujours (depuis 6 h) : File bloquée'])

    // Fixed: recovered, once.
    const r4 = diffAlerts(
      r3.state,
      [
        { scope: 'queue', findings: [] },
        { scope: 'index', findings: [] },
      ],
      later(370),
    )
    expect(r4.lines).toEqual([
      '✅ Rétabli (après 6 h 10) : File bloquée',
      '✅ Rétabli (après 6 h 10) : Index en retard',
    ])
    expect(r4.state.open).toEqual({})
    expect(diffAlerts(r4.state, [{ scope: 'queue', findings: [] }], later(375)).lines).toEqual([])
  })

  it('a new week keeps the last one for the Monday summary', () => {
    const state: MonitorState = { open: {}, week: { id: '2026-W52', opened: { spend: 2 } } }
    const r = diffAlerts(state, [], at('2026-12-28T08:00:00Z'))
    expect(r.state.week).toEqual({ id: '2026-W53', opened: {} })
    expect(r.state.prevWeek).toEqual({ id: '2026-W52', opened: { spend: 2 } })
  })

  it('splits long reports under Discord’s 2,000 characters', () => {
    const out = messages(Array.from({ length: 30 }, (_, i) => `🔴 ${'x'.repeat(100)} ${i}`))
    expect(out.length).toBe(2)
    expect(out.every((m) => m.length <= 1900)).toBe(true)
    expect(out[1].startsWith('**Monitoring** (suite)')).toBe(true)
    expect(messages([])).toEqual([])
  })
})

describe('deployDrift', () => {
  const now = at('2026-12-23T12:00:00Z')
  const HEAD = 'h'.repeat(40)
  const OLD = 'o'.repeat(40)
  const gh = (over: { ci?: object; compare?: object; web?: string | null; status?: number }) =>
    (async (url: string) => {
      if (over.status) return new Response('', { status: over.status })
      if (url.includes('/actions/workflows/ci.yml/runs'))
        return Response.json({
          workflow_runs: [
            {
              head_sha: HEAD,
              status: 'completed',
              conclusion: 'success',
              updated_at: '2026-12-23T11:30:00Z',
              ...over.ci,
            },
          ],
        })
      if (url.includes('/compare/'))
        return Response.json(over.compare ?? { status: 'identical', files: [] })
      if (url.endsWith('/api/version'))
        return Response.json({ sha: over.web === undefined ? HEAD : over.web })
      return new Response('', { status: 404 })
    }) as never
  const run = (over: Parameters<typeof gh>[0], cmsSha = HEAD) =>
    deployDrift({
      token: 't',
      repo: 'o/r',
      webUrl: 'https://web.test',
      cmsSha,
      fetch: gh(over),
      now,
    })

  it('which files deploy which app', () => {
    expect(deploys('cms', 'apps/cms/src/x.ts')).toBe(true)
    expect(deploys('cms', 'apps/cms/README.md')).toBe(false)
    expect(deploys('cms', 'apps/web/src/x.ts')).toBe(false)
    expect(deploys('web', 'pnpm-lock.yaml')).toBe(true)
    expect(deploys('web', 'packages/types/index.ts')).toBe(true)
    expect(deploys('web', 'apps/cms/src/x.ts')).toBe(false)
  })

  it('both on main’s commit: nothing', async () => {
    expect(await run({})).toEqual([
      { scope: 'github', findings: [] },
      { scope: 'deploy', findings: [] },
    ])
  })

  it('CI running, red or green for less than 15 minutes: not checked', async () => {
    expect(await run({ ci: { status: 'in_progress', conclusion: null } })).toEqual([
      { scope: 'github', findings: [] },
    ])
    expect(await run({ ci: { conclusion: 'failure' } })).toEqual([
      { scope: 'github', findings: [] },
    ])
    expect(await run({ ci: { updated_at: '2026-12-23T11:50:00Z' } })).toEqual([
      { scope: 'github', findings: [] },
    ])
  })

  it('the CMS behind main by CMS files: an alert; by docs or site files only: nothing', async () => {
    const behind = await run(
      { compare: { status: 'ahead', files: [{ filename: 'apps/cms/src/a.ts' }] } },
      OLD,
    )
    expect(behind![1].findings).toEqual([
      {
        key: 'cms',
        text: 'Le CMS (Railway) tourne sur ooooooo, main est sur hhhhhhh (CI verte depuis 30 min), 1 fichier(s) pas déployé(s) : déploiement sauté ?',
      },
    ])
    const docs = await run(
      {
        compare: {
          status: 'ahead',
          files: [{ filename: 'apps/cms/README.md' }, { filename: 'apps/web/a.ts' }],
        },
      },
      OLD,
    )
    expect(docs![1].findings).toEqual([])
    // Production newer than the CI's commit (a docs push since): fine.
    expect((await run({ compare: { status: 'behind', files: [] } }, OLD))![1].findings).toEqual([])
  })

  it('the site behind: an alert; no commit in its env: not judged', async () => {
    const r = await run({
      web: OLD,
      compare: { status: 'ahead', files: [{ filename: 'apps/web/src/a.tsx' }] },
    })
    expect(r![1].findings.map((f) => f.key)).toEqual(['web'])
    expect((await run({ web: null }))![1].findings).toEqual([])
  })

  it('a refused token is an alert of its own', async () => {
    expect(await run({ status: 401 })).toEqual([
      {
        scope: 'github',
        findings: [
          {
            key: 'token',
            text: 'GitHub refuse le jeton du monitoring (401) : GITHUB_MONITOR_TOKEN expiré ou révoqué ?',
          },
        ],
      },
    ])
  })
})

describe('memory samples', () => {
  const s = (h: number, rss: number, heapUsed: number, boot = 'b1'): MemorySample => ({
    at: new Date(Date.UTC(2026, 11, 25, h)).toISOString(),
    boot,
    rss,
    heapUsed,
    heapTotal: heapUsed + 50,
    external: 10,
  })

  it('one an hour, two weeks kept', () => {
    const one = withSample([], s(0, 900, 300))
    expect(withSample(one, { ...s(0, 950, 310), at: '2026-12-25T00:30:00.000Z' })).toBe(one)
    expect(withSample(one, s(1, 950, 310))).toHaveLength(2)
    expect(
      withSample([s(0, 1, 1), s(1, 1, 1)], s(2, 1, 1), 2).map((x) => x.at.slice(11, 13)),
    ).toEqual(['01', '02'])
  })

  it('the growth since the server started: total and JS heap apart', () => {
    expect(growth([s(0, 900, 300), s(1, 900, 300)])).toBeNull() // too few
    // Resident memory grows, the heap doesn't: the allocator, not a leak in our code.
    const run = [0, 1, 2, 3, 4, 5, 6, 7].map((h) => s(h, 900 + h * 100, 300))
    expect(growth([s(0, 5000, 5000, 'old'), ...run])).toEqual({ hours: 7, rss: 500, heap: 0 })
  })
})
