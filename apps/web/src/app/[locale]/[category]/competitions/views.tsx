// /esport/competitions (all games, or one: /esport/competitions/cs2; the
// Tournaments tab merged into it on 2026-11-27, its smaller ones folded) and one
// competition (/esport/competitions/<slug>, e.g. cs2-pgl-major): its editions
// on now and coming, its past editions with their winner, its news. Data: the
// CMS's hourly PandaScore sync (esport-leagues / esport-series), laid out by
// lib/esport-competitions.ts. Winners follow anti-spoil (ChampionReveal).
import type { Metadata } from 'next'
import Link from '@/components/LocaleLink'
import { ArticleCard } from '@/components/ArticleCard'
import { EsportNav } from '@/components/EsportNav'
import { EntityNav, EsportCrumbs } from '@/components/esport/EntityNav'
import { EsportFollowButton } from '@/components/esport/EsportFollowButton'
import { MinorCompetitions } from '@/components/esport/MinorCompetitions'
import { EsportGameFilter } from '@/components/EsportGameFilter'
import { JsonLd } from '@/components/JsonLd'
import { ContentUnavailable } from '@/components/StatusMessage'
import { DateRange } from '@/components/esport/DateRange'
import { ChampionReveal } from '@/components/esport/ChampionReveal'
import { ESPORT_GAME_LABEL, type EsportGame } from '@/lib/esport'
import type { Lineup } from '@/lib/esport-teams'
import {
  countryName,
  editionHref,
  editionStatus,
  editionTitle,
  formatPrize,
  groupEditions,
  opensAll,
  palmares,
  sortCompetitions,
  type Competition,
  type CompetitionTeam,
  type Edition,
} from '@/lib/esport-competitions'
import { alternates } from '@/lib/i18n/metadata'
import { localizePath } from '@/lib/i18n/config'
import { absoluteUrl } from '@/lib/site'
import { getMessages, setRequestLocale } from '@/lib/i18n/server'
import {
  fetchArticles,
  fetchEsportCompetitions,
  fetchEsportEditionsAround,
  fetchEsportStages,
  fetchPlayerPages,
  fetchStagePages,
} from '@/lib/payload'
import { breadcrumbList } from '@/lib/structured-data'
import { groupEvents } from '@/lib/esport-tournaments'
import { BIG, EventCard, GameBadge, Logo, TierBadge } from '../tournaments/views'
import { EsportDescriptionText } from '@/components/esport/EsportDescriptionText'
import { CACHE, TAGS } from '@/lib/revalidate'
import { descriptionIn, type EsportDescription } from '@/lib/esport-description'

function Champion({ team, game }: { team: CompetitionTeam; game: EsportGame }) {
  return (
    <ChampionReveal game={game} team={team.pandaId}>
      <Logo src={team.logo} size={20} />
      {team.slug ? (
        <Link href={`/esport/teams/${team.slug}`} className="truncate font-semibold text-white hover:text-emerald-400">
          {team.name}
        </Link>
      ) : (
        <span className="truncate font-semibold text-white">{team.name}</span>
      )}
    </ChampionReveal>
  )
}

/** Its stages as chips: a link when the stage has its tournament page. */
function StageChips({ e, pages }: { e: Edition; pages: Set<string> }) {
  if (e.stages.length < 2 && !e.stages.some((s) => s.slug && pages.has(s.slug))) return null
  return (
    <ul className="mt-3 flex flex-wrap gap-2">
      {e.stages.map((s) => (
        <li key={s.pandaId}>
          {s.slug && pages.has(s.slug) ? (
            <Link
              href={`/esport/tournaments/${s.slug}`}
              className="inline-flex h-7 items-center rounded-full border border-zinc-700 px-3 text-xs text-zinc-200 hover:border-emerald-500 hover:text-white"
            >
              {s.name}
            </Link>
          ) : (
            // No bracket for this stage (yet): plain text, not a button that
            // goes nowhere (2026-12-02, a friend's review).
            <span className="inline-flex h-7 items-center text-xs text-zinc-500">{s.name}</span>
          )}
        </li>
      ))}
    </ul>
  )
}

function EditionCard({ e, pages, locale }: { e: Edition; pages: Set<string>; locale: string }) {
  const t = getMessages()
  const c = e.competition
  const title = c ? editionTitle(c.name, e.name) : e.name
  const href = editionHref(e)
  const prize = formatPrize(e.prizePool, locale)
  const where = countryName(e.country, locale)
  return (
    <article className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-4">
      <div className="flex items-start gap-3">
        <Logo src={c?.logo ?? null} size={36} />
        <div className="min-w-0 flex-1">
          <h3 className="font-bold leading-snug text-white">
            {href ? (
              <Link href={href} className="hover:text-emerald-400">
                {title}
              </Link>
            ) : (
              title
            )}
          </h3>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-400">
            <GameBadge game={e.game} />
            <TierBadge tier={e.tier} />
            <DateRange start={e.beginAt} end={e.endAt} />
            {where && <span>· {where}</span>}
            {prize && <span>· {prize}</span>}
          </p>
          {e.winner && editionStatus(e) === 'past' && (
            <p className="mt-2 flex items-center gap-2 text-sm text-zinc-400">
              <span className="text-xs uppercase tracking-wide">{t.esport.winner}</span>
              <Champion team={e.winner} game={e.game} />
            </p>
          )}
        </div>
      </div>
      <StageChips e={e} pages={pages} />
    </article>
  )
}

function CompetitionRow({ c }: { c: Competition }) {
  const t = getMessages()
  return (
    <li className="flex items-center gap-3 py-3">
      <Logo src={c.logo} size={32} />
      <div className="min-w-0 flex-1">
        <Link href={`/esport/competitions/${c.slug}`} className="font-semibold text-white hover:text-emerald-400">
          {c.name}
        </Link>
        <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-zinc-400">
          <GameBadge game={c.game} />
          <TierBadge tier={c.tier} />
          {c.editions > 0 && <span>{t.esport.editions(c.editions)}</span>}
        </p>
      </div>
      {c.champion && (
        <div className="hidden min-w-0 max-w-[45%] text-right text-xs text-zinc-400 sm:block">
          <span className="block">
            {t.esport.lastWinner} · {c.champion.edition}
          </span>
          <span className="mt-1 inline-flex justify-end text-sm">
            <Champion team={c.champion.team} game={c.game} />
          </span>
        </div>
      )}
    </li>
  )
}

function SectionTitle({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2
      id={id}
      className="mb-4 pb-2 scroll-mt-20 border-b border-zinc-800 text-sm font-semibold uppercase tracking-wider text-zinc-400"
    >
      {children}
    </h2>
  )
}

export async function competitionsIndexMetadata(rawLocale: string, game: EsportGame | null): Promise<Metadata> {
  const locale = setRequestLocale(rawLocale)
  const t = getMessages()
  const title = game ? t.esport.withGame(t.esport.competitionsTitle, ESPORT_GAME_LABEL[game]) : t.esport.competitionsTitle
  const path = game ? `/esport/competitions/${game}` : '/esport/competitions'
  return { title, description: t.esport.competitionsBlurb, alternates: alternates(locale, path) }
}

export async function CompetitionsIndex({ rawLocale, game }: { rawLocale: string; game: EsportGame | null }) {
  const locale = setRequestLocale(rawLocale)
  const t = getMessages()
  const [competitions, editions, stages] = await Promise.all([
    fetchEsportCompetitions().catch(() => null),
    fetchEsportEditionsAround().catch(() => null),
    fetchEsportStages().catch(() => null),
  ])
  const mine = <T extends { game: EsportGame }>(xs: T[] | null) => (xs ?? []).filter((x) => !game || x.game === game)
  // The smaller tournaments of the week (tier C, D): not competitions here,
  // still a bracket each (what the Tournaments tab showed until 2026-11-27).
  const smaller = groupEvents(mine(stages)).filter((g) => !BIG.includes(g.tier))
  // Tier C (since 2026-11-30) apart, folded: the big ones stay on top. A game
  // with few competitions shows them all open (opensAll, 2026-12-02).
  const openAll = opensAll(game, mine(competitions).length)
  const isMinor = (x: { tier: string }) => !openAll && x.tier === 'c'
  const { running, upcoming, recent } = groupEditions(mine(editions).filter((e) => !isMinor(e)))
  const minorNow = (({ running: r, upcoming: u }) => [...r, ...u])(groupEditions(mine(editions).filter(isMinor)))
  const { active, archive } = sortCompetitions(mine(competitions).filter((c) => !isMinor(c)))
  const minorComps = (({ active: a, archive: o }) => [...a, ...o])(sortCompetitions(mine(competitions).filter(isMinor)))
  const shown = [...running, ...upcoming, ...recent, ...minorNow]
  const pages = await fetchStagePages(
    [...new Set(shown.flatMap((e) => e.stages.flatMap((s) => (s.slug ? [s.slug] : []))))].slice(0, 300)
  ).catch(() => new Set<string>())
  const title = game ? t.esport.withGame(t.esport.competitionsTitle, ESPORT_GAME_LABEL[game]) : t.esport.competitionsTitle
  return (
    <div className="max-w-5xl mx-auto px-4 py-12">
      <JsonLd
        data={breadcrumbList(
          [
            { name: t.categories.esport.label, path: '/esport' },
            { name: t.esport.competitionsTitle, path: '/esport/competitions' },
            ...(game ? [{ name: ESPORT_GAME_LABEL[game], path: `/esport/competitions/${game}` }] : []),
          ],
          locale
        )}
      />
      <header className="mb-10">
        <h1 className="text-4xl font-black tracking-tight text-white">{title}</h1>
        <p className="text-zinc-400 mt-2">{t.esport.competitionsBlurb}</p>
      </header>
      <EsportNav active="competitions" game={game} />
      <EsportGameFilter base="/esport/competitions" active={game} />
      {competitions === null ? (
        <ContentUnavailable />
      ) : competitions.length === 0 ? (
        <p className="text-zinc-400">{t.esport.compNone}</p>
      ) : (
        <>
          {[
            { id: 'running', label: t.esport.compRunning, list: running },
            { id: 'upcoming', label: t.esport.compUpcoming, list: upcoming },
            { id: 'recent', label: t.esport.compRecent, list: recent },
          ].map(
            (s) =>
              s.list.length > 0 && (
                <section key={s.id} aria-labelledby={`c-${s.id}`} className="mb-10">
                  <SectionTitle id={`c-${s.id}`}>{s.label}</SectionTitle>
                  <div className="grid gap-4 md:grid-cols-2">
                    {s.list.map((e) => (
                      <EditionCard key={e.id} e={e} pages={pages} locale={locale} />
                    ))}
                  </div>
                  {s.id === 'upcoming' && <p className="mt-3 text-xs text-zinc-400">{t.esport.compSoon}</p>}
                </section>
              )
          )}
          {minorNow.length > 0 && (
            <details className="mb-10">
              <summary className="cursor-pointer text-sm font-semibold text-zinc-300 hover:text-white">
                {t.esport.compMinorNow} ({minorNow.length})
              </summary>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                {minorNow.map((e) => (
                  <EditionCard key={e.id} e={e} pages={pages} locale={locale} />
                ))}
              </div>
            </details>
          )}
          {smaller.length > 0 && (
            <details className="mb-10">
              <summary className="cursor-pointer text-sm font-semibold text-zinc-300 hover:text-white">
                {t.esport.otherEvents} ({smaller.length})
              </summary>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                {smaller.map((g) => (
                  <EventCard key={g.key} g={g} />
                ))}
              </div>
            </details>
          )}
          <section aria-labelledby="c-all">
            <SectionTitle id="c-all">{t.esport.compAll}</SectionTitle>
            <ul className="divide-y divide-zinc-800">
              {active.map((c) => (
                <CompetitionRow key={c.id} c={c} />
              ))}
            </ul>
            {openAll ? (
              // Few of them: the older ones under the others, nothing folded.
              archive.length > 0 && (
                <ul className="divide-y divide-zinc-800 border-t border-zinc-800">
                  {archive.map((c) => (
                    <CompetitionRow key={c.id} c={c} />
                  ))}
                </ul>
              )
            ) : (
              <>
                {/* Tier C: loaded when opened (the page stays light). */}
                <MinorCompetitions count={minorComps.length} game={game} />
                <MinorCompetitions count={archive.length} game={game} set="archive" />
              </>
            )}
          </section>
          <p className="mt-10 text-xs text-zinc-400">{t.esport.compSource}</p>
        </>
      )}
    </div>
  )
}

// ─── One competition ─────────────────────────────────────────────────────────

export async function competitionMetadata(
  rawLocale: string,
  found: { competition: Competition; description?: EsportDescription | null } | null,
  slug: string
): Promise<Metadata> {
  const locale = setRequestLocale(rawLocale)
  const t = getMessages()
  if (!found) return { title: t.meta.notFound }
  const c = found.competition
  return {
    title: `${c.name} (${ESPORT_GAME_LABEL[c.game]})`,
    description: descriptionIn(found.description, locale) ?? t.esport.competitionsBlurb,
    alternates: alternates(locale, `/esport/competitions/${slug}`),
  }
}

function PalmaresTable({ rows, locale }: { rows: Edition[]; locale: string }) {
  const t = getMessages()
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-zinc-800 text-left text-xs uppercase tracking-wider text-zinc-400">
            <th className="py-2 pr-3 font-semibold">{t.esport.edition}</th>
            <th className="py-2 pr-3 font-semibold">{t.esport.dates}</th>
            <th className="hidden py-2 pr-3 font-semibold sm:table-cell">{t.esport.where}</th>
            <th className="hidden py-2 pr-3 font-semibold sm:table-cell">{t.esport.prize}</th>
            <th className="py-2 font-semibold">{t.esport.winner}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-800">
          {rows.map((e) => (
            <tr key={e.id}>
              <td className="py-2.5 pr-3 font-semibold text-white">
                {e.path ? (
                  <Link href={`/esport/competitions/${e.path}`} className="hover:text-emerald-400">
                    {e.name}
                  </Link>
                ) : (
                  e.name
                )}
              </td>
              <td className="py-2.5 pr-3 text-zinc-400">
                <DateRange start={e.beginAt} end={e.endAt} />
              </td>
              <td className="hidden py-2.5 pr-3 text-zinc-400 sm:table-cell">{countryName(e.country, locale) ?? '–'}</td>
              <td className="hidden py-2.5 pr-3 text-zinc-400 sm:table-cell">{formatPrize(e.prizePool, locale) ?? '–'}</td>
              <td className="py-2.5">
                {e.winner && editionStatus(e) === 'past' ? (
                  <Champion team={e.winner} game={e.game} />
                ) : (
                  <span className="text-zinc-500">–</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export async function CompetitionView({
  rawLocale,
  found,
}: {
  rawLocale: string
  found: { competition: Competition; editions: Edition[]; description?: EsportDescription | null }
}) {
  const locale = setRequestLocale(rawLocale)
  const t = getMessages()
  const { competition: c } = found
  const editions = found.editions.map((e) => ({ ...e, competition: e.competition ?? c }))
  const now = new Date()
  const live = editions
    .filter((e) => editionStatus(e, now) !== 'past')
    .sort((a, b) => (a.beginAt ?? '').localeCompare(b.beginAt ?? ''))
  const { main, qualifiers } = palmares(editions.filter((e) => editionStatus(e, now) === 'past'))
  // Everything on the page holds a day, pinged with the competition (TAGS.esportCompetition, 2026-12-07).
  const cache = { tags: [TAGS.esportCompetition(c.slug)], revalidate: CACHE.entity }
  const [pages, news] = await Promise.all([
    fetchStagePages(
      [...new Set(live.flatMap((e) => e.stages.flatMap((s) => (s.slug ? [s.slug] : []))))],
      cache
    ).catch(() => new Set<string>()),
    fetchArticles({ competitionId: c.id, limit: 8, cacheTags: cache.tags, revalidate: cache.revalidate }).catch(
      () => null
    ),
  ])
  // The bar: this competition's own sections (not the whole game's tabs).
  const tabs = [
    ...(live.length
      ? [
          {
            id: 'c-live',
            label: live.some((e) => editionStatus(e, now) === 'running') ? t.esport.compCurrent : t.esport.compNext,
          },
        ]
      : []),
    ...(main.length ? [{ id: 'c-palmares', label: t.esport.palmares }] : []),
    { id: 'c-news', label: t.esport.compNews },
  ]
  return (
    <div className="max-w-5xl mx-auto px-4 py-12">
      <EsportCrumbs
        crumbs={[
          { name: t.categories.esport.label, href: '/esport' },
          { name: ESPORT_GAME_LABEL[c.game], href: `/esport/${c.game}` },
          { name: t.esport.competitions, href: `/esport/competitions/${c.game}` },
          { name: c.name },
        ]}
      />
      <JsonLd
        data={breadcrumbList(
          [
            { name: t.categories.esport.label, path: '/esport' },
            { name: t.esport.competitionsTitle, path: '/esport/competitions' },
            { name: c.name, path: `/esport/competitions/${c.slug}` },
          ],
          locale
        )}
      />
      <header className="mb-10 flex items-start gap-4">
        <Logo src={c.logo} size={64} />
        <div className="min-w-0">
          <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-white">{c.name}</h1>
          <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-zinc-400">
            <GameBadge game={c.game} />
            <TierBadge tier={c.tier} />
            {c.editions > 0 && <span>{t.esport.editions(c.editions)}</span>}
          </p>
          <EsportDescriptionText d={found.description} locale={locale} />
        </div>
      </header>
      <EntityNav tabs={tabs} />

      {live.length > 0 && (
        <section aria-labelledby="c-live" className="mb-10">
          <SectionTitle id="c-live">
            {live.some((e) => editionStatus(e, now) === 'running') ? t.esport.compCurrent : t.esport.compNext}
          </SectionTitle>
          <div className="grid gap-4 md:grid-cols-2">
            {live.map((e) => (
              <EditionCard key={e.id} e={e} pages={pages} locale={locale} />
            ))}
          </div>
        </section>
      )}

      {main.length > 0 && (
        <section aria-labelledby="c-palmares" className="mb-10">
          <SectionTitle id="c-palmares">{t.esport.palmares}</SectionTitle>
          <PalmaresTable rows={main} locale={locale} />
        </section>
      )}
      {qualifiers.length > 0 && (
        <details className="mb-10">
          <summary className="cursor-pointer text-sm font-semibold text-zinc-300 hover:text-white">
            {t.esport.qualifiers(qualifiers.length)}
          </summary>
          <div className="mt-3">
            <PalmaresTable rows={qualifiers} locale={locale} />
          </div>
        </details>
      )}

      <section aria-labelledby="c-news" className="mb-10">
        <SectionTitle id="c-news">{t.esport.compNews}</SectionTitle>
        {news && news.data.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {news.data.map((a) => (
              <ArticleCard key={a.id} article={a} />
            ))}
          </div>
        ) : (
          <p className="text-zinc-400">{t.esport.compNoNews}</p>
        )}
      </section>
      <p className="mt-10 text-xs text-zinc-400">{t.esport.compSource}</p>
    </div>
  )
}

// ─── One edition (2026-11-30) ────────────────────────────────────────────────
// /esport/competitions/<competition>/<edition> ("cs2-iem/cologne-2026"): its
// dates, place, prize pool and winner, its stages (each to its bracket), the
// teams with the lineup they registered, its news (articles ticked with it by
// the CMS). What a precise edition named anywhere links to (Alex: "si tu
// parles d'un precis, si on clique ça redirige vers le precis").

type EditionFound = { competition: Competition; edition: Edition; lineups: Lineup[]; description?: EsportDescription | null }

export async function editionMetadata(rawLocale: string, found: EditionFound | null): Promise<Metadata> {
  const locale = setRequestLocale(rawLocale)
  const t = getMessages()
  if (!found || !found.edition.path) return { title: t.meta.notFound }
  const { competition: c, edition: e } = found
  const title = editionTitle(c.name, e.name)
  return {
    title: `${title} (${ESPORT_GAME_LABEL[c.game]})`,
    description: descriptionIn(found.description, locale) ?? t.esport.editionBlurb(title, ESPORT_GAME_LABEL[c.game]),
    alternates: alternates(locale, `/esport/competitions/${e.path}`),
  }
}

export async function EditionView({ rawLocale, found }: { rawLocale: string; found: EditionFound }) {
  const locale = setRequestLocale(rawLocale)
  const t = getMessages()
  const { competition: c, edition: e } = found
  const title = editionTitle(c.name, e.name)
  const status = editionStatus(e)
  const prize = formatPrize(e.prizePool, locale)
  const where = countryName(e.country, locale)
  const stages = [...e.stages].sort((a, b) => (a.beginAt ?? '').localeCompare(b.beginAt ?? ''))
  // By name: never the winner first, it's only in the header behind anti-spoil.
  const lineups = [...found.lineups].filter((l) => l.team).sort((a, b) => a.team!.name.localeCompare(b.team!.name))
  // Everything on the page holds a day, pinged with the edition (TAGS.esportEdition, 2026-12-07).
  const cache = {
    tags: [e.path ? TAGS.esportEdition(e.path) : TAGS.esportCompetition(c.slug)],
    revalidate: CACHE.entity,
  }
  const [pages, playerPages, news] = await Promise.all([
    fetchStagePages(
      stages.flatMap((s) => (s.slug ? [s.slug] : [])),
      cache
    ).catch(() => new Set<string>()),
    fetchPlayerPages(
      lineups.flatMap((l) => l.players.map((p) => p.pandaId)),
      cache
    ).catch(() => ({}) as Record<number, string>),
    fetchArticles({ editionId: e.id, limit: 8, cacheTags: cache.tags, revalidate: cache.revalidate }).catch(
      () => null
    ),
  ])
  const tabs = [
    ...(stages.length ? [{ id: 'e-stages', label: t.esport.stages }] : []),
    { id: 'e-teams', label: t.esport.teamsTab },
    { id: 'e-news', label: t.esport.compNews },
  ]
  return (
    <div className="max-w-5xl mx-auto px-4 py-12">
      <JsonLd
        data={[
          breadcrumbList(
            [
              { name: t.categories.esport.label, path: '/esport' },
              { name: t.esport.competitionsTitle, path: '/esport/competitions' },
              { name: c.name, path: `/esport/competitions/${c.slug}` },
              { name: title, path: `/esport/competitions/${e.path}` },
            ],
            locale
          ),
          {
            '@context': 'https://schema.org',
            '@type': 'SportsEvent',
            name: title,
            sport: ESPORT_GAME_LABEL[c.game],
            // Google wants a location (2026-12-01, Search Console "Missing
            // field 'location'"): the country when played on site, else online.
            description: descriptionIn(found.description, locale) ?? t.esport.editionBlurb(title, ESPORT_GAME_LABEL[c.game]),
            url: absoluteUrl(localizePath(locale, `/esport/competitions/${e.path}`)),
            ...(c.logo ? { image: c.logo } : {}),
            ...(e.beginAt ? { startDate: e.beginAt } : {}),
            ...(e.endAt ? { endDate: e.endAt } : {}),
            eventStatus: 'https://schema.org/EventScheduled',
            eventAttendanceMode: e.country
              ? 'https://schema.org/OfflineEventAttendanceMode'
              : 'https://schema.org/OnlineEventAttendanceMode',
            location: e.country
              ? {
                  '@type': 'Place',
                  name: where ?? e.country,
                  address: { '@type': 'PostalAddress', addressCountry: e.country },
                }
              : {
                  '@type': 'VirtualLocation',
                  url: absoluteUrl(localizePath(locale, `/esport/competitions/${e.path}`)),
                },
            // Its url too (2026-12-02, Search Console "Missing field 'url' (in
            // 'organizer')"): the competition's page here.
            organizer: {
              '@type': 'Organization',
              name: c.name,
              url: absoluteUrl(localizePath(locale, `/esport/competitions/${c.slug}`)),
            },
            ...(lineups.length
              ? { competitor: lineups.map((l) => ({ '@type': 'SportsTeam', name: l.team!.name })) }
              : {}),
          },
        ]}
      />
      <EsportCrumbs
        crumbs={[
          { name: t.categories.esport.label, href: '/esport' },
          { name: ESPORT_GAME_LABEL[c.game], href: `/esport/${c.game}` },
          { name: t.esport.competitions, href: `/esport/competitions/${c.game}` },
          { name: c.name, href: `/esport/competitions/${c.slug}` },
          { name: e.name || title },
        ]}
      />
      <header className="mb-10 flex items-start gap-4">
        <Logo src={c.logo} size={64} />
        <div className="min-w-0">
          <Link
            href={`/esport/competitions/${c.slug}`}
            className="mb-1 inline-block text-sm font-semibold text-emerald-400 hover:text-emerald-300"
          >
            ← {t.esport.editionOf(c.name)}
          </Link>
          <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-white">{title}</h1>
          <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-zinc-400">
            <GameBadge game={c.game} />
            <TierBadge tier={e.tier} />
            {status !== 'past' && (
              <span className={status === 'running' ? 'font-semibold text-emerald-400' : 'text-zinc-300'}>
                {status === 'running' ? t.esport.editionNow : t.esport.editionSoon}
              </span>
            )}
            <DateRange start={e.beginAt} end={e.endAt} />
            <span>· {where ?? t.esport.online}</span>
            {prize && <span>· {prize}</span>}
          </p>
          <EsportDescriptionText d={found.description} locale={locale} />
          {e.winner && status === 'past' && (
            <p className="mt-3 flex items-center gap-2 text-sm text-zinc-400">
              <span className="text-xs uppercase tracking-wide">{t.esport.winner}</span>
              <Champion team={e.winner} game={e.game} />
            </p>
          )}
          {status !== 'past' && (
            <div className="mt-4">
              <EsportFollowButton
                look="button"
                follow={{
                  kind: 'event',
                  pandaId: e.pandaId,
                  game: e.game,
                  label: title,
                  acronym: null,
                  logo: c.logo,
                  slug: stages.find((s) => s.slug && pages.has(s.slug))?.slug ?? null,
                  at: e.beginAt,
                }}
              />
            </div>
          )}
        </div>
      </header>
      <EntityNav tabs={tabs} />

      {stages.length > 0 && (
        <section aria-labelledby="e-stages" className="mb-10">
          <SectionTitle id="e-stages">{t.esport.stages}</SectionTitle>
          <ul className="grid gap-3 sm:grid-cols-2">
            {stages.map((s) => {
              const inner = (
                <>
                  <span className="block truncate font-semibold text-white">{s.name}</span>
                  <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                    <TierBadge tier={s.tier} />
                    <DateRange start={s.beginAt} end={s.endAt} />
                  </span>
                </>
              )
              return (
                <li key={s.pandaId}>
                  {s.slug && pages.has(s.slug) ? (
                    <Link
                      href={`/esport/tournaments/${s.slug}`}
                      className="block rounded-lg border border-zinc-800 bg-zinc-900/50 px-4 py-3 hover:border-emerald-600"
                    >
                      {inner}
                    </Link>
                  ) : (
                    <div className="rounded-lg border border-zinc-800 px-4 py-3">{inner}</div>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <section aria-labelledby="e-teams" className="mb-10">
        <SectionTitle id="e-teams">{t.esport.editionTeams(lineups.length)}</SectionTitle>
        {lineups.length > 0 ? (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {lineups.map((l) => {
              const team = l.team!
              const name = team.slug ? (
                <Link
                  href={`/esport/teams/${team.slug}`}
                  className="truncate font-bold text-white hover:text-emerald-400"
                >
                  {team.name}
                </Link>
              ) : (
                <span className="truncate font-bold text-white">{team.name}</span>
              )
              return (
                <li
                  key={team.pandaId ?? team.name}
                  className="rounded-lg border border-zinc-800 bg-zinc-900/50 px-4 py-3"
                >
                  <span className="flex items-center gap-2">
                    <Logo src={team.logo} size={24} />
                    {name}
                  </span>
                  {l.players.length > 0 && (
                    <p className="mt-2 text-xs text-zinc-400">
                      {l.players.map((p, i) => (
                        <span key={p.pandaId}>
                          {i > 0 && ', '}
                          {playerPages[p.pandaId] ? (
                            <Link href={`/esport/players/${playerPages[p.pandaId]}`} className="hover:text-white">
                              {p.name}
                            </Link>
                          ) : (
                            p.name
                          )}
                        </span>
                      ))}
                    </p>
                  )}
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="text-zinc-400">{t.esport.editionNoTeams}</p>
        )}
      </section>

      <section aria-labelledby="e-news" className="mb-10">
        <SectionTitle id="e-news">{t.esport.compNews}</SectionTitle>
        {news && news.data.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {news.data.map((a) => (
              <ArticleCard key={a.id} article={a} />
            ))}
          </div>
        ) : (
          <p className="text-zinc-400">{t.esport.editionNoNews}</p>
        )}
      </section>
      <p className="mt-10 text-xs text-zinc-400">{t.esport.teamSource}</p>
    </div>
  )
}
