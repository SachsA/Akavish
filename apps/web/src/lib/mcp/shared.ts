// Shared Zod schemas, URL builders and response helpers for the Akavish MCP server.
import { z } from 'zod'
import type { ArticleCategory } from '@akavish/types'
import { CATEGORIES, categoryByValue } from '@/lib/categories'
import { localizePath, type Locale } from '@/lib/i18n/config'
import { pick } from '@/lib/i18n/content'
import { absoluteUrl } from '@/lib/site'

export const langSchema = z
  .enum(['en', 'fr'])
  .default('en')
  .describe(
    'Language of the returned content ("en" or "fr"). Falls back to English when a French translation is not available yet.'
  )

export const CATEGORY_VALUES = CATEGORIES.map((c) => c.value) as [ArticleCategory, ...ArticleCategory[]]

export const categorySchema = z
  .enum(CATEGORY_VALUES)
  .describe('Filter by article category (CMS value: news, leak, review, preview, conference, or esport).')

export const slugSchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must contain only lowercase letters, numbers, and hyphens.')

export const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const

/** Build a canonical public URL on akavish.gg in the requested language. */
export function publicUrl(locale: Locale, path: string): string {
  return absoluteUrl(localizePath(locale, path))
}

export function categoryLabel(value: string): string {
  return categoryByValue(value)?.singular ?? value
}

export function pickLocalized(locale: Locale, en: string, fr: string | null | undefined): string {
  return pick(locale, en, fr)
}

export function toolSuccess<T extends Record<string, unknown>>(text: string, structuredContent: T) {
  return {
    content: [{ type: 'text' as const, text }],
    structuredContent,
  }
}

export function toolError(message: string) {
  return {
    isError: true as const,
    content: [{ type: 'text' as const, text: message }],
  }
}
