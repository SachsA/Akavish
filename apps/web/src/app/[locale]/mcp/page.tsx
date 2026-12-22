// /mcp: how to plug an AI assistant into Akavish's MCP server (/api/mcp).
// One layout, the text in both languages side by side so they stay in step.
// A new tool: add it here too (AGENTS.md → MCP server).
import type { Metadata } from 'next'
import Link from '@/components/LocaleLink'
import { ContentPage } from '@/components/ContentPage'
import { alternates } from '@/lib/i18n/metadata'
import { setRequestLocale } from '@/lib/i18n/server'
import { SITE_URL } from '@/lib/site'

type Params = { params: Promise<{ locale: string }> }

const ENDPOINT = `${SITE_URL}/api/mcp`

const TOOLS = [
  {
    name: 'search_articles',
    en: 'Search the published articles by meaning, by section if you like',
    fr: 'Cherche dans les articles publiés par le sens, par rubrique si besoin',
  },
  {
    name: 'semantic_search',
    en: 'The articles closest in meaning to a question, each with the passage that answers it',
    fr: 'Les articles les plus proches d’une question par le sens, chacun avec le passage qui y répond',
  },
  {
    name: 'get_article',
    en: 'One article: its text, score, game, tags and spoiler warning',
    fr: 'Un article : son texte, sa note, son jeu, ses tags et l’alerte spoiler',
  },
  {
    name: 'list_latest_articles',
    en: 'The newest articles, by section',
    fr: 'Les derniers articles, par rubrique',
  },
  {
    name: 'search_games',
    en: 'Games by name or acronym ("GTA", "CS2")',
    fr: 'Les jeux par nom ou sigle (« GTA », « CS2 »)',
  },
  {
    name: 'get_game',
    en: 'A game: description, release dates per console, time to beat, latest articles',
    fr: 'Un jeu : description, dates de sortie par console, durée de vie, derniers articles',
  },
  {
    name: 'list_upcoming_releases',
    en: 'Releases between two dates (a year at most), by console',
    fr: 'Les sorties entre deux dates (un an au plus), par console',
  },
  {
    name: 'list_events',
    en: 'The events calendar: upcoming, on now or past',
    fr: 'Le calendrier des événements : à venir, en cours ou passés',
  },
]

const TEXT = {
  en: {
    title: 'Akavish in your AI assistant',
    subtitle: 'Our MCP server: the news, games and release dates of Akavish, read by Claude, ChatGPT or Cursor.',
    description:
      "Connect Claude, ChatGPT, Cursor or any MCP client to Akavish's public, read-only MCP server: articles, games, release dates and events.",
    what: 'What it is',
    whatText:
      'MCP (Model Context Protocol) lets an AI assistant use outside tools. Ours gives it Akavish: it searches and reads our articles, looks up a game, its release dates and time to beat, and checks the events calendar, then answers with links to the pages it used.',
    free: 'Free, public and read-only: no account, no key. It only sees what the site shows, and it collects nothing about you.',
    address: 'The address',
    transport: 'Streamable HTTP, no authentication.',
    connect: 'Connect it',
    claude: 'Claude (claude.ai, desktop app)',
    claudeText: 'Settings → Connectors → Add custom connector, then paste the address above.',
    claudeCode: 'Claude Code',
    chatgpt: 'ChatGPT',
    chatgptText:
      'On chatgpt.com/plugins: + → Add custom MCP server, paste the address above, pick No authentication, create it, then install it.',
    cursor: 'Cursor (.cursor/mcp.json)',
    vscode: 'VS Code (.vscode/mcp.json)',
    other: 'Any other client: the address above, Streamable HTTP transport.',
    tools: 'What it can do',
    examples: 'Things to ask',
    asks: [
      'What came out of the last Nintendo Direct?',
      'Which PS5 games are out next month?',
      'How long is Splatoon Raiders, and what did Akavish think of it?',
    ],
    limits: 'Good to know',
    limitsText:
      'Up to 60 requests a minute. Articles come in English or French (ask for French, it falls back to English when a translation is missing). Esport matches are not available: our match data provider does not allow passing it on. Release dates: Akavish (official announcements) and IGDB.com.',
    contact: 'A problem or an idea? Write to us through the',
    contactLink: 'contact page',
  },
  fr: {
    title: 'Akavish dans votre assistant IA',
    subtitle:
      'Notre serveur MCP : l’actu, les jeux et les dates de sortie d’Akavish, lus par Claude, ChatGPT ou Cursor.',
    description:
      'Branchez Claude, ChatGPT, Cursor ou n’importe quel client MCP sur le serveur MCP public d’Akavish, en lecture seule : articles, jeux, dates de sortie et événements.',
    what: 'C’est quoi',
    whatText:
      'MCP (Model Context Protocol) permet à un assistant IA d’utiliser des outils extérieurs. Le nôtre lui donne Akavish : il cherche et lit nos articles, consulte un jeu, ses dates de sortie et sa durée de vie, regarde le calendrier des événements, puis répond avec les liens des pages utilisées.',
    free: 'Gratuit, public et en lecture seule : pas de compte, pas de clé. Il ne voit que ce que le site affiche et ne collecte rien sur vous.',
    address: 'L’adresse',
    transport: 'Streamable HTTP, sans authentification.',
    connect: 'Le brancher',
    claude: 'Claude (claude.ai, app de bureau)',
    claudeText: 'Paramètres → Connecteurs → Ajouter un connecteur personnalisé, puis collez l’adresse ci-dessus.',
    claudeCode: 'Claude Code',
    chatgpt: 'ChatGPT',
    chatgptText:
      'Sur chatgpt.com/plugins : + → Add custom MCP server, collez l’adresse ci-dessus, choisissez No authentication, créez-le, puis installez-le.',
    cursor: 'Cursor (.cursor/mcp.json)',
    vscode: 'VS Code (.vscode/mcp.json)',
    other: 'Tout autre client : l’adresse ci-dessus, transport Streamable HTTP.',
    tools: 'Ce qu’il sait faire',
    examples: 'Des idées de questions',
    asks: [
      'Qu’est-ce qui a été annoncé au dernier Nintendo Direct ?',
      'Quels jeux PS5 sortent le mois prochain ?',
      'Combien de temps dure Splatoon Raiders, et qu’en a pensé Akavish ?',
    ],
    limits: 'Bon à savoir',
    limitsText:
      'Jusqu’à 60 requêtes par minute. Les articles existent en anglais et en français (demandez le français, il reprend l’anglais quand une traduction manque). Les matchs esport ne sont pas disponibles : notre fournisseur de données de matchs n’autorise pas leur partage. Dates de sortie : Akavish (annonces officielles) et IGDB.com.',
    contact: 'Un souci ou une idée ? Écrivez-nous via la',
    contactLink: 'page contact',
  },
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const locale = setRequestLocale((await params).locale)
  const t = TEXT[locale === 'fr' ? 'fr' : 'en']
  return { title: t.title, description: t.description, alternates: alternates(locale, '/mcp') }
}

function Code({ children }: { children: string }) {
  return (
    <pre className="overflow-x-auto rounded-lg border border-zinc-800 bg-zinc-900 p-4 text-sm text-zinc-200">
      <code>{children}</code>
    </pre>
  )
}

export default async function McpPage({ params }: Params) {
  const locale = setRequestLocale((await params).locale)
  const lang = locale === 'fr' ? 'fr' : 'en'
  const t = TEXT[lang]
  return (
    <ContentPage title={t.title} subtitle={t.subtitle} lang={lang}>
      <h2>{t.what}</h2>
      <p>{t.whatText}</p>
      <p>{t.free}</p>

      <h2>{t.address}</h2>
      <Code>{ENDPOINT}</Code>
      <p>{t.transport}</p>

      <h2>{t.connect}</h2>
      <h3 className="font-semibold text-white">{t.claude}</h3>
      <p>{t.claudeText}</p>
      <h3 className="font-semibold text-white">{t.claudeCode}</h3>
      <Code>{`claude mcp add --transport http akavish ${ENDPOINT}`}</Code>
      <h3 className="font-semibold text-white">{t.chatgpt}</h3>
      <p>{t.chatgptText}</p>
      <h3 className="font-semibold text-white">{t.cursor}</h3>
      <Code>{JSON.stringify({ mcpServers: { akavish: { url: ENDPOINT } } }, null, 2)}</Code>
      <h3 className="font-semibold text-white">{t.vscode}</h3>
      <Code>{JSON.stringify({ servers: { akavish: { type: 'http', url: ENDPOINT } } }, null, 2)}</Code>
      <p>{t.other}</p>

      <h2>{t.tools}</h2>
      <ul className="space-y-2">
        {TOOLS.map((tool) => (
          <li key={tool.name}>
            <code className="rounded bg-zinc-900 px-1.5 py-0.5 text-sm text-emerald-300">{tool.name}</code>
            <span className="text-zinc-400">{lang === 'fr' ? ' : ' : ': '}</span>
            {tool[lang]}
          </li>
        ))}
      </ul>

      <h2>{t.examples}</h2>
      <ul className="list-disc space-y-1 pl-5">
        {t.asks.map((q) => (
          <li key={q}>{q}</li>
        ))}
      </ul>

      <h2>{t.limits}</h2>
      <p>{t.limitsText}</p>
      <p>
        {t.contact} <Link href="/contact">{t.contactLink}</Link>.
      </p>
    </ContentPage>
  )
}
