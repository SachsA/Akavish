// ─── Monitoring: a deploy that didn't happen (2026-12-23) ────────────────────
// Railway once skipped a CMS deploy without a word. Every 10 minutes, once the
// last CI run on main is green for 15 minutes: is the code each app runs in
// production (the CMS: its own RAILWAY_GIT_COMMIT_SHA; the site: its
// /api/version) behind that commit by files the app is built from? Docs
// (*.md) and the other app's files don't count: those pushes deploy nothing.
// Reads GitHub with GITHUB_MONITOR_TOKEN (read-only: contents, actions).

import type { CheckResult, Finding } from './checks'
import { duration } from './checks'

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>

export const DEPLOY_GRACE_MS = 15 * 60_000

/** The files each app is built from (Vercel: apps/web/scripts/vercel-ignore.sh). */
export const APP_PATHS: Record<'cms' | 'web', string[]> = {
  cms: ['apps/cms/'],
  web: ['apps/web/', 'packages/', 'package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml'],
}
const LABEL = { cms: 'Le CMS (Railway)', web: 'Le site (Vercel)' }

/** Does a change to `file` need a new deploy of `app`? Pure, tested. */
export function deploys(app: 'cms' | 'web', file: string): boolean {
  if (file.endsWith('.md')) return false
  return APP_PATHS[app].some((p) => (p.endsWith('/') ? file.startsWith(p) : file === p))
}

const short = (sha: string) => sha.slice(0, 7)

export interface DeployDeps {
  token: string
  repo: string
  webUrl: string
  cmsSha?: string
  fetch?: FetchLike
  now: Date
}

export async function deployDrift(deps: DeployDeps): Promise<CheckResult[] | null> {
  const scope = 'deploy'
  const tokenOk: CheckResult = { scope: 'github', findings: [] }
  const f = deps.fetch ?? fetch
  const gh = async (path: string) => {
    const res = await f(`https://api.github.com/repos/${deps.repo}${path}`, {
      headers: {
        authorization: `Bearer ${deps.token}`,
        accept: 'application/vnd.github+json',
        'user-agent': 'akavish-monitoring',
      },
      signal: AbortSignal.timeout(15_000),
    })
    if (res.status === 401 || res.status === 403) throw new TokenRefused(res.status)
    if (!res.ok) throw new Error(`GitHub ${res.status} on ${path}`)
    return res.json() as Promise<Record<string, unknown>>
  }
  try {
    const runs = (await gh('/actions/workflows/ci.yml/runs?branch=main&event=push&per_page=1')) as {
      workflow_runs?: Array<{
        head_sha: string
        status: string
        conclusion: string | null
        updated_at: string
      }>
    }
    const ci = runs.workflow_runs?.[0]
    // Still running, or red (Railway then skips on purpose; GitHub mails): nothing to say.
    if (!ci || ci.status !== 'completed' || ci.conclusion !== 'success') return [tokenOk]
    const greenFor = deps.now.getTime() - Date.parse(ci.updated_at)
    if (greenFor < DEPLOY_GRACE_MS) return [tokenOk]

    const prod: Record<'cms' | 'web', string | null> = {
      cms: deps.cmsSha ?? null,
      web: await f(`${deps.webUrl}/api/version`, { signal: AbortSignal.timeout(10_000) })
        .then(async (r) =>
          r.ok ? (((await r.json()) as { sha?: string | null }).sha ?? null) : null,
        )
        .catch(() => null),
    }
    const findings: Finding[] = []
    for (const app of ['cms', 'web'] as const) {
      const sha = prod[app]
      if (!sha) continue // can't tell (no commit in its env)
      if (sha === ci.head_sha) continue
      const cmp = (await gh(`/compare/${sha}...${ci.head_sha}`)) as {
        status?: string
        files?: Array<{ filename: string }>
      }
      // Production is the CI's commit or newer.
      if (cmp.status === 'identical' || cmp.status === 'behind') continue
      const missing = (cmp.files ?? []).filter((x) => deploys(app, x.filename))
      if (!missing.length && cmp.status === 'ahead') continue
      findings.push({
        key: app,
        text: `${LABEL[app]} tourne sur ${short(sha)}, main est sur ${short(ci.head_sha)} (CI verte depuis ${duration(greenFor)})${missing.length ? `, ${missing.length} fichier(s) pas déployé(s)` : ''} : déploiement sauté ?`,
      })
    }
    return [tokenOk, { scope, findings }]
  } catch (err) {
    if (err instanceof TokenRefused)
      return [
        {
          scope: 'github',
          findings: [
            {
              key: 'token',
              text: `GitHub refuse le jeton du monitoring (${err.status}) : GITHUB_MONITOR_TOKEN expiré ou révoqué ?`,
            },
          ],
        },
      ]
    throw err
  }
}

class TokenRefused extends Error {
  constructor(readonly status: number) {
    super(`GitHub ${status}`)
  }
}
