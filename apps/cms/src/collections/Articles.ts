import { APIError, type CollectionConfig, type Where } from 'payload'
import { authorIdOf, editorRole, editors, isEditorUser, staff } from '../access/roles'
import { purgeArticleComments } from '../lib/comments'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { slugField } from '../fields/slug'
import { syncArticleToSearch, removeArticleFromSearch } from '../lib/article-search-sync'
import { revalidateAfterChange, revalidateAfterDelete } from '../lib/revalidate-web'
import { isLiveArticle, sourceHash, stableJson } from '../lib/translate'
import { notifyArticle } from '../lib/esport-follows'
import { notifyGameFollowers } from '../lib/game-notify'
import { queueSocialPost } from '../social/post'
import { HOOK_MAX, hookNeed, queueHook } from '../lib/hook'
import {
  articleEsport,
  editionNamesList,
  leagueNames,
  playerNamesList,
  teamNamesList,
  union,
} from '../esport/competitions-sync'

const FR_TEXT_FIELDS = ['title', 'excerpt', 'hook', 'seoTitle', 'seoDescription'] as const

export const Articles: CollectionConfig = {
  slug: 'articles',
  access: {
    // Public can read published articles only; logged-in editors see everything.
    read: ({ req: { user } }) => {
      if (user) return true
      return { status: { equals: 'published' } }
    },
    // Roles: src/access/roles.ts. A writer edits only their own articles, and
    // only until they're published; the hook below stops them publishing.
    create: staff,
    update: ({ req: { user } }) => {
      if (isEditorUser(user)) return true
      if (editorRole(user) !== 'writer') return false
      const author = authorIdOf(user)
      if (author === null) return false
      const own: Where = {
        and: [{ author: { equals: author } }, { status: { not_equals: 'published' } }],
      }
      return own
    },
    delete: editors,
  },
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'category', 'status', 'publishedAt', 'author'],
  },
  // schedulePublish: "Schedule publish" next to the Publish button. The job
  // runs on the jobs queue (`jobs.autoRun` in payload.config.ts).
  versions: { drafts: { schedulePublish: true } },
  hooks: {
    // Stamp `publishedAt` automatically. It used to be a sidebar field editors
    // had to remember, and in practice nobody did — every early article shipped
    // with a null date, which cost the byline date, `datePublished` in the
    // JSON-LD (the field Google leans on hardest for news), the prev/next
    // navigation, and any meaningful `-publishedAt` ordering.
    beforeChange: [
      // Writers: always under their own byline, never published by them.
      ({ data, req }) => {
        if (editorRole(req.user) !== 'writer') return data
        const author = authorIdOf(req.user)
        if (author === null) {
          throw new APIError(
            'Your account has no author profile yet: ask an admin to set one.',
            403,
          )
        }
        if (data._status === 'published' || data.status === 'published') {
          throw new APIError('Writers save drafts; an editor publishes them.', 403)
        }
        data.author = author
        return data
      },
      // Publishing (the button, or a scheduled publish job) makes the article
      // public. The site filters on our own `status` field, not Payload's
      // `_status`, so without this a draft scheduled for the morning would go
      // "published" in Payload while `status` stayed "draft": invisible.
      // Never touches "archived". Runs first so the date stamp below sees it.
      ({ data }) => {
        if (data._status === 'published' && data.status === 'draft') data.status = 'published'
        return data
      },

      ({ data, originalDoc }) => {
        if (data.status !== 'published' || data.publishedAt) return data

        // Already published but undated = written before this hook existed.
        // Fall back to its creation time so re-saving an old piece doesn't
        // restamp it with today. A genuine draft→published transition is
        // happening now, so it gets now.
        const isBackfill = originalDoc?.status === 'published'
        data.publishedAt =
          isBackfill && originalDoc?.createdAt ? originalDoc.createdAt : new Date().toISOString()

        return data
      },

      // Remember the old slug when a *published* article is renamed, so links
      // already shared or indexed by Google keep working: the web app looks up
      // `previousSlugs` on a miss and 308-redirects to the current URL.
      // Drafts that were never public have no old URL worth keeping.
      ({ data, originalDoc }) => {
        const oldSlug: string | undefined = originalDoc?.slug
        const newSlug: string | undefined = data.slug
        if (!oldSlug || !newSlug || oldSlug === newSlug) return data
        if (originalDoc?.status !== 'published') return data

        // Partial API updates may omit the array — fall back to what's stored.
        const current: { slug?: string }[] = Array.isArray(data.previousSlugs)
          ? data.previousSlugs
          : (originalDoc?.previousSlugs ?? [])

        // Renaming back to an old slug: it's live again, so drop it from the list.
        const kept = current.filter((entry) => entry.slug && entry.slug !== newSlug)
        if (!kept.some((entry) => entry.slug === oldSlug)) kept.push({ slug: oldSlug })

        data.previousSlugs = kept
        return data
      },

      // French version (lib/translate.ts). Not for the translation job's own
      // save (`context.translating`), nor while the article is a live
      // showcase page (translated once, at the end: src/scout/live.ts).
      // - French fields changed by hand: "edited", kept until the English changes.
      // - A published article whose English differs from what the French was
      //   made from: "pending", and the afterChange below queues the job.
      //   Draft saves don't count (the public text hasn't changed yet).
      async ({ data, originalDoc, req }) => {
        if (req.context?.translating) return data
        const before = (originalDoc?.fr ?? {}) as Record<string, unknown>
        const merged = { ...originalDoc, ...data }
        const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null)
        if (data.fr && typeof data.fr === 'object') {
          const handEdit =
            FR_TEXT_FIELDS.some((k) => k in data.fr && text(data.fr[k]) !== text(before[k])) ||
            ('content' in data.fr &&
              stableJson(data.fr.content ?? null) !== stableJson(before.content ?? null))
          // The French now matches the English as it is: nothing to redo.
          if (handEdit && (data.fr.title ?? before.title)) {
            data.fr = { ...data.fr, status: 'edited', sourceHash: sourceHash(merged) }
          }
        }
        if (data._status === 'draft') return data
        if (merged.status !== 'published') return data
        const fr = { ...before, ...(data.fr ?? {}) } as Record<string, unknown>
        if (sourceHash(merged) !== fr.sourceHash && fr.status !== 'pending') {
          if (originalDoc?.id && (await isLiveArticle(req.payload, originalDoc.id, req)))
            return data
          data.fr = { ...fr, status: 'pending' }
          req.context.queueTranslation = true
        }
        return data
      },

      // The esport competitions, teams and players it names anywhere (title,
      // tags, excerpt, text): added to what it has when it's created, published
      // or its text changes (an editor's picks stay; a wrong one is unticked by
      // hand). Their pages list it, its text links them
      // (src/esport/competitions-sync.ts). POST /api/esport/retag redoes all.
      async ({ data, originalDoc, operation, req }) => {
        if (req.context?.esportLeaguesOnly) return data
        const merged = { ...originalDoc, ...data }
        if (merged.category !== 'esport') return data
        const changed = (k: string) =>
          k in data && JSON.stringify(data[k] ?? null) !== JSON.stringify(originalDoc?.[k] ?? null)
        const publishing = merged.status === 'published' && originalDoc?.status !== 'published'
        if (
          operation !== 'create' &&
          !publishing &&
          !['title', 'excerpt', 'content', 'tags', 'game'].some(changed)
        )
          return data
        try {
          const found = await articleEsport(
            req.payload,
            merged,
            {
              leagues: await leagueNames(req.payload, req),
              teams: await teamNamesList(req.payload, req),
              players: await playerNamesList(req.payload, req),
              editions: await editionNamesList(req.payload, req),
            },
            req,
          )
          const leagues = union(merged.esportLeagues, found.leagues)
          const teams = union(merged.esportTeams, found.teams)
          const players = union(merged.esportPlayers, found.players)
          const editions = union(merged.esportSeries, found.editions)
          if (editions) data.esportSeries = editions
          if (leagues) data.esportLeagues = leagues
          if (teams) data.esportTeams = teams
          if (players) data.esportPlayers = players
        } catch (err) {
          req.payload.logger.warn({
            msg: '[esport] competitions, teams and players of an article',
            error: String(err),
          })
        }
        return data
      },
    ],
    // Keep the Meilisearch index in sync. Best-effort: runs after the response,
    // failures are logged inside the sync helpers and never block editing.
    afterChange: [
      ({ doc, req }) => {
        void syncArticleToSearch(req.payload, doc.id)
        return doc
      },
      // Refresh the website's cache now rather than within 30 s (lib/revalidate-web.ts).
      revalidateAfterChange,
      // First publication: notify the readers who follow a team it names (an
      // esport article, lib/esport-follows.ts), then those who follow one of
      // its games (lib/game-notify.ts: not twice for the same reader).
      // Best-effort, never blocks.
      ({ doc, previousDoc, req }) => {
        if (doc._status === 'published' && previousDoc?._status !== 'published') {
          void (async () => {
            if (doc.category === 'esport') await notifyArticle(req.payload, doc)
            await notifyGameFollowers(req.payload, doc)
          })().catch((err) =>
            req.payload.logger.warn({
              msg: '[notify] article failed',
              id: doc.id,
              error: String(err),
            }),
          )
        }
        return doc
      },
      // Published without a hook (by hand, a live page, a recap, an old one
      // edited), or a French version without one: Haiku writes it
      // (lib/hook.ts). Never over an editor's, never on an esport result.
      async ({ doc, req }) => {
        const need = hookNeed(doc as never)
        if (
          doc._status === 'published' &&
          (need === 'both' || need === 'french') &&
          !req.context?.translating
        )
          await queueHook(req.payload, Number(doc.id), { req }).catch((err) =>
            req.payload.logger.warn({ msg: '[hook] not queued', id: doc.id, error: String(err) }),
          )
        return doc
      },
      // First publication: on the social networks 2 to 3 minutes later
      // (src/social/post.ts). Each network once, whatever happens next.
      async ({ doc, previousDoc, req }) => {
        if (doc._status === 'published' && previousDoc?._status !== 'published') {
          await queueSocialPost(req.payload, Number(doc.id), { req }).catch((err) =>
            req.payload.logger.warn({ msg: '[social] not queued', id: doc.id, error: String(err) }),
          )
        }
        return doc
      },
      // Queue the French translation marked "pending" above. A minute's wait,
      // so several saves in a row make one translation of the latest text.
      async ({ doc, req }) => {
        if (!req.context?.queueTranslation) return doc
        req.context.queueTranslation = false
        await req.payload.jobs.queue({
          task: 'translateArticle',
          input: { articleId: Number(doc.id) },
          queue: 'translate',
          waitUntil: new Date(Date.now() + 60_000),
          req,
        })
        return doc
      },
    ],
    // Readers' saved copies of it go first (the link can't point to nothing).
    beforeDelete: [
      async ({ id, req }) => {
        await req.payload.delete({
          collection: 'bookmarks',
          where: { article: { equals: id } },
          overrideAccess: true,
          req,
        })
        await purgeArticleComments(req.payload, id, req)
        // What was posted on the social networks stays there; only our record of it goes.
        await req.payload.delete({
          collection: 'social-posts' as never,
          where: { article: { equals: id } },
          overrideAccess: true,
          req,
        })
      },
    ],
    afterDelete: [
      ({ doc, req }) => {
        void removeArticleFromSearch(req.payload, doc.id)
        return doc
      },
      revalidateAfterDelete,
    ],
  },
  fields: [
    { name: 'title', type: 'text', required: true },
    slugField('title'),
    {
      name: 'excerpt',
      type: 'textarea',
      required: true,
      admin: {
        description:
          'Short summary (~160 chars): search engines, RSS, social posts, the article page. Cards show the hook below when there is one.',
      },
    },
    {
      name: 'hook',
      type: 'text',
      maxLength: HOOK_MAX,
      admin: {
        description:
          'Accroche des cartes, sous le titre (35 à 60 caractères, 2 lignes de carte ; 90 max) : donne envie d’ouvrir en disant ce qu’on trouve dedans, jamais de putaclic. Vide : écrite automatiquement à la publication (lib/hook.ts).',
      },
    },
    { name: 'content', type: 'richText', editor: lexicalEditor(), required: true },
    { name: 'coverImage', type: 'upload', relationTo: 'media' },
    {
      name: 'category',
      type: 'select',
      required: true,
      options: [
        { label: 'News', value: 'news' },
        { label: 'Leak', value: 'leak' },
        { label: 'Review', value: 'review' },
        { label: 'Preview', value: 'preview' },
        { label: 'Conference', value: 'conference' },
        { label: 'Esport', value: 'esport' },
      ],
      admin: { position: 'sidebar' },
    },
    {
      // Reviews only: the verdict out of 10 (halves allowed). Shown next to the
      // category and sent to search engines as a Review rating. Empty = no score.
      name: 'score',
      label: 'Score (/10)',
      type: 'number',
      min: 0,
      max: 10,
      admin: {
        position: 'sidebar',
        step: 0.5,
        condition: (data) => data?.category === 'review',
        description: 'Reviews only. Leave empty for a review without a score.',
      },
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'draft',
      // Own Postgres enum. Without it, `status` and Payload's `_status` (drafts)
      // both generate `enum_articles_status`, the first one (draft/published)
      // wins, and saving "Archived" fails. Fixed by migration editorial_status_enum.
      enumName: 'enum_articles_editorial_status',
      options: [
        { label: 'Draft', value: 'draft' },
        { label: 'Published', value: 'published' },
        { label: 'Archived', value: 'archived' },
      ],
      admin: { position: 'sidebar' },
    },
    {
      name: 'publishedAt',
      type: 'date',
      admin: {
        position: 'sidebar',
        date: { pickerAppearance: 'dayAndTime' },
        description:
          'Filled in automatically when the article is first published. Set it by hand only to override that date.',
      },
    },
    {
      // Anti-spoil (2026-11-25): readers who hide esport scores see this
      // article blurred in lists. Ticked by the scout on the morning recap and
      // on finals / results (the story's esport kind); editors can change it.
      name: 'spoiler',
      label: 'Gives a result away',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        position: 'sidebar',
        description:
          'Tick for an esport result, a final or a recap: readers who hide scores see it blurred in lists until they open it.',
      },
    },
    {
      // Homepage curation: the newest published article with this ticked is the
      // big lead story; without one, the lead is simply the newest article.
      name: 'featured',
      type: 'checkbox',
      defaultValue: false,
      index: true,
      admin: {
        position: 'sidebar',
        description:
          'Show as the big lead story on the homepage. If several are ticked, the most recent one wins. Untick it when the story is no longer the headline.',
      },
    },
    {
      name: 'author',
      type: 'relationship',
      relationTo: 'authors',
      required: true,
      admin: { position: 'sidebar' },
    },
    {
      // Set on the AI scout's drafts. The site then shows a one-line note under
      // the article (EU AI Act transparency, see /terms); untick it if you
      // rewrite the piece yourself.
      name: 'aiAssisted',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        position: 'sidebar',
        description: 'Drafted with the AI scout. Shows a short note under the article.',
      },
    },
    {
      // Close the comments of this article only (the site-wide switch is in
      // Community settings). Existing comments stay visible, nobody can add one.
      name: 'commentsClosed',
      label: 'Comments closed',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        position: 'sidebar',
        description: 'Readers can still read the comments, not add any.',
      },
    },
    { name: 'game', type: 'relationship', relationTo: 'games', admin: { position: 'sidebar' } },
    {
      // A conference recap or a round-up covers many games: `game` stays the
      // main one, these are the others. The article is listed on every one of
      // their game pages too.
      name: 'relatedGames',
      label: 'Also covers',
      type: 'relationship',
      relationTo: 'games',
      hasMany: true,
      admin: {
        position: 'sidebar',
        description: 'Other games this article covers. It also shows up on their game pages.',
      },
    },
    {
      // The esport competitions it's about: their pages list it. Ticked
      // automatically from the title, excerpt and tags (hook above).
      name: 'esportLeagues',
      label: 'Esport competitions',
      type: 'relationship',
      relationTo: 'esport-leagues',
      hasMany: true,
      admin: {
        position: 'sidebar',
        condition: (data) => data?.category === 'esport',
        description:
          'Ticked automatically from the title, excerpt and tags. Fix it if wrong: the article shows on these competitions’ pages.',
      },
    },
    {
      // The esport editions it names ("IEM Cologne 2026"): their pages list it, its text links them.
      name: 'esportSeries',
      label: 'Esport editions',
      type: 'relationship',
      relationTo: 'esport-series',
      hasMany: true,
      admin: {
        position: 'sidebar',
        condition: (data) => data?.category === 'esport',
        description:
          'Ticked automatically ("IEM Cologne 2026", "Singapore Major"). The article shows on these editions’ pages.',
      },
    },
    {
      // The esport players it's about: their pages list it, its text links them.
      name: 'esportPlayers',
      label: 'Esport players',
      type: 'relationship',
      relationTo: 'esport-players',
      hasMany: true,
      admin: {
        position: 'sidebar',
        condition: (data) => data?.category === 'esport',
        description:
          'Ticked automatically from the title, tags and excerpt. Fix it if wrong: the article shows on these players’ pages.',
      },
    },
    {
      // The esport teams it's about: their pages list it, its text links them.
      name: 'esportTeams',
      label: 'Esport teams',
      type: 'relationship',
      relationTo: 'esport-teams',
      hasMany: true,
      admin: {
        position: 'sidebar',
        condition: (data) => data?.category === 'esport',
        description:
          'Ticked automatically from the title and tags (else the excerpt). Fix it if wrong: the article shows on these teams’ pages.',
      },
    },
    {
      name: 'tags',
      type: 'relationship',
      relationTo: 'tags',
      hasMany: true,
      admin: { position: 'sidebar' },
    },
    {
      name: 'seo',
      type: 'group',
      fields: [
        { name: 'title', type: 'text' },
        { name: 'description', type: 'textarea' },
      ],
    },
    {
      // The French site's version (lib/translate.ts). Machine-translated with
      // Claude when the article is published or its English changes; editable.
      name: 'fr',
      type: 'group',
      label: 'Français',
      admin: {
        description:
          'Traduction automatique (Claude) à la publication et à chaque changement du texte anglais. Vous pouvez la corriger : elle reste telle quelle tant que l’anglais ne change pas.',
      },
      fields: [
        { name: 'title', type: 'text' },
        { name: 'excerpt', type: 'textarea' },
        { name: 'hook', type: 'text', label: 'Accroche', maxLength: HOOK_MAX },
        { name: 'content', type: 'richText', editor: lexicalEditor() },
        { name: 'seoTitle', type: 'text', label: 'SEO title' },
        { name: 'seoDescription', type: 'textarea', label: 'SEO description' },
        {
          name: 'status',
          type: 'select',
          options: [
            { label: 'En attente', value: 'pending' },
            { label: 'Traduction automatique', value: 'auto' },
            { label: 'Corrigée à la main', value: 'edited' },
            { label: 'Échec', value: 'failed' },
          ],
          admin: { readOnly: true },
        },
        { name: 'translatedAt', type: 'date', admin: { readOnly: true } },
        // The English text the French was made from (sha-256, truncated).
        { name: 'sourceHash', type: 'text', admin: { hidden: true } },
      ],
    },
    {
      // Filled by the beforeChange hook above. Editable so a stale redirect can
      // be removed by hand, but there's normally no reason to touch it.
      name: 'previousSlugs',
      type: 'array',
      admin: {
        initCollapsed: true,
        description:
          'Old URLs of this article. Visitors and search engines landing on them are permanently redirected here. Filled in automatically when you change the slug of a published article.',
      },
      fields: [{ name: 'slug', type: 'text', required: true, index: true }],
    },
  ],
}
