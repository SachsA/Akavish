// The admin's audience page (/admin/analytics, 2026-12-25): the site's own
// analytics (src/analytics/stats.ts), the last 7, 30 or 90 days. Server
// component: the numbers are read when the page opens, nothing runs in the
// browser. Editors only (a logged-in Payload user).

import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'
import type { CSSProperties, ReactNode } from 'react'
import { monthlyViews, siteStats, type SiteStats } from '../../analytics/stats'

const PERIODS = [7, 30, 90] as const

const REF_LABEL: Record<string, string> = {
  direct: 'Direct (lien tapé, favori, appli)',
  internal: 'Le site lui-même',
  google: 'Google',
  'google-news': 'Google Actualités',
  'search-engine': 'Autres moteurs',
  discord: 'Discord',
  instagram: 'Instagram',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  x: 'X',
  reddit: 'Reddit',
  youtube: 'YouTube',
  ai: 'Assistants IA',
  newsletter: 'Newsletter',
  other: 'Autres sites',
}
const KIND_LABEL: Record<string, string> = {
  home: 'Accueil',
  article: 'Articles',
  category: 'Rubriques',
  search: 'Recherche',
  game: 'Fiches jeux',
  games: 'Jeux (liste, sorties)',
  esport: 'Esport',
  conference: 'Conférences',
  account: 'Compte',
  profile: 'Profils',
  tag: 'Tags',
  other: 'Autres pages',
}
const label = (map: Record<string, string>, k: string) => map[k] ?? k

const card: CSSProperties = {
  border: '1px solid var(--theme-elevation-150)',
  borderRadius: 8,
  padding: 16,
  background: 'var(--theme-elevation-50)',
}
const muted: CSSProperties = { color: 'var(--theme-elevation-500)', fontSize: 13 }
const grid = (min: number): CSSProperties => ({
  display: 'grid',
  gridTemplateColumns: `repeat(auto-fill, minmax(${min}px, 1fr))`,
  gap: 16,
})

const fmt = (n: number) => n.toLocaleString('fr-FR')
const pct = (r: number) => `${Math.round(r * 100)} %`
const delta = (now: number, before: number) => {
  if (!before) return now ? 'rien à comparer avant' : ''
  const d = Math.round(((now - before) / before) * 100)
  return `${d > 0 ? '+' : ''}${d} % vs période précédente`
}
const secs = (s: number) =>
  s >= 60 ? `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')}` : `${s} s`

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section style={{ marginTop: 32 }}>
      <h2 style={{ margin: '0 0 4px', fontSize: 18 }}>{title}</h2>
      {hint && <p style={{ ...muted, margin: '0 0 12px' }}>{hint}</p>}
      {children}
    </section>
  )
}

function Kpi({ title, value, sub }: { title: string; value: string; sub?: string }) {
  return (
    <div style={card}>
      <div style={muted}>{title}</div>
      <div style={{ fontSize: 28, fontWeight: 700, margin: '4px 0' }}>{value}</div>
      {sub && <div style={muted}>{sub}</div>}
    </div>
  )
}

/** Horizontal bars: a label, its count and its share. */
function Bars({
  rows,
  empty = 'Rien encore.',
}: {
  rows: Array<{ label: string; n: number }>
  empty?: string
}) {
  const total = rows.reduce((a, r) => a + r.n, 0)
  const max = Math.max(1, ...rows.map((r) => r.n))
  if (!rows.length) return <p style={muted}>{empty}</p>
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      {rows.map((r) => (
        <div
          key={r.label}
          style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 8, alignItems: 'center' }}
        >
          <div
            style={{
              position: 'relative',
              padding: '4px 8px',
              borderRadius: 4,
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                position: 'absolute',
                inset: 0,
                width: `${(100 * r.n) / max}%`,
                background: 'var(--theme-success-100, rgba(16,185,129,0.18))',
              }}
            />
            <span style={{ position: 'relative' }}>{r.label}</span>
          </div>
          <span style={{ ...muted, fontVariantNumeric: 'tabular-nums' }}>
            {fmt(r.n)} · {total ? pct(r.n / total) : '-'}
          </span>
        </div>
      ))}
    </div>
  )
}

/** The days of the period: views as bars, visitors as a line. */
function DailyChart({ series }: { series: SiteStats['series'] }) {
  const w = 900
  const h = 180
  const max = Math.max(1, ...series.map((s) => s.views))
  const bw = w / series.length
  const y = (v: number) => h - 20 - (v / max) * (h - 30)
  const line = series.map((s, i) => `${i ? 'L' : 'M'}${(i + 0.5) * bw},${y(s.visitors)}`).join(' ')
  const every = Math.ceil(series.length / 10)
  return (
    <div style={card}>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        style={{ width: '100%', height: 'auto' }}
        role="img"
        aria-label="Vues et visiteurs par jour"
      >
        {series.map((s, i) => (
          <g key={s.day}>
            <rect
              x={i * bw + 2}
              y={y(s.views)}
              width={Math.max(1, bw - 4)}
              height={h - 20 - y(s.views)}
              fill="rgba(16,185,129,0.45)"
            >
              <title>{`${s.day} : ${s.views} vues, ${s.visitors} visiteurs`}</title>
            </rect>
            {i % every === 0 && (
              <text
                x={(i + 0.5) * bw}
                y={h - 4}
                fontSize="11"
                textAnchor="middle"
                fill="currentColor"
                opacity={0.6}
              >
                {s.day.slice(5).split('-').reverse().join('/')}
              </text>
            )}
          </g>
        ))}
        <path d={line} fill="none" stroke="currentColor" strokeWidth={2} opacity={0.8} />
      </svg>
      <p style={{ ...muted, margin: '8px 0 0' }}>
        Barres : pages vues. Ligne : visiteurs. Max {fmt(max)} vues par jour.
      </p>
    </div>
  )
}

function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  const cell: CSSProperties = {
    padding: '6px 8px',
    borderBottom: '1px solid var(--theme-elevation-100)',
    textAlign: 'left',
  }
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
        <thead>
          <tr>
            {head.map((h, i) => (
              <th
                key={h}
                style={{ ...cell, ...muted, textAlign: i ? 'right' : 'left', fontWeight: 600 }}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td
                  key={j}
                  style={{
                    ...cell,
                    textAlign: j ? 'right' : 'left',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export async function AnalyticsView({
  initPageResult,
  params,
  searchParams,
}: AdminViewServerProps) {
  const { req, permissions, visibleEntities, locale } = initPageResult
  const admin = req.payload.config.routes.admin
  if (!req.user) redirect(`${admin}/login`)
  const asked = Number(
    Array.isArray(searchParams?.days) ? searchParams.days[0] : searchParams?.days,
  )
  const days = (PERIODS as readonly number[]).includes(asked) ? asked : 30
  const [s, months] = await Promise.all([siteStats(req.payload, days), monthlyViews(req.payload)])
  const web = (process.env.WEB_URL || 'https://akavish.gg').replace(/\/+$/, '')
  const t = s.totals

  return (
    <DefaultTemplate
      i18n={req.i18n}
      locale={locale}
      params={params}
      payload={req.payload}
      permissions={permissions}
      searchParams={searchParams}
      user={req.user ?? undefined}
      visibleEntities={visibleEntities}
    >
      <Gutter>
        <div style={{ padding: '24px 0 64px', maxWidth: 1200 }}>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'baseline',
              gap: 16,
              justifyContent: 'space-between',
            }}
          >
            <h1 style={{ margin: 0 }}>Audience</h1>
            <nav style={{ display: 'flex', gap: 8 }}>
              {PERIODS.map((p) => (
                <a
                  key={p}
                  href={`${admin}/analytics?days=${p}`}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 999,
                    border: '1px solid var(--theme-elevation-250)',
                    textDecoration: 'none',
                    color: 'var(--theme-text)',
                    fontWeight: p === days ? 700 : 400,
                    background: p === days ? 'var(--theme-elevation-100)' : 'transparent',
                  }}
                >
                  {p} jours
                </a>
              ))}
            </nav>
          </div>
          <p style={muted}>
            Mesure maison, sans cookie ni donnée perso (tes visites et celles des éditeurs ne
            comptent pas). Les {days} derniers jours, aujourd&apos;hui compris.
          </p>

          <div style={{ ...grid(180), marginTop: 16 }}>
            <Kpi
              title="Visiteurs"
              value={fmt(t.visitors)}
              sub={delta(t.visitors, s.previous.visitors)}
            />
            <Kpi title="Pages vues" value={fmt(t.views)} sub={delta(t.views, s.previous.views)} />
            <Kpi
              title="Lecteurs fidèles"
              value={fmt(t.returningVisitors)}
              sub={`revenus au moins 2 jours · ${fmt(t.newVisitors)} nouveaux`}
            />
            <Kpi
              title="Lus jusqu'au bout"
              value={pct(t.readRate)}
              sub={`${fmt(t.reads)} lectures complètes`}
            />
            <Kpi
              title="Temps de lecture moyen"
              value={secs(t.avgActiveSec)}
              sub="par article ouvert"
            />
            <Kpi
              title="Recherches"
              value={fmt(t.searches)}
              sub={t.searches ? `${pct(t.emptySearches / t.searches)} sans résultat` : undefined}
            />
          </div>

          <Section title="Jour par jour">
            <DailyChart series={s.series} />
          </Section>

          <Section
            title="Articles les plus lus"
            hint="Lu jusqu'au bout : la fin du texte atteinte, après au moins un tiers du temps de lecture."
          >
            {s.topArticles.length ? (
              <Table
                head={['Article', 'Vues', "Lus jusqu'au bout", 'Temps moyen', 'Score scout']}
                rows={s.topArticles.map((a) => [
                  a.slug ? (
                    <a
                      href={`${web}/article/${a.slug}`}
                      target="_blank"
                      rel="noreferrer"
                      style={{ color: 'var(--theme-text)' }}
                    >
                      {a.title}
                    </a>
                  ) : (
                    a.title
                  ),
                  fmt(a.views),
                  pct(a.readRate),
                  secs(a.avgActiveSec),
                  a.scoutScore ?? '-',
                ])}
              />
            ) : (
              <p style={muted}>Pas encore d&apos;article vu sur la période.</p>
            )}
          </Section>

          <div style={{ ...grid(340), marginTop: 8 }}>
            <Section title="D'où ils arrivent" hint="La première page de chaque visite.">
              <Bars rows={s.refs.map((r) => ({ label: label(REF_LABEL, r.ref), n: r.views }))} />
            </Section>
            <Section
              title="Vers les articles, depuis le site"
              hint="La page d'avant, quand on ouvre un article en naviguant."
            >
              <Bars rows={s.via.map((r) => ({ label: label(KIND_LABEL, r.via), n: r.views }))} />
            </Section>
            <Section title="Pages vues par rubrique">
              <Bars rows={s.kinds.map((r) => ({ label: label(KIND_LABEL, r.kind), n: r.views }))} />
            </Section>
            <Section title="Appareils et langues">
              <Bars
                rows={[
                  ...s.devices.map((r) => ({
                    label:
                      r.device === 'mobile'
                        ? 'Mobile'
                        : r.device === 'desktop'
                          ? 'Ordinateur'
                          : r.device,
                    n: r.views,
                  })),
                ]}
              />
              <div style={{ height: 12 }} />
              <Bars
                rows={s.langs.map((r) => ({
                  label:
                    r.lang === 'fr'
                      ? 'Site en français'
                      : r.lang === 'en'
                        ? 'Site en anglais'
                        : r.lang,
                  n: r.views,
                }))}
              />
            </Section>
            <Section title="Recherches les plus tapées">
              <Bars rows={s.searches.top.map((r) => ({ label: r.q, n: r.n }))} />
            </Section>
            <Section
              title="Recherches sans résultat"
              hint="Des idées de sujets, ou des mots que la recherche ne comprend pas."
            >
              <Bars
                rows={s.searches.empty.map((r) => ({ label: r.q, n: r.n }))}
                empty="Aucune, tant mieux."
              />
            </Section>
          </div>

          <Section
            title="Le scout, de bout en bout"
            hint="Les sujets de la période, et ce que deviennent les articles qu'il a rédigés."
          >
            <div style={grid(180)}>
              <Kpi title="Sujets trouvés" value={fmt(s.scout.found)} />
              <Kpi title="Rédigés" value={fmt(s.scout.drafted)} />
              <Kpi title="Publiés" value={fmt(s.scout.published)} />
              <Kpi
                title="Vues moyennes, articles du scout"
                value={fmt(s.scout.scoutArticles.avgViews)}
                sub={`${s.scout.scoutArticles.articles} articles · lus ${pct(s.scout.scoutArticles.readRate)}`}
              />
              <Kpi
                title="Vues moyennes, les autres"
                value={fmt(s.scout.otherArticles.avgViews)}
                sub={`${s.scout.otherArticles.articles} articles · lus ${pct(s.scout.otherArticles.readRate)}`}
              />
            </div>
            <div style={{ marginTop: 16 }}>
              <Table
                head={['Score du sujet', 'Articles publiés', 'Vues moyennes']}
                rows={s.scout.byScore.map((b) => [b.band, fmt(b.articles), fmt(b.avgViews)])}
              />
              <p style={muted}>
                Si les gros scores ne font pas plus de vues, le scout note mal ce qui intéresse.
              </p>
            </div>
          </Section>

          <Section title="Engagement" hint="Compté dans les tables du site, pas mesuré.">
            <div style={grid(180)}>
              <Kpi title="Jeux suivis" value={fmt(s.engagement.gameFollows)} />
              <Kpi title="Suivis esport" value={fmt(s.engagement.esportFollows)} />
              <Kpi title="Lecteurs suivis" value={fmt(s.engagement.readerFollows)} />
              <Kpi title="Commentaires" value={fmt(s.engagement.comments)} />
              <Kpi title="Inscrits newsletter" value={fmt(s.engagement.newsletter)} />
              <Kpi title="Ajouts au backlog" value={fmt(s.engagement.gameListAdds)} />
              <Kpi title="Articles sauvegardés" value={fmt(s.engagement.bookmarks)} />
              <Kpi
                title="Partages (boutons)"
                value={fmt(t.shares)}
                sub={s.shares.map((x) => `${x.network} ${x.n}`).join(' · ') || undefined}
              />
            </div>
          </Section>

          <div style={{ ...grid(340), marginTop: 8 }}>
            <Section title="Le MCP public" hint="Les tools appelés par les assistants IA.">
              <Bars rows={s.mcp.map((r) => ({ label: r.tool, n: r.n }))} />
            </Section>
            <Section title="Sur 12 mois" hint="Pages vues par mois, depuis les totaux du soir.">
              <Bars
                rows={months.filter((m) => m.views).map((m) => ({ label: m.month, n: m.views }))}
                empty="Les totaux du soir commencent à s'accumuler."
              />
            </Section>
          </div>
        </div>
      </Gutter>
    </DefaultTemplate>
  )
}
