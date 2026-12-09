// ─── When a scout run left "processing" is dead (2026-12-01) ─────────────────
// A redeploy kills the run in progress; Payload keeps it "processing" and
// schedules no new one while it exists. Before, it was dropped after 20
// minutes only: on Dec 1 a CMS deploy at ~17:12 stopped the scout until
// 17:35 (Alex waited for a draft). Now a run older than the server itself is
// dropped as soon as the server has been up 2 minutes (by then the previous
// deployment, the one that ran it, is gone); the 20 minutes stay for a run
// that hangs in a server that didn't restart.

/** A run older than this is dead: a run takes a minute or two. */
export const STALE_MS = 20 * 60_000

/** Time for the previous deployment to stop once this one is up. */
export const BOOT_GRACE_MS = 2 * 60_000

/** A "processing" run last touched before this date is dead. */
export function staleBefore(now: Date, bootAt: Date, maxAgeMs = STALE_MS): Date {
  const byAge = now.getTime() - maxAgeMs
  const upLongEnough = now.getTime() - bootAt.getTime() >= BOOT_GRACE_MS
  return new Date(upLongEnough ? Math.max(byAge, bootAt.getTime()) : byAge)
}
