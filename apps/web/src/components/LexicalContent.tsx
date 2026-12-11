import React from 'react'
import { CoverImage } from '@/components/CoverImage'
import { localizePath, type Locale } from '@/lib/i18n/config'
import { linkify, type AutoLink } from '@/lib/autolink'
import type { HighlightImage } from '@/lib/payload'
import { VideoLink } from '@/components/VideoLink'
import { YouTubePlayer } from '@/components/YouTubePlayer'
import { firstVideo, isVideoList, youtubeId } from '@/lib/youtube'

// Minimal renderer for Payload's Lexical rich-text JSON.
// Handles the common node types; unknown nodes fall back to rendering children.

interface LexicalNode {
  type: string
  tag?: string
  format?: number | string
  text?: string
  url?: string
  fields?: { url?: string; newTab?: boolean }
  listType?: 'bullet' | 'number'
  /** A live recap's biggest announcements (lib/recap.ts): shown as cards. */
  highlights?: boolean
  /** On such an item: its game's image (a media id). */
  media?: number
  children?: LexicalNode[]
}

// Bitmask flags Lexical uses for inline text formatting.
const IS_BOLD = 1
const IS_ITALIC = 1 << 1
const IS_STRIKETHROUGH = 1 << 2
const IS_UNDERLINE = 1 << 3
const IS_CODE = 1 << 4

/** One render: the page's language, and the teams / players / competitions to link (lib/autolink.ts). */
interface Ctx {
  locale: Locale
  links: AutoLink[]
  /** Inside an editor's link: no link in a link. */
  inLink: boolean
  /** The images of the recap's cards, by media id. */
  images: Record<number, HighlightImage>
  /** A recap: more air between list items, each game on its own. */
  roomy: boolean
}

function renderText(node: LexicalNode, key: React.Key, ctx: Ctx): React.ReactNode {
  const text = node.text ?? ''
  let el: React.ReactNode = text
  if (ctx.links.length && !ctx.inLink && text) {
    const parts = linkify(text, ctx.links)
    if (parts.some((p) => p.href))
      el = parts.map((p, i) =>
        p.href ? (
          <a key={i} href={localizePath(ctx.locale, p.href)} className="text-emerald-400 hover:underline">
            {p.text}
          </a>
        ) : (
          <React.Fragment key={i}>{p.text}</React.Fragment>
        )
      )
  }
  const format = typeof node.format === 'number' ? node.format : 0

  if (format & IS_CODE)
    el = <code className="bg-zinc-800 px-1 py-0.5 rounded-sm text-sm">{el}</code>
  if (format & IS_BOLD) el = <strong>{el}</strong>
  if (format & IS_ITALIC) el = <em>{el}</em>
  if (format & IS_UNDERLINE) el = <u>{el}</u>
  if (format & IS_STRIKETHROUGH) el = <s>{el}</s>

  return <React.Fragment key={key}>{el}</React.Fragment>
}

/** A node's text, links included. */
function plainText(node: LexicalNode): string {
  return node.type === 'text' ? (node.text ?? '') : (node.children ?? []).map(plainText).join('')
}

/** A "Watch" list (lib/youtube.ts): each video as a player, its channel and title under it. */
function VideoList({ node }: { node: LexicalNode }) {
  const items = node.children ?? []
  return (
    <div className={`my-6 grid gap-4 ${items.length > 1 ? 'sm:grid-cols-2' : ''}`}>
      {items.map((item, i) => {
        const kids = item.children ?? []
        const link = kids[kids.length - 1]
        const id = youtubeId(link?.fields?.url ?? link?.url)
        if (!id) return null
        const title = plainText(link)
        const channel = plainText({ type: 'root', children: kids.slice(0, -1) }).replace(/:\s*$/, '').trim()
        return (
          <figure key={i}>
            <div className="overflow-hidden rounded-lg">
              <YouTubePlayer id={id} title={title} sizes={items.length > 1 ? '(max-width: 640px) 100vw, 384px' : undefined} />
            </div>
            <figcaption className="mt-2 text-sm text-zinc-400">
              {channel && <span className="text-zinc-300">{channel} · </span>}
              {title}
            </figcaption>
          </figure>
        )
      })}
    </div>
  )
}

/** The game page a card's item opens with ("/game/<slug>"), if any. */
function gameHref(item: LexicalNode): string | null {
  const first = item.children?.[0]
  const url = first?.type === 'link' ? (first.fields?.url ?? first.url ?? '') : ''
  return /^\/game\/[^/?#]+$/.test(url) ? url : null
}

/**
 * A live recap's biggest announcements as cards (a QA friend of Alex,
 * 2026-12-11: "en un coup d'oeil tu as direct les giga annonces"): the game's
 * image, its name as the card's title, then the line and its trailer.
 */
function HighlightCards({ node, ctx }: { node: LexicalNode; ctx: Ctx }) {
  return (
    <ul className="my-6 grid gap-4 sm:grid-cols-2">
      {(node.children ?? []).map((item, i) => {
        const href = gameHref(item)
        // Its trailer, played in the card; else its game's image.
        const video = firstVideo(item)
        const img = !video && item.media ? ctx.images[item.media] : undefined
        const all = item.children ?? []
        const at = video ? all.indexOf(video.node as LexicalNode) : -1
        // The trailer's link (and the space before it) leaves the line: the card plays it.
        const kids = at < 0 ? all : all.filter((_, j) => j !== at && !(j === at - 1 && all[j].text?.trim() === ''))
        const title = href ? kids[0] : null
        const rest = href ? kids.slice(1) : kids
        // "<Game>: the line" (French: "<Game> : …") → the title, then "The line".
        const first = rest[0]
        const line = first?.text?.replace(/^\s*:\s*/, '') ?? ''
        const body =
          first?.type === 'text' && /^\s*:/.test(first.text ?? '')
            ? [{ ...first, text: line.charAt(0).toUpperCase() + line.slice(1) }, ...rest.slice(1)]
            : rest
        return (
          <li key={i} className="list-none overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900">
            {video && <YouTubePlayer id={video.id} title={plainText(item)} sizes="(max-width: 640px) 100vw, 384px" />}
            {img && (
              <a
                href={href ? localizePath(ctx.locale, href) : undefined}
                className="relative block aspect-video bg-zinc-800"
                tabIndex={-1}
                aria-hidden="true"
              >
                <CoverImage src={img.url} alt={img.alt} fit={img.fit} sizes="(max-width: 640px) 100vw, 384px" />
              </a>
            )}
            <div className="p-4 leading-relaxed text-zinc-300">
              {title && <div className="mb-1 text-lg font-bold text-white">{renderNode(title, 'title', ctx)}</div>}
              {renderChildren(body, ctx)}
            </div>
          </li>
        )
      })}
    </ul>
  )
}

function renderChildren(children: LexicalNode[] | undefined, ctx: Ctx): React.ReactNode {
  if (!children) return null
  return children.map((child, i) => renderNode(child, i, ctx))
}

function renderNode(node: LexicalNode, key: React.Key, ctx: Ctx): React.ReactNode {
  const locale = ctx.locale
  switch (node.type) {
    case 'text':
      return renderText(node, key, ctx)

    case 'paragraph':
      return (
        <p key={key} className="mb-4 leading-relaxed text-zinc-300">
          {renderChildren(node.children, ctx)}
        </p>
      )

    case 'heading': {
      const tag = (node.tag ?? 'h2') as keyof React.JSX.IntrinsicElements
      const sizes: Record<string, string> = {
        h1: 'text-3xl',
        h2: 'text-2xl',
        h3: 'text-xl',
        h4: 'text-lg',
      }
      return React.createElement(
        tag,
        { key, className: `${sizes[tag] ?? 'text-xl'} font-bold text-white mt-8 mb-3` },
        renderChildren(node.children, ctx)
      )
    }

    case 'list': {
      if (node.highlights) return <HighlightCards key={key} node={node} ctx={ctx} />
      if (isVideoList(node)) return <VideoList key={key} node={node} />
      const Tag = node.listType === 'number' ? 'ol' : 'ul'
      return (
        <Tag
          key={key}
          className={`mb-4 ml-6 ${ctx.roomy ? 'space-y-3' : 'space-y-1'} text-zinc-300 ${
            node.listType === 'number' ? 'list-decimal' : 'list-disc'
          }`}
        >
          {renderChildren(node.children, ctx)}
        </Tag>
      )
    }

    case 'listitem':
      return <li key={key}>{renderChildren(node.children, ctx)}</li>

    case 'quote':
      return (
        <blockquote
          key={key}
          className="border-l-2 border-emerald-600 pl-4 italic text-zinc-400 my-4"
        >
          {renderChildren(node.children, ctx)}
        </blockquote>
      )

    case 'link': {
      // A YouTube link plays over the page (lib/youtube.ts).
      const raw = node.fields?.url ?? node.url ?? '#'
      const video = youtubeId(raw)
      if (video)
        return (
          <VideoLink
            key={key}
            id={video}
            href={raw}
            title={plainText(node).replace(/^▶\s*/, '')}
            className="text-emerald-400 underline hover:text-emerald-300"
          >
            {renderChildren(node.children, { ...ctx, inLink: true })}
          </VideoLink>
        )
      // Site links ("/game/…") stay in the page's language; others are untouched.
      const url = localizePath(locale, raw)
      // Stays a plain <a> on purpose — do NOT "upgrade" this to next/link.
      // These URLs are typed by editors in the CMS and can be anything:
      // external sites, mailto:, or an in-page anchor. <Link> assumes an
      // internal route and would try to client-navigate to all of them.
      return (
        <a
          key={key}
          href={url}
          target={node.fields?.newTab ? '_blank' : undefined}
          rel={node.fields?.newTab ? 'noopener noreferrer' : undefined}
          className="text-emerald-400 underline hover:text-emerald-300"
        >
          {renderChildren(node.children, { ...ctx, inLink: true })}
        </a>
      )
    }

    case 'linebreak':
      return <br key={key} />

    default:
      // Unknown node type: render its children if any.
      return node.children ? (
        <React.Fragment key={key}>{renderChildren(node.children, ctx)}</React.Fragment>
      ) : null
  }
}

export function LexicalContent({
  content,
  locale = 'en',
  links = [],
  images = {},
  roomy = false,
}: {
  content: string
  locale?: Locale
  /** Teams, players and competitions to link wherever the text names them (esport articles). */
  links?: AutoLink[]
  /** The images of a live recap's biggest announcements, by media id (lib/recap.ts). */
  images?: Record<number, HighlightImage>
  /** A recap (category Conference): more air between list items. */
  roomy?: boolean
}) {
  let root: LexicalNode | null = null
  try {
    const parsed = JSON.parse(content)
    root = parsed?.root ?? parsed ?? null
  } catch {
    root = null
  }

  if (!root || !root.children) {
    return <p className="text-zinc-400">{locale === 'fr' ? 'Pas de contenu.' : 'No content.'}</p>
  }

  return <div>{renderChildren(root.children, { locale, links, inLink: false, images, roomy })}</div>
}
