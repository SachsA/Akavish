// MCP tool for esport matches: list_esport_matches.
//
// The match data comes from PandaScore, synced by the CMS. On the free plan
// (Fixture), PandaScore's terms (articles 6.3 and 6.4) allow showing it on our
// own website only, and forbid passing it on to third parties, free or paid.
// A public API is a third party, so this tool stays a pointer to Akavish's
// pages: match name, game, competition, start time and the page's URL. Never
// scores, winners, best-of, streams, rosters or logos: the two teams appear
// only in the match name ("A vs B"), as on the page. PROGRESS.md "Known notes".
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { ESPORT_GAME_LABEL, ESPORT_GAMES, type EsportGame, type EsportRow } from '@/lib/esport'
import type { Locale } from '@/lib/i18n/config'
import { log } from '@/lib/log'
import { fetchEsportMatches } from '@/lib/payload'
import { publicUrl, READ_ONLY_ANNOTATIONS, toolError, toolSuccess } from './shared'

export const ESPORT_LIMIT_DEFAULT = 10
export const ESPORT_LIMIT_MAX = 25
export const ESPORT_SOURCE = 'Source: PandaScore (schedules synced by Akavish). Scores are on akavish.gg only.'

const STATUS_VALUES = ['live', 'upcoming', 'finished'] as const
type MatchStatus = (typeof STATUS_VALUES)[number]

const matchItemSchema = z.object({
  name: z.string(),
  game: z.enum(ESPORT_GAMES),
  gameLabel: z.string(),
  tournament: z.string(),
  stage: z.string(),
  status: z.enum(STATUS_VALUES),
  beginAt: z.string(),
  url: z.string(),
})

const listEsportMatchesOutputSchema = z.object({
  status: z.enum(STATUS_VALUES),
  game: z.enum(ESPORT_GAMES).nullable(),
  lang: z.enum(['en', 'fr']),
  total: z.number(),
  source: z.string(),
  matches: z.array(matchItemSchema),
})

export type MatchItem = z.infer<typeof matchItemSchema>

/** The rows of one status: on now and upcoming from the Schedule, finished from the Results. */
export function selectMatches(
  rows: { calendar: EsportRow[]; results: EsportRow[] },
  status: MatchStatus,
  game: EsportGame | undefined
): EsportRow[] {
  const picked =
    status === 'finished'
      ? rows.results.filter((r) => r.status === 'finished')
      : rows.calendar.filter((r) => r.status === (status === 'live' ? 'running' : 'not_started'))
  return game ? picked.filter((r) => r.game === game) : picked
}

/**
 * One match as the tool returns it: no score, winner, roster or logo. The URL is
 * the stage's bracket page when the sync knows it, else Results or Schedule.
 */
export function toMatchItem(r: EsportRow, status: MatchStatus, locale: Locale): MatchItem {
  const path = r.tournamentSlug
    ? `/esport/tournaments/${r.tournamentSlug}`
    : status === 'finished'
      ? '/esport/results'
      : '/esport/calendar'
  return {
    name: r.name || `${r.t1.name} vs ${r.t2.name}`,
    game: r.game,
    gameLabel: ESPORT_GAME_LABEL[r.game],
    tournament: r.event,
    stage: r.stage,
    status,
    beginAt: r.at,
    url: publicUrl(locale, path),
  }
}

export function registerEsportTools(server: McpServer): void {
  server.registerTool(
    'list_esport_matches',
    {
      title: 'List esport matches',
      description:
        'List esport matches covered by akavish.gg (CS2, Valorant, League of Legends, Rainbow Six Siege, Rocket League, Dota 2): "live" (on now), "upcoming" (next 7 days, soonest first) or "finished" (last 3 days, latest first). Returns the match name, game, competition, stage, start time (ISO, UTC) and the akavish.gg page to follow it. Scores and winners are never returned (data licence and anti-spoiler): send the user to the page for results. Read-only.',
      inputSchema: {
        status: z
          .enum(STATUS_VALUES)
          .default('live')
          .describe('Which matches: "live" (default, on now), "upcoming" or "finished".'),
        game: z
          .enum(ESPORT_GAMES)
          .optional()
          .describe('Filter by game: cs2, valorant, lol, r6 (Rainbow Six Siege), rl (Rocket League) or dota2.'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(ESPORT_LIMIT_MAX)
          .default(ESPORT_LIMIT_DEFAULT)
          .describe(`Maximum number of matches to return (default ${ESPORT_LIMIT_DEFAULT}, max ${ESPORT_LIMIT_MAX}).`),
        lang: z.enum(['en', 'fr']).default('en').describe('Language of the returned akavish.gg URLs ("en" or "fr").'),
      },
      outputSchema: listEsportMatchesOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ status, game, limit, lang }) => {
      try {
        const [calendar, results] = await Promise.all([
          status === 'finished' ? Promise.resolve([]) : fetchEsportMatches('calendar'),
          status === 'finished' ? fetchEsportMatches('results') : Promise.resolve([]),
        ])
        const selected = selectMatches({ calendar, results }, status, game)
        const matches = selected.slice(0, limit).map((r) => toMatchItem(r, status, lang))
        const label = status === 'live' ? 'live' : status
        const scope = game ? ` ${ESPORT_GAME_LABEL[game]}` : ''
        const text = matches.length
          ? [
              `${matches.length} ${label}${scope} esport match(es) on akavish.gg (scores on the pages only):`,
              '',
              ...matches.map(
                (m, i) =>
                  `${i + 1}. ${m.name} · ${m.gameLabel} · ${[m.tournament, m.stage].filter(Boolean).join(', ')} · ${m.beginAt}\n   URL: ${m.url}`
              ),
              '',
              ESPORT_SOURCE,
            ].join('\n')
          : `No ${label}${scope} esport matches right now on akavish.gg.\n${ESPORT_SOURCE}`
        return toolSuccess(text, {
          status,
          game: game ?? null,
          lang,
          total: selected.length,
          source: ESPORT_SOURCE,
          matches,
        })
      } catch (error) {
        log.error('MCP tool failed', { tool: 'list_esport_matches', error })
        return toolError('Unable to load esport matches right now. Please try again later.')
      }
    }
  )
}
