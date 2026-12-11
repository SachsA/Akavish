// ─── Triage prompt ───────────────────────────────────────────────────────────
// What the model reads to group new items into stories. Pure: builds the
// text and validates the answer, so both are unit-tested without an API call.

import { SCENE_SOURCES } from './score'

export const CATEGORIES = ['news', 'leak', 'review', 'preview', 'conference', 'esport'] as const
export type Category = (typeof CATEGORIES)[number]

/** What an esport story is about (step 4): transfers go to the Mercato, plain results to the morning recap. */
export const ESPORT_KINDS = [
  'transfer',
  'final',
  'qualification',
  'result',
  'tournament',
  'other',
] as const
export type EsportKind = (typeof ESPORT_KINDS)[number]

export interface TriageItem {
  /** Position in the batch, used as the item's id in the prompt. */
  index: number
  title: string
  summary: string
  source: string
}

export interface OpenStory {
  id: number
  title: string
  game?: string | null
  category?: string | null
}

/** An article already on Akavish (published, scheduled or in draft). */
export interface CoveredArticle {
  id: number
  title: string
}

export interface NewStory {
  key: string
  title: string
  game: string | null
  category: Category
  significance: number
  /** Esport stories only. */
  esportKind?: EsportKind | null
}

export interface TriageAnswer {
  new_stories: NewStory[]
  assignments: Array<{ item: number; story: string }>
}

export const TRIAGE_SYSTEM = `You triage incoming items for Akavish, an English-language video game news site covering news, leaks, reviews, previews, showcases and esport (Counter-Strike 2, League of Legends, Valorant, Rocket League, Rainbow Six Siege, Dota 2).

For each item, decide:
1. Is it games news a reader of Akavish would care about? Skip deals and sales, buying guides, "best of" lists, opinion columns, quizzes, sponsored posts, and anything not about games or the games industry.
2. If it is, which story does it belong to? A story is ONE piece of news (an announcement, a leak, a release date, a layoff, a tournament result). Several outlets reporting the same news = one story. Prefer an existing open story when the news matches; create a new story otherwise. Items in this batch can share a new story.

3. Is it already on Akavish? The prompt lists the site's recent articles (A<id>). An item reporting the same news as one of them (the same announcement, figure, record or release, even from another outlet or a day later) goes to "A<id>": it is already covered. Only a genuinely new development (a new figure, a new date, an official confirmation of a rumour, a result) makes a new story.

Before creating a new story, check the open stories carefully, including their game: the same news reported by another outlet, with other words, belongs to the existing story (S<id>). Creating a second story for the same news is the worst mistake here.

For each new story give: a short neutral English headline (no clickbait), the main game (or null), a category (news, leak, review, preview, conference, esport; review and preview are Akavish's own: other outlets' reviews, scores or Metacritic are news; conference is only a story about a showcase, awards show or expo as a whole, as it airs or its recap; one announcement, trailer, award or moment from a show (a game revealed there, a performance on stage) is filed by what it is, usually news; the announcement of an upcoming show, its date or its lineup, is news), and its significance from 0 to 100: how big this news is for gamers on its own, regardless of how many outlets carry it.
Significance guide: 90+ reveal or release date of a huge game (GTA, a new Zelda, a new console), major studio acquisition or closure; 70-89 notable announcement or credible leak about a big franchise, any news about a hugely anticipated game (GTA VI, The Elder Scrolls VI, Intergalactic, a new Zelda), the fate of a known game (cancelled or not, delayed), sales records and market data on big games (Sensor Tower, Circana), a star player's transfer or a major esport final; 60-75 an official update, patch or event from the publisher of a game Akavish follows closely (Counter-Strike 2, League of Legends, Valorant, Rocket League, Rainbow Six Siege, Dota 2, GTA VI); 60-75 the playoffs or final days of a big esport event (CS2 Major, BLAST, IEM, ESL Pro League, Worlds, MSI, VCT Masters or Champions, RLCS Major or Worlds, Six Invitational, The International, Riyadh Masters, PGL Wallachia, BLAST Slam, DreamLeague, ESL One for Dota 2) when a top team is involved (an upset, an elimination, a title), a star player's or coach's statement or controversy, a roster change at a top team; 60-70 the format, schedule, teams or invites of one of those big events, as it starts (a CS2 Major's stages and dates); 60-75 a high-profile story about the leaders or the big companies of games and gaming hardware (Nvidia, AMD, Intel, Microsoft, Sony, Nintendo, Valve, Epic, Take-Two, EA, Ubisoft, Tencent): a scandal or investigation of a CEO, a lawsuit, a regulator, a boss leaving, console or graphics card prices; such stories are games news even when they aren't about a game; 40-69 regular news about a known game (update, trailer, DLC, a review of a mid-size game); below 40 small patches of other games, small indie news, routine esport matches (group stages, minor leagues and regional cups, live match coverage).
Leaks and rumours are category "leak". Esport results, transfers and tournaments are "esport", and so is almost everything from HLTV (Counter-Strike) and VLR.gg (Valorant): teams, players, rosters, invites, Majors, awards.
For an esport story, also give esport_kind (null for any other category):
- "transfer": a signing, a departure, a benching, a player or coach leaving, a team "allowing a player to explore options", a roster announced or completed, a team entering or leaving a game;
- "final": a title won or the grand final of a notable tournament (a CS2 Major, BLAST, IEM, ESL Pro League, PGL, Worlds, MSI, LEC/LCK/LPL/LTA finals, VCT Masters or Champions, an RLCS Major or Worlds, the Six Invitational or a Six Major, the Esports World Cup…);
- "qualification": in one of those big events only, a match that decides something: a team qualifying for the next stage or the playoffs, or being eliminated ("NIP beat Liquid to reach Stage 2 of the Major", "FaZe are out of the Major", "Liquid are out after losing to MIBR"). Every knockout match of those big events is a "qualification" too, as its loser is out: a quarterfinal, a semifinal, a playoff or lower bracket match ("G2 beat Vitality 2-1 in the quarterfinals"), even when the item doesn't say "eliminated". Otherwise only when the item says a team went through or went out;
- "result": every other match or series result, however big the teams or the event: an opener, a win that only moves a team to 1-0, 2-1 or another pool of a Swiss stage, an upset that decides nothing yet ("G2 beat Vitality in the Stage 3 opener", "Falcons beat 100 Thieves 2-1", "FUT beat MOUZ 2-0" are all "result"); also a team going through or out of a group or a stage of a smaller event, standings, a qualifier result, live coverage of matches. These go into the next morning's results round-up, not into an article of their own, so when in doubt between "result" and "qualification", choose "result";
- "tournament": a tournament's announcement, format, dates, venue, invites, teams, prize pool, a league's changes;
- "other": anything else (a player's statement, an award, a controversy, a ban); never a match result.`

/** The user turn: Akavish's articles, open stories, then the new items. */
export function triagePrompt(
  items: TriageItem[],
  open: OpenStory[],
  covered: CoveredArticle[] = [],
): string {
  const stories = open.length
    ? open.map((s) => `S${s.id}: ${s.title}${s.game ? ` [${s.game}]` : ''}`).join('\n')
    : '(none)'
  const articles = covered.length ? covered.map((a) => `A${a.id}: ${a.title}`).join('\n') : '(none)'
  const list = items
    .map(
      (i) =>
        `[${i.index}] (${i.source}) ${i.title}${i.summary ? `\n    ${i.summary.slice(0, 280)}` : ''}`,
    )
    .join('\n')
  return `Already on Akavish (last 3 weeks):\n${articles}\n\nOpen stories (last 3 days):\n${stories}\n\nNew items:\n${list}\n\nAssign every item: to an article it repeats ("A<id>"), to an open story ("S<id>"), to a new story you define ("N1", "N2"…), or "skip".`
}

export const TRIAGE_TOOL = {
  name: 'record_triage',
  description: 'Record the stories and where each new item goes.',
  input_schema: {
    type: 'object',
    properties: {
      new_stories: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            key: { type: 'string', description: 'N1, N2…' },
            title: { type: 'string' },
            game: { type: ['string', 'null'] },
            category: { type: 'string', enum: [...CATEGORIES] },
            significance: { type: 'integer', minimum: 0, maximum: 100 },
            esport_kind: {
              type: ['string', 'null'],
              enum: [...ESPORT_KINDS, null],
              description: 'Esport stories only, null otherwise.',
            },
          },
          required: ['key', 'title', 'game', 'category', 'significance'],
        },
      },
      assignments: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            item: { type: 'integer' },
            story: { type: 'string', description: 'A<id>, S<id>, N<k> or skip' },
          },
          required: ['item', 'story'],
        },
      },
    },
    required: ['new_stories', 'assignments'],
  },
} as const

export type Decision =
  | { kind: 'existing'; storyId: number }
  | { kind: 'new'; story: NewStory }
  | { kind: 'covered'; articleId: number }
  | { kind: 'skip' }

const esportKindOf = (v: unknown): EsportKind | null =>
  typeof v === 'string' && (ESPORT_KINDS as readonly string[]).includes(v)
    ? (v as EsportKind)
    : null

/**
 * Turn the model's answer into one decision per item. Defensive: an item the
 * model forgot, a story id that isn't open, or a new-story key it never
 * defined all fall back to "skip" rather than crashing the run, so one odd
 * answer costs a few items, not the batch.
 */
export function decide(
  answer: TriageAnswer,
  items: TriageItem[],
  open: OpenStory[],
  covered: CoveredArticle[] = [],
): Map<number, Decision> {
  const openIds = new Set(open.map((s) => s.id))
  const articleIds = new Set(covered.map((a) => a.id))
  const newStories = new Map<string, NewStory>()
  for (const s of Array.isArray(answer?.new_stories) ? answer.new_stories : []) {
    if (!s || typeof s.key !== 'string' || typeof s.title !== 'string' || !s.title.trim()) continue
    newStories.set(s.key.trim().toUpperCase(), {
      key: s.key.trim().toUpperCase(),
      title: s.title.trim().slice(0, 200),
      game: typeof s.game === 'string' && s.game.trim() ? s.game.trim().slice(0, 100) : null,
      category: (CATEGORIES as readonly string[]).includes(s.category) ? s.category : 'news',
      significance: Math.max(0, Math.min(100, Math.round(Number(s.significance) || 0))),
      esportKind: esportKindOf((s as unknown as { esport_kind?: unknown }).esport_kind),
    })
  }

  const byItem = new Map<number, string>()
  for (const a of Array.isArray(answer?.assignments) ? answer.assignments : []) {
    if (a && Number.isInteger(a.item) && typeof a.story === 'string')
      byItem.set(a.item, a.story.trim().toUpperCase())
  }

  const out = new Map<number, Decision>()
  for (const item of items) {
    const ref = byItem.get(item.index)
    const existing = ref?.match(/^S(\d+)$/)
    const article = ref?.match(/^A(\d+)$/)
    if (article && articleIds.has(Number(article[1]))) {
      out.set(item.index, { kind: 'covered', articleId: Number(article[1]) })
    } else if (existing && openIds.has(Number(existing[1]))) {
      out.set(item.index, { kind: 'existing', storyId: Number(existing[1]) })
    } else if (ref && newStories.has(ref)) {
      out.set(item.index, { kind: 'new', story: newStories.get(ref)! })
    } else {
      out.set(item.index, { kind: 'skip' })
    }
  }
  // A new story only HLTV or VLR.gg carry is esport, whatever the model said:
  // it filed CS2 roster moves, Major invites and awards from HLTV as "news",
  // which lost them the esport scoring (2026-11-23: 10 of HLTV's 58 stories
  // that week, against 1 of VLR.gg's 54).
  const sources = new Map<NewStory, Set<string>>()
  for (const item of items) {
    const d = out.get(item.index)
    if (d?.kind !== 'new') continue
    const set = sources.get(d.story) ?? new Set<string>()
    set.add(item.source)
    sources.set(d.story, set)
  }
  for (const [story, names] of sources) {
    if (story.category === 'news' && [...names].every((n) => SCENE_SOURCES.has(n)))
      story.category = 'esport'
  }
  // The esport kind only means something on an esport story.
  for (const s of newStories.values()) {
    if (s.category !== 'esport') s.esportKind = null
    else if (!s.esportKind) s.esportKind = 'other'
  }
  return out
}

/** Dry run (no API key, or SCOUT_DRY_RUN): every item its own story, middling significance. */
export function dryRunAnswer(items: TriageItem[]): TriageAnswer {
  return {
    new_stories: items.map((i) => ({
      key: `N${i.index}`,
      title: i.title,
      game: null,
      category: 'news',
      significance: 50,
    })),
    assignments: items.map((i) => ({ item: i.index, story: `N${i.index}` })),
  }
}

// ─── A second look at odd merges (2026-12-10) ────────────────────────────────
// Haiku now and then files an item under the wrong open story: "NAVI defeat
// FUT 2-0 to reach semis in Singapore" under "Minecraft Switch 2 edition gets
// updated control scheme", and HLTV's own report under "G2 beat NIP 2-0 to
// reach PGL Major Singapore semi-finals", already published: no Discord card
// for NAVI's win (Alex). An item and the story it joins that share no word,
// or an esport story naming other teams, get a second look (triage.ts).

const STOP = new Set(
  'with from that this have after will says said their into more over about first game games update updates gets what when than them they been were your just also still could would should does make makes made year years time team teams reach reaches beat beats wins match matches final finals against while their there here where which these those week today night season'.split(
    ' ',
  ),
)

/** The words that say what a headline is about: 4+ letters (not common ones) and acronyms. */
export function keyWords(s: string): { words: Set<string>; acronyms: Set<string> } {
  const tokens = s.split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  const acronyms = new Set(
    tokens.filter((t) => /^[A-Z0-9]{2,6}$/.test(t) && /[A-Z]/.test(t)).map((t) => t.toLowerCase()),
  )
  const words = new Set(
    tokens
      .map((t) => t.toLowerCase())
      .filter((t) => (t.length >= 4 && !STOP.has(t)) || acronyms.has(t)),
  )
  return { words, acronyms }
}

/**
 * Whether filing this item under this open story looks wrong: no word in
 * common, or (esport) each names two teams the other doesn't. Pure, tested.
 */
export function oddMerge(item: { title: string; summary?: string }, story: OpenStory): boolean {
  const it = keyWords(item.title)
  const st = keyWords(story.title)
  const all = keyWords(`${item.title} ${item.summary ?? ''}`)
  if (![...st.words].some((w) => all.words.has(w))) return true
  if (story.category !== 'esport') return false
  // Teams (acronyms) each side names and the other doesn't: two matches.
  const onlyItem = [...it.acronyms].filter((a) => !st.words.has(a))
  const onlyStory = [...st.acronyms].filter((a) => !all.words.has(a))
  // Two each (a match names two teams): one alone is often an event (PGL) or a short name.
  return onlyItem.length >= 2 && onlyStory.length >= 2
}

/** The second look's prompt: the same as the first, with what looked wrong. */
export function secondLookPrompt(
  items: TriageItem[],
  open: OpenStory[],
  covered: CoveredArticle[],
  wrongly: Map<number, OpenStory>,
): string {
  const notes = items
    .map((i) => {
      const s = wrongly.get(i.index)
      return s ? `- [${i.index}] was filed under S${s.id} "${s.title}"` : ''
    })
    .filter(Boolean)
    .join('\n')
  return `Second look. These items were filed under an open story that looks like a different piece of news (another subject, or other teams):\n${notes}\n\nAssign them again. Use an open story only if it is clearly the same news (same teams, same match, same announcement); otherwise define a new story.\n\n${triagePrompt(items, open, covered)}`
}
