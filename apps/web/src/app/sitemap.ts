import type { MetadataRoute } from 'next'
import type { Article } from '@akavish/types'
import { absoluteUrl } from '@/lib/site'
import {
  fetchAllArticleSlugs,
  fetchAllEntitySlugs,
  fetchArticles,
  fetchGameIdsBySlugs,
  fetchEsportCompetitionSlugs,
  fetchEsportEditionPaths,
  fetchEsportTeamSlugs,
  fetchUsedTaxonomyIds,
} from '@/lib/payload'
import { ESPORT_GAME_SLUGS, ESPORT_GAMES } from '@/lib/esport'
import { CATEGORIES } from '@/lib/categories'
import { LOCALES, localizePath } from '@/lib/i18n/config'
import { CACHE, TAGS } from '@/lib/revalidate'

// An hour, its reads too (TAGS.sitemap): new articles go through the news sitemap.
export const revalidate = 3600

type Entry = MetadataRoute.Sitemap[number]

/**
 * One entry per language for a page (English at the bare path, French under
 * /fr), each listing both versions, which is how search engines pair them.
 */
function bothLanguages(
  path: string,
  entry: Omit<Entry, 'url' | 'alternates'>,
): MetadataRoute.Sitemap {
  const languages = Object.fromEntries(LOCALES.map((l) => [l, absoluteUrl(localizePath(l, path))]))
  return LOCALES.map((l) => ({
    ...entry,
    url: absoluteUrl(localizePath(l, path)),
    alternates: { languages },
  }))
}

/**
 * Whether a section has an article (an esport game's: one about that game).
 * Empty sections are noindex until their first one ([category]/list.tsx), so
 * they stay out of here too. The CMS down: listed, like the rest.
 */
async function hasArticles(category: Article['category'], esportGame?: (typeof ESPORT_GAMES)[number]) {
  try {
    const gameIds = esportGame ? await fetchGameIdsBySlugs(ESPORT_GAME_SLUGS[esportGame]) : undefined
    return (
      await fetchArticles({ category, limit: 1, gameIds, cacheTags: [TAGS.sitemap], revalidate: CACHE.sitemap })
    ).total > 0
  } catch {
    return true
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date()
  const [sections, esportGames] = await Promise.all([
    Promise.all(CATEGORIES.map(async (c) => ((await hasArticles(c.value)) ? [c] : []))).then((x) => x.flat()),
    Promise.all(ESPORT_GAMES.map(async (g) => ((await hasArticles('esport', g)) ? [g] : []))).then((x) => x.flat()),
  ])

  const staticEntries: MetadataRoute.Sitemap = [
    ...bothLanguages('/', { lastModified: now, changeFrequency: 'hourly', priority: 1 }),
    ...sections.flatMap((c) =>
      bothLanguages(`/${c.slug}`, { lastModified: now, changeFrequency: 'daily', priority: 0.7 }),
    ),
    ...bothLanguages('/games', { lastModified: now, changeFrequency: 'daily', priority: 0.6 }),
    ...bothLanguages('/games/releases', { lastModified: now, changeFrequency: 'daily', priority: 0.6 }),
    ...['/esport/results', '/esport/calendar', '/esport/transfers', '/conferences/calendar'].flatMap((p) =>
      bothLanguages(p, { lastModified: now, changeFrequency: 'hourly', priority: 0.6 }),
    ),
    // One game's esport news and Mercato (/esport/cs2, /esport/transfers/cs2).
    ...['/esport/competitions', '/esport/teams', '/esport/players'].flatMap((p) =>
      bothLanguages(p, { lastModified: now, changeFrequency: 'daily', priority: 0.6 }),
    ),
    ...ESPORT_GAMES.flatMap((g) => [
      ...(esportGames.includes(g) ? [`/esport/${g}`] : []),
      `/esport/transfers/${g}`,
      `/esport/competitions/${g}`,
      `/esport/teams/${g}`,
      `/esport/players/${g}`,
    ]).flatMap((p) =>
      bothLanguages(p, { lastModified: now, changeFrequency: 'daily', priority: 0.5 }),
    ),
    ...['/about', '/contact', '/mcp', '/privacy', '/terms', '/legal'].flatMap((p) =>
      bothLanguages(p, { lastModified: now, changeFrequency: 'yearly', priority: 0.3 }),
    ),
  ]

  // Pull dynamic content; tolerate a CMS hiccup by falling back to empty lists.
  const [articles, authors, games, tags, companies, platforms, used, competitions, teams, editions, described] =
    await Promise.all([
      fetchAllArticleSlugs().catch(() => []),
      fetchAllEntitySlugs('authors').catch(() => []),
      fetchAllEntitySlugs('games').catch(() => []),
      fetchAllEntitySlugs('tags').catch(() => []),
      fetchAllEntitySlugs('companies').catch(() => []),
      fetchAllEntitySlugs('platforms').catch(() => []),
      // If this one fails we can't tell which pages are empty, so it resolves to
      // `null` and the filter below lets everything through — a sitemap with a
      // few thin pages beats one that silently drops real ones.
      fetchUsedTaxonomyIds().catch(() => null),
      fetchEsportCompetitionSlugs().catch(() => []),
      fetchEsportTeamSlugs().catch(() => []),
      fetchEsportEditionPaths().catch(() => []),
      // Games with their description written: a page a reader just added
      // (lib/game-create.ts in the CMS) waits for it before being listed.
      fetchAllEntitySlugs('games', { 'where[description][exists]': 'true' })
        .then((list) => new Set(list.map((g) => g.id)))
        .catch(() => null),
    ])

  // Only list author and tag pages that have at least one published article.
  // Game, company and console pages are the games library: each has its facts
  // (releases, studios), so all of them are listed; a game once it has its
  // description or an article (2026-12-15: readers add games to their lists,
  // a bare page from IGDB isn't worth listing).
  // Generic so the result keeps the caller's full item type (slug, updatedAt…),
  // not just the `{ id }` the filter needs.
  const inUse = <T extends { id: string }>(items: T[], ids: Set<string> | undefined): T[] =>
    ids ? items.filter((it) => ids.has(it.id)) : items

  // An article not translated yet has no French page worth listing (it shows
  // the English text): English only until its translation exists.
  const articleEntries: MetadataRoute.Sitemap = articles.flatMap((a) => {
    const entry = {
      lastModified: a.updatedAt ? new Date(a.updatedAt) : now,
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    }
    return a.translated
      ? bothLanguages(`/article/${a.slug}`, entry)
      : [{ ...entry, url: absoluteUrl(`/article/${a.slug}`) }]
  })

  const entityEntries = (
    items: { slug: string; updatedAt?: string }[],
    prefix: string,
    priority: number,
  ): MetadataRoute.Sitemap =>
    items.flatMap((it) =>
      bothLanguages(`/${prefix}/${it.slug}`, {
        lastModified: it.updatedAt ? new Date(it.updatedAt) : now,
        changeFrequency: 'weekly',
        priority,
      }),
    )

  return [
    ...staticEntries,
    ...articleEntries,
    ...entityEntries(inUse(authors, used?.authors), 'author', 0.5),
    ...entityEntries(
      described ? games.filter((g) => described.has(g.id) || !used || used.games.has(g.id)) : games,
      'game',
      0.5,
    ),
    ...entityEntries(companies, 'company', 0.4),
    ...entityEntries(platforms, 'platform', 0.4),
    ...entityEntries(inUse(tags, used?.tags), 'tag', 0.4),
    // The esport competitions (2026-11-27): their editions and winners.
    ...entityEntries(
      competitions.map((c) => ({ slug: c.slug, updatedAt: c.lastAt ?? undefined })),
      'esport/competitions',
      0.4,
    ),
    // Their editions of the last three years (2026-11-30): teams, stages, winner.
    ...entityEntries(
      editions.map((e) => ({ slug: e.path, updatedAt: e.endAt ?? undefined })),
      'esport/competitions',
      0.3,
    ),
    // The esport teams that played in the last two years (2026-11-27).
    ...entityEntries(
      teams.map((c) => ({ slug: c.slug, updatedAt: c.lastAt ?? undefined })),
      'esport/teams',
      0.4,
    ),
    // Players left out since 2026-11-30 (Vercel bill: thousands of pages
    // crawled one by one); they stay reachable from their team's page.
  ]
}
