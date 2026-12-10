// ─── Article ───────────────────────────────────────────────────────────────

export type ArticleCategory = 'news' | 'leak' | 'review' | 'preview' | 'conference' | 'esport'

export type ArticleStatus = 'draft' | 'published' | 'archived'

export interface Article {
  id: string
  slug: string
  title: string
  excerpt: string
  /** The cards' line under the title (CMS lib/hook.ts); cards fall back to the excerpt. */
  hook?: string
  content: string
  category: ArticleCategory
  status: ArticleStatus
  coverImage?: string
  /**
   * Same cover, 960px wide ('card' variant). For lists on clients that can't
   * resize on the fly (the mobile app): the hero is 1920px. The web doesn't
   * need it, next/image resizes.
   */
  coverImageCard?: string
  /** The editor's alt text for the cover (required on uploads in the CMS). */
  coverImageAlt?: string
  /** Who the cover photo is from ("BLAST / Luc Bouchon"), shown under it. */
  coverImageCredit?: string
  /** 'contain': show the cover whole (a logo, a tall or square picture), not cropped to 16:9. */
  coverImageFit?: 'contain'
  /** The focal point set in the CMS (0-100 each way): what a 16:9 crop keeps. */
  coverImageFocus?: { x: number; y: number }
  tags: string[]
  game?: Game
  author: Author
  publishedAt?: string
  createdAt: string
  updatedAt: string
  seo?: { title?: string; description?: string }
  /** Picked by the editor as the homepage lead story. */
  featured?: boolean
  /** Drafted with the AI scout and approved by an editor: the article shows a note. */
  aiAssisted?: boolean
  /** Reviews: the verdict out of 10. */
  score?: number
  /** Gives away a match result (esport recap, final): blurred in lists for readers who hide scores. */
  spoiler?: boolean
  /** The esport competitions it's about (ticked by the CMS): links to their pages. */
  competitions?: Array<{ slug: string; name: string; aliases?: string[] }>
  /**
   * The precise editions it's about ("IEM Cologne 2026", ticked by the CMS):
   * `path` under /esport/competitions/, `names` the ways a text writes it (the
   * yearless ones only when no year follows).
   */
  editions?: Array<{ path: string; name: string; names: string[] }>
  /** The esport teams it's about (ticked by the CMS): links to their pages. */
  teams?: Array<{ slug: string; name: string; acronym?: string; aliases?: string[] }>
  /** The esport players it's about (ticked by the CMS): links to their pages. */
  players?: Array<{ slug: string; name: string; aliases?: string[] }>
  /**
   * The French version, machine-translated in the CMS (apps/cms/src/lib/translate.ts).
   * Absent until it exists. The web swaps it in on /fr pages.
   */
  fr?: ArticleTranslation
}

export interface ArticleTranslation {
  title: string
  excerpt: string
  hook?: string
  /** Lexical JSON, like `content`. */
  content: string
  seo?: { title?: string; description?: string }
  coverImageAlt?: string
  /** auto (Claude), edited (corrected by hand), pending (being redone after an English change). */
  status?: 'auto' | 'edited' | 'pending' | 'failed'
}

// ─── Game ──────────────────────────────────────────────────────────────────

export interface Game {
  id: string
  slug: string
  name: string
  coverImage?: string
  /** Console slugs ("ps5", "switch-2"…: the CMS Platforms collection). */
  platforms: string[]
  genre: string[]
  releaseDate?: string
}

// ─── Author ────────────────────────────────────────────────────────────────

export interface Author {
  id: string
  slug?: string
  name: string
  avatar?: string
  bio?: string
}

// ─── Pagination ────────────────────────────────────────────────────────────

export interface PaginatedResponse<T> {
  data: T[]
  total: number
  page: number
  perPage: number
  totalPages: number
}

// ─── API ───────────────────────────────────────────────────────────────────

export interface ApiError {
  message: string
  code?: string
  status: number
}
