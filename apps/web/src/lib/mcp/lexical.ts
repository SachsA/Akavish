// Pure Lexical JSON → plain markdown/text converter for MCP responses.
// Inspired by components/LexicalContent.tsx, including Akavish's highlight cards
// and YouTube "Watch" lists.
import { localizePath, type Locale } from '@/lib/i18n/config'
import { absoluteUrl } from '@/lib/site'
import { isVideoList, youtubeId } from '@/lib/youtube'

interface LexicalNode {
  type: string
  tag?: string
  format?: number | string
  text?: string
  url?: string
  fields?: { url?: string; newTab?: boolean }
  listType?: 'bullet' | 'number'
  highlights?: boolean
  children?: LexicalNode[]
}

const IS_BOLD = 1
const IS_ITALIC = 1 << 1
const IS_STRIKETHROUGH = 1 << 2
const IS_CODE = 1 << 4

export const DEFAULT_CONTENT_MAX_CHARS = 8_000

const TRUNCATION_NOTICE: Record<Locale, string> = {
  en: '[Content truncated: read the full article on akavish.gg.]',
  fr: "[Contenu tronqué : lire l'article complet sur akavish.gg.]",
}

function linkTarget(raw: string, locale: Locale): string {
  if (raw.startsWith('/') && !raw.startsWith('//')) {
    return absoluteUrl(localizePath(locale, raw))
  }
  return raw
}

function plainText(node: LexicalNode): string {
  return node.type === 'text' ? (node.text ?? '') : (node.children ?? []).map(plainText).join('')
}

function wrapInline(text: string, marker: string): string {
  const match = /^(\s*)([\s\S]*?)(\s*)$/.exec(text)
  if (!match || !match[2]) return text
  return `${match[1]}${marker}${match[2]}${marker}${match[3]}`
}

function renderText(node: LexicalNode): string {
  let out = node.text ?? ''
  if (!out) return ''
  const format = typeof node.format === 'number' ? node.format : 0
  if (format & IS_CODE) out = wrapInline(out, '`')
  if (format & IS_BOLD) out = wrapInline(out, '**')
  if (format & IS_ITALIC) out = wrapInline(out, '*')
  if (format & IS_STRIKETHROUGH) out = wrapInline(out, '~~')
  return out
}

function renderInline(children: LexicalNode[] | undefined, locale: Locale): string {
  if (!children) return ''
  return children.map((child) => renderInlineNode(child, locale)).join('')
}

function renderInlineNode(node: LexicalNode, locale: Locale): string {
  switch (node.type) {
    case 'text':
      return renderText(node)
    case 'linebreak':
      return '\n'
    case 'link': {
      const raw = node.fields?.url ?? node.url ?? ''
      const label = renderInline(node.children, locale).trim()
      if (!raw || raw === '#') return label
      const href = linkTarget(raw, locale)
      return label ? `[${label}](${href})` : href
    }
    default:
      return node.children ? renderInline(node.children, locale) : ''
  }
}

function renderVideoList(node: LexicalNode): string {
  const lines: string[] = []
  for (const item of node.children ?? []) {
    const kids = item.children ?? []
    const link = kids[kids.length - 1]
    const rawUrl = link?.fields?.url ?? link?.url ?? ''
    if (!youtubeId(rawUrl)) continue
    const title = plainText(link).trim()
    const channel = plainText({ type: 'root', children: kids.slice(0, -1) })
      .replace(/:\s*$/, '')
      .trim()
    const label = channel ? `${channel} · ${title}` : title
    lines.push(label ? `- ${label}: ${rawUrl}` : `- ${rawUrl}`)
  }
  return lines.join('\n')
}

function renderBlock(node: LexicalNode, locale: Locale): string {
  switch (node.type) {
    case 'paragraph':
      return renderInline(node.children, locale).trim()

    case 'heading': {
      const level = Math.min(Math.max(Number((node.tag ?? 'h2').slice(1)) || 2, 1), 6)
      const text = renderInline(node.children, locale).trim()
      return text ? `${'#'.repeat(level)} ${text}` : ''
    }

    case 'list': {
      if (isVideoList(node)) return renderVideoList(node)
      const items = (node.children ?? [])
        .map((item, idx) => {
          const text = renderInline(item.children, locale).replace(/\s+/g, ' ').trim()
          if (!text) return ''
          const prefix = node.listType === 'number' ? `${idx + 1}. ` : '- '
          return `${prefix}${text}`
        })
        .filter(Boolean)
      return items.join('\n')
    }

    case 'quote': {
      const text = renderInline(node.children, locale).trim()
      if (!text) return ''
      return text
        .split('\n')
        .map((line) => `> ${line}`)
        .join('\n')
    }

    case 'linebreak':
      return ''

    default: {
      if (!node.children?.length) return ''
      const hasBlockChildren = node.children.some((c) => ['paragraph', 'heading', 'list', 'quote'].includes(c.type))
      if (hasBlockChildren) {
        return node.children
          .map((child) => renderBlock(child, locale))
          .filter(Boolean)
          .join('\n\n')
      }
      return renderInline(node.children, locale).trim()
    }
  }
}

export function truncateText(text: string, maxChars: number, locale: Locale): { text: string; truncated: boolean } {
  if (text.length <= maxChars) return { text, truncated: false }
  const slice = text.slice(0, maxChars)
  const threshold = Math.floor(maxChars * 0.75)
  const lastParagraph = slice.lastIndexOf('\n\n')
  const lastNewline = slice.lastIndexOf('\n')
  const lastSpace = slice.lastIndexOf(' ')
  const cut =
    lastParagraph >= threshold
      ? lastParagraph
      : lastNewline >= threshold
        ? lastNewline
        : lastSpace >= threshold
          ? lastSpace
          : maxChars
  const body = slice.slice(0, cut).trimEnd()
  return {
    text: `${body}\n\n${TRUNCATION_NOTICE[locale]}`,
    truncated: true,
  }
}

export function lexicalToText(
  content: string,
  options: { locale?: Locale; maxChars?: number } = {}
): { text: string; truncated: boolean } {
  const locale = options.locale ?? 'en'
  const maxChars = options.maxChars ?? DEFAULT_CONTENT_MAX_CHARS

  let root: LexicalNode | null = null
  try {
    const parsed = JSON.parse(content)
    root = parsed?.root ?? parsed ?? null
  } catch {
    return { text: '', truncated: false }
  }

  if (!root || !Array.isArray(root.children)) {
    return { text: '', truncated: false }
  }

  const blocks = root.children
    .map((child) => renderBlock(child, locale))
    .filter(Boolean)
    .join('\n\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

  return truncateText(blocks, maxChars, locale)
}
