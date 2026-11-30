import type { MetadataRoute } from 'next'
import { absoluteUrl } from '@/lib/site'

// AI training crawlers (2026-11-30, Vercel bill): they read every page to
// train models and send no readers. Search engines and the AI search bots
// that link back (OAI-SearchBot, ChatGPT-User, PerplexityBot) stay allowed.
export const AI_TRAINING_BOTS = [
  'GPTBot',
  'ClaudeBot',
  'anthropic-ai',
  'CCBot',
  'Bytespider',
  'Amazonbot',
  'meta-externalagent',
  'FacebookBot',
  'Applebot-Extended',
  'Google-Extended',
  'cohere-ai',
  'Diffbot',
  'Omgilibot',
  'ImagesiftBot',
  'Timpibot',
]

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        // `/monitoring` is Sentry's tunnel endpoint, not a page.
        disallow: ['/api/', '/account', '/sign-in', '/sign-up', '/monitoring'],
      },
      { userAgent: AI_TRAINING_BOTS, disallow: '/' },
    ],
    // The full sitemap, and the Google News one (last 48 hours of articles).
    sitemap: [absoluteUrl('/sitemap.xml'), absoluteUrl('/news-sitemap.xml')],
  }
}
