import { describe, expect, it } from 'vitest'
import { errorText, reasonOf, verdict } from './job-watchdog'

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
  it('a scheduled run waiting for its time is left, even made before the boot', () => {
    // 12-09: the hourly competitions run, made before the redeploy, due now.
    const run = {
      id: 1,
      taskSlug: 'esportCompetitions',
      processing: false,
      waitUntil: ago(0),
      updatedAt: ago(60),
    }
    expect(verdict(run, now, boot)).toBeNull()
    expect(verdict({ ...run, taskSlug: 'esportSync', waitUntil: ago(1) }, now, boot)).toBeNull()
    // Just made for a slot already past (the last run lasted longer than the
    // period): it runs at the next minute, left alone (12-21).
    expect(
      verdict(
        { ...run, taskSlug: 'scoutTick', waitUntil: ago(35), createdAt: ago(0), updatedAt: ago(0) },
        now,
        boot,
      ),
    ).toBeNull()
    // Still waiting long after its time: left over, it goes.
    expect(verdict({ ...run, taskSlug: 'esportSync', waitUntil: ago(30) }, now, boot)).toBe(
      'delete',
    )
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

describe('why a run was released', () => {
  it('cut only when the server restarted since', () => {
    expect(reasonOf({ id: 1, processing: true, updatedAt: ago(15) }, boot)).toBe('cut')
    expect(reasonOf({ id: 1, processing: true, updatedAt: ago(5) }, boot)).toBe('hung')
    expect(reasonOf({ id: 1, hasError: true, updatedAt: ago(30) }, boot)).toBe('failed')
    expect(reasonOf({ id: 1, updatedAt: ago(30) }, boot)).toBe('late')
  })
  it('the error in a line, from the job or its log', () => {
    expect(errorText({ error: { message: 'Connection\n terminated' } })).toBe(
      'Connection terminated',
    )
    expect(errorText({ log: [{ state: 'failed', error: { message: 'timeout' } }] })).toBe('timeout')
    expect(errorText({ error: { cancelled: true } })).toBe('cancelled')
    expect(errorText({})).toBeNull()
  })
})
