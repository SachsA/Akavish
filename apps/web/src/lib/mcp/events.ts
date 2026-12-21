// MCP tool for the Akavish events calendar: list_events.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { splitEvents, type CalendarEvent } from '@/lib/events'
import type { Locale } from '@/lib/i18n/config'
import { log } from '@/lib/log'
import { fetchEvents } from '@/lib/payload'
import { langSchema, pickLocalized, publicUrl, READ_ONLY_ANNOTATIONS, toolError, toolSuccess } from './shared'

export const EVENTS_LIMIT_DEFAULT = 10
export const EVENTS_LIMIT_MAX = 25
export const EVENTS_CALENDAR_PATH = '/conferences/calendar'

const WHEN_VALUES = ['upcoming', 'live', 'past'] as const
type When = (typeof WHEN_VALUES)[number]

const eventItemSchema = z.object({
  slug: z.string(),
  name: z.string(),
  kind: z.enum(['showcase', 'awards', 'expo', 'conference', 'other']),
  startAt: z.string(),
  timeKnown: z.boolean(),
  endAt: z.string().nullable(),
  location: z.string().nullable(),
  streamUrl: z.string().nullable(),
  officialUrl: z.string().nullable(),
  summary: z.string().nullable(),
  articleTitle: z.string().nullable(),
  articleUrl: z.string().nullable(),
  url: z.string(),
})

const listEventsOutputSchema = z.object({
  when: z.enum(WHEN_VALUES),
  lang: z.enum(['en', 'fr']),
  total: z.number(),
  events: z.array(eventItemSchema),
})

export type EventItem = z.infer<typeof eventItemSchema>

/** One calendar event as the tool returns it, in the requested language. */
export function toEventItem(e: CalendarEvent, locale: Locale): EventItem {
  return {
    slug: e.slug,
    name: e.name,
    kind: e.kind,
    startAt: e.startAt,
    timeKnown: e.timeKnown,
    endAt: e.endAt,
    location: e.location,
    streamUrl: e.streamUrl,
    officialUrl: e.officialUrl,
    summary: e.summary ? pickLocalized(locale, e.summary, e.summaryFr) : null,
    articleTitle: e.article ? pickLocalized(locale, e.article.title, e.article.titleFr) : null,
    articleUrl: e.article ? publicUrl(locale, `/article/${e.article.slug}`) : null,
    url: `${publicUrl(locale, EVENTS_CALENDAR_PATH)}#${e.slug}`,
  }
}

/** The events of one part of the calendar, in the site's order (on now and upcoming soonest first, past latest first). */
export function selectEvents(events: CalendarEvent[], when: When, now: number): CalendarEvent[] {
  return splitEvents(events, now)[when]
}

function describeEvent(e: EventItem, i: number): string {
  const date = e.timeKnown ? e.startAt : `${e.startAt.slice(0, 10)} (time not announced)`
  const end = e.endAt ? ` → ${e.endAt.slice(0, 10)}` : ''
  const lines = [`${i + 1}. ${e.name} (${e.kind}) · ${date}${end}${e.location ? ` · ${e.location}` : ''}`]
  if (e.summary) lines.push(`   ${e.summary}`)
  if (e.streamUrl) lines.push(`   Stream: ${e.streamUrl}`)
  if (e.articleUrl) lines.push(`   Akavish recap: ${e.articleTitle} ${e.articleUrl}`)
  lines.push(`   URL: ${e.url}`)
  return lines.join('\n')
}

export function registerEventTools(server: McpServer): void {
  server.registerTool(
    'list_events',
    {
      title: 'List events',
      description:
        'List video game industry events from the akavish.gg calendar: showcases (Nintendo Direct, State of Play, Summer Game Fest), award shows (The Game Awards), expos (Gamescom) and developer conferences. "upcoming" lists the next ones soonest first, "live" the ones on now, "past" the latest ones with the link to the Akavish recap article when there is one. Times are ISO in UTC; when timeKnown is false only the date is known. Read-only.',
      inputSchema: {
        when: z
          .enum(WHEN_VALUES)
          .default('upcoming')
          .describe('Which events: "upcoming" (default), "live" (on now) or "past".'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(EVENTS_LIMIT_MAX)
          .default(EVENTS_LIMIT_DEFAULT)
          .describe(`Maximum number of events to return (default ${EVENTS_LIMIT_DEFAULT}, max ${EVENTS_LIMIT_MAX}).`),
        lang: langSchema,
      },
      outputSchema: listEventsOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ when, limit, lang }) => {
      try {
        const all = await fetchEvents()
        const selected = selectEvents(all, when, Date.now())
        const events = selected.slice(0, limit).map((e) => toEventItem(e, lang))
        const label = when === 'live' ? 'on now' : when
        const text = events.length
          ? [`${events.length} ${label} event(s) on akavish.gg:`, '', ...events.map(describeEvent)].join('\n')
          : `No ${label} events in the akavish.gg calendar.`
        return toolSuccess(text, { when, lang, total: selected.length, events })
      } catch (error) {
        log.error('MCP tool failed', { tool: 'list_events', error })
        return toolError('Unable to load the events calendar right now. Please try again later.')
      }
    }
  )
}
