import { describe, expect, it } from 'vitest'
import { verdict } from './job-watchdog'

const now = new Date('2026-12-09T10:00:00Z')
const boot = new Date('2026-12-09T09:50:00Z') // up 10 minutes
const ago = (min: number) => new Date(now.getTime() - min * 60_000).toISOString()

describe('jobs cut by a redeploy', () => {
  it('a scheduled task’s dead run goes, whatever its state', () => {
    expect(
      verdict({ id: 1, taskSlug: 'esportSync', processing: true, updatedAt: ago(15) }, now, boot),
    ).toBe('delete')
    expect(
      verdict({ id: 1, taskSlug: 'scoutTick', hasError: true, updatedAt: ago(15) }, now, boot),
    ).toBe('delete')
    expect(
      verdict({ id: 1, taskSlug: 'esportSync', processing: true, updatedAt: ago(5) }, now, boot),
    ).toBeNull()
  })
  it('a queued job cut while running is queued again; one waiting is left', () => {
    expect(
      verdict(
        { id: 1, taskSlug: 'translateArticle', processing: true, updatedAt: ago(15) },
        now,
        boot,
      ),
    ).toBe('requeue')
    expect(
      verdict({ id: 1, taskSlug: 'socialPost', processing: false, updatedAt: ago(60) }, now, boot),
    ).toBeNull()
    expect(
      verdict(
        {
          id: 1,
          taskSlug: 'schedulePublish',
          processing: false,
          waitUntil: ago(-120),
          updatedAt: ago(600),
        },
        now,
        boot,
      ),
    ).toBeNull()
  })
  it('the server just started: only by age', () => {
    const fresh = new Date(now.getTime() - 60_000)
    expect(
      verdict({ id: 1, taskSlug: 'esportSync', processing: true, updatedAt: ago(5) }, now, fresh),
    ).toBeNull()
    expect(
      verdict({ id: 1, taskSlug: 'esportSync', processing: true, updatedAt: ago(25) }, now, fresh),
    ).toBe('delete')
  })
  it('the competitions’ history may run 2 hours', () => {
    const up = new Date('2026-12-09T07:00:00Z')
    expect(
      verdict(
        { id: 1, taskSlug: 'esportCompetitions', processing: true, updatedAt: ago(90) },
        now,
        up,
      ),
    ).toBeNull()
    expect(
      verdict(
        { id: 1, taskSlug: 'esportCompetitions', processing: true, updatedAt: ago(130) },
        now,
        up,
      ),
    ).toBe('delete')
  })
  it('done: never touched', () => {
    expect(
      verdict(
        { id: 1, taskSlug: 'esportSync', completedAt: ago(60), updatedAt: ago(60) },
        now,
        boot,
      ),
    ).toBeNull()
  })
})
