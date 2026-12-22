// MCP tools for Akavish public articles: search_articles, get_article, list_latest_articles.
import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { searchPassages, searchPublishedArticles } from '@/lib/article-search'
import { isInLanguage } from '@/lib/i18n/content'
import { log } from '@/lib/log'
import { fetchArticleBySlug, fetchArticles } from '@/lib/payload'
import { lexicalToText } from './lexical'
import {
  categoryLabel,
  categorySchema,
  langSchema,
  publicUrl,
  READ_ONLY_ANNOTATIONS,
  slugSchema,
  toolError,
  toolSuccess,
} from './shared'

export const ARTICLE_LIMIT_DEFAULT = 10
export const ARTICLE_LIMIT_MAX = 25

export const articleSummarySchema = z.object({
  slug: z.string(),
  title: z.string(),
  excerpt: z.string(),
  category: z.string(),
  game: z.string().nullable(),
  publishedAt: z.string().nullable(),
  url: z.string(),
})

export type ArticleSummary = z.infer<typeof articleSummarySchema>

export const semanticSearchOutputSchema = z.object({
  query: z.string(),
  lang: z.enum(['en', 'fr']),
  results: z.array(
    z.object({
      slug: z.string(),
      title: z.string(),
      url: z.string(),
      passage: z.string(),
      passageLang: z.enum(['en', 'fr']),
      score: z.number(),
    })
  ),
})

export const searchArticlesOutputSchema = z.object({
  query: z.string(),
  lang: z.enum(['en', 'fr']),
  total: z.number(),
  engine: z.enum(['cms', 'meilisearch', 'semantic', 'keywords']),
  articles: z.array(articleSummarySchema),
})

export const listLatestArticlesOutputSchema = z.object({
  lang: z.enum(['en', 'fr']),
  category: z.string().nullable(),
  total: z.number(),
  articles: z.array(articleSummarySchema),
})

export const getArticleOutputSchema = z.object({
  slug: z.string(),
  title: z.string(),
  excerpt: z.string(),
  category: z.string(),
  score: z.number().nullable(),
  author: z.string().nullable(),
  game: z
    .object({
      slug: z.string(),
      name: z.string(),
    })
    .nullable(),
  tags: z.array(z.string()),
  publishedAt: z.string().nullable(),
  spoiler: z.boolean(),
  translated: z.boolean(),
  url: z.string(),
  truncated: z.boolean(),
  content: z.string(),
})

function formatDate(iso: string | null): string {
  if (!iso) return 'date unknown'
  return iso.slice(0, 10)
}

function formatArticleList(header: string, articles: ArticleSummary[]): string {
  if (!articles.length) return `${header}\n\nNo published articles found.`
  const lines = articles.map((a, i) => {
    const meta = [categoryLabel(a.category), a.game, formatDate(a.publishedAt)].filter(Boolean).join(' · ')
    return `${i + 1}. ${a.title} (${meta})\n   ${a.excerpt}\n   URL: ${a.url}`
  })
  return `${header}\n\n${lines.join('\n\n')}`
}

export function registerArticleTools(server: McpServer): void {
  server.registerTool(
    'search_articles',
    {
      title: 'Search articles',
      description:
        'Search published articles on akavish.gg (news, leaks, reviews, previews, conferences, esport) by meaning: a question or a vague description works ("the new FromSoftware game", "studios with layoffs"), in English or French, typos included; keyword matching when nothing is close in meaning. Read-only.',
      inputSchema: {
        query: z.string().trim().min(1).max(100).describe('Search query (keywords or game name/acronym).'),
        category: categorySchema.optional(),
        limit: z
          .number()
          .int()
          .min(1)
          .max(ARTICLE_LIMIT_MAX)
          .default(ARTICLE_LIMIT_DEFAULT)
          .describe(
            `Maximum number of articles to return (default ${ARTICLE_LIMIT_DEFAULT}, max ${ARTICLE_LIMIT_MAX}).`
          ),
        lang: langSchema,
      },
      outputSchema: searchArticlesOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ query, category, limit, lang }) => {
      try {
        const result = await searchPublishedArticles({
          query: { q: query, category, page: 1 },
          limit,
          locale: lang,
          withFacets: false,
          route: '/api/mcp',
        })
        const articles: ArticleSummary[] = result.hits.map((hit) => ({
          slug: hit.slug,
          title: hit.title,
          excerpt: hit.excerpt,
          category: hit.category,
          game: hit.game ?? null,
          publishedAt: hit.publishedAt ?? null,
          url: publicUrl(lang, `/article/${hit.slug}`),
        }))
        const header = `Found ${result.total} published article(s) for "${query}"${category ? ` in ${category}` : ''} (showing ${articles.length}):`
        return toolSuccess(formatArticleList(header, articles), {
          query,
          lang,
          total: result.total,
          engine: result.engine,
          articles,
        })
      } catch (error) {
        log.error('MCP tool failed', { tool: 'search_articles', error })
        return toolError('Unable to search articles right now. Please try again later.')
      }
    }
  )

  server.registerTool(
    'semantic_search',
    {
      title: 'Semantic search with passages',
      description:
        'Find the akavish.gg articles closest in meaning to a question or topic, each with its most relevant passage (about 300 words, English or French) to quote or answer from, plus its URL. Returns nothing when no article is close enough. Use get_article for the full text. Read-only.',
      inputSchema: {
        query: z.string().trim().min(1).max(300).describe('A question or topic, in English or French.'),
        limit: z.number().int().min(1).max(10).default(5).describe('Maximum number of articles (default 5, max 10).'),
        lang: langSchema,
      },
      outputSchema: semanticSearchOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ query, limit, lang }) => {
      try {
        const hits = await searchPassages(query, limit)
        const results = hits.map((h) => ({
          slug: h.slug,
          title: h.title,
          url: publicUrl(lang, `/article/${h.slug}`),
          passage: h.text,
          passageLang: h.locale === 'fr' ? ('fr' as const) : ('en' as const),
          score: Math.round(h.score * 1000) / 1000,
        }))
        const text = results.length
          ? [
              `${results.length} article(s) close in meaning to "${query}":`,
              ...results.map((r, i) => `\n${i + 1}. ${r.title}\n   URL: ${r.url}\n   Passage: ${r.passage}`),
            ].join('\n')
          : `No article on akavish.gg is close enough in meaning to "${query}".`
        return toolSuccess(text, { query, lang, results })
      } catch (error) {
        log.error('MCP tool failed', { tool: 'semantic_search', error })
        return toolError('Semantic search is unavailable right now. Try search_articles instead.')
      }
    }
  )

  server.registerTool(
    'get_article',
    {
      title: 'Get article',
      description:
        'Read a single published article on akavish.gg by its slug. Returns metadata (category, review score if any, author, game, tags, published date, spoiler flag) and the article body converted to readable markdown/text (truncated around 8,000 characters if long). Read-only.',
      inputSchema: {
        slug: slugSchema.describe('Article slug (the part after /article/ in an akavish.gg URL).'),
        lang: langSchema,
      },
      outputSchema: getArticleOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ slug, lang }) => {
      try {
        const article = await fetchArticleBySlug(slug, lang)
        if (!article) {
          return toolError(`No published article found with slug "${slug}".`)
        }
        const translated = isInLanguage(article, lang)
        const { text, truncated } = lexicalToText(article.content, { locale: lang })
        const url = publicUrl(lang, `/article/${article.slug}`)
        const spoiler = Boolean(article.spoiler)

        const payload = {
          slug: article.slug,
          title: article.title,
          excerpt: article.excerpt,
          category: article.category,
          score: article.score ?? null,
          author: article.author?.name ?? null,
          game: article.game ? { slug: article.game.slug, name: article.game.name } : null,
          tags: article.tags,
          publishedAt: article.publishedAt ?? null,
          spoiler,
          translated,
          url,
          truncated,
          content: text,
        }

        const notices: string[] = []
        if (spoiler) {
          notices.push(
            lang === 'fr'
              ? '⚠️ SPOILER : cet article peut révéler des résultats de match.'
              : '⚠️ SPOILER: This article may give away match results.'
          )
        }
        if (lang === 'fr' && !translated) {
          notices.push('Note : traduction française indisponible, version originale anglaise affichée.')
        }

        const metaParts = [
          `Category: ${categoryLabel(article.category)}`,
          article.score != null ? `Score: ${article.score}/10` : null,
          article.author?.name ? `Author: ${article.author.name}` : null,
          article.game ? `Game: ${article.game.name}` : null,
          `Published: ${formatDate(article.publishedAt ?? null)}`,
          article.tags.length ? `Tags: ${article.tags.join(', ')}` : null,
          `URL: ${url}`,
        ].filter(Boolean)

        const summary = [
          ...notices,
          `# ${article.title}`,
          metaParts.join(' | '),
          article.excerpt ? `\n${article.excerpt}` : '',
          text ? `\n${text}` : '',
        ]
          .filter(Boolean)
          .join('\n')

        return toolSuccess(summary, payload)
      } catch (error) {
        log.error('MCP tool failed', { tool: 'get_article', error })
        return toolError('Unable to load this article right now. Please try again later.')
      }
    }
  )

  server.registerTool(
    'list_latest_articles',
    {
      title: 'List latest articles',
      description:
        'List the most recently published articles on akavish.gg, optionally filtered by category (news, leak, review, preview, conference, esport). Sorted newest first. Read-only.',
      inputSchema: {
        category: categorySchema.optional(),
        limit: z
          .number()
          .int()
          .min(1)
          .max(ARTICLE_LIMIT_MAX)
          .default(ARTICLE_LIMIT_DEFAULT)
          .describe(
            `Maximum number of articles to return (default ${ARTICLE_LIMIT_DEFAULT}, max ${ARTICLE_LIMIT_MAX}).`
          ),
        lang: langSchema,
      },
      outputSchema: listLatestArticlesOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ category, limit, lang }) => {
      try {
        const res = await fetchArticles({
          category,
          limit,
          page: 1,
          locale: lang,
        })
        const articles: ArticleSummary[] = res.data.map((a) => ({
          slug: a.slug,
          title: a.title,
          excerpt: a.excerpt,
          category: a.category,
          game: a.game?.name ?? null,
          publishedAt: a.publishedAt ?? null,
          url: publicUrl(lang, `/article/${a.slug}`),
        }))
        const header = `Latest ${articles.length} published article(s)${category ? ` in ${category}` : ''} (total: ${res.total}):`
        return toolSuccess(formatArticleList(header, articles), {
          lang,
          category: category ?? null,
          total: res.total,
          articles,
        })
      } catch (error) {
        log.error('MCP tool failed', { tool: 'list_latest_articles', error })
        return toolError('Unable to list the latest articles right now. Please try again later.')
      }
    }
  )
}
