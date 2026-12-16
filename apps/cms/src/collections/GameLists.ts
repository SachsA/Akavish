import type { CollectionConfig, Field } from 'payload'
import { admins, editors } from '../access/roles'
import { recomputeGameStats } from '../lib/game-reviews'
import { ENTRY_STATUSES, FORMATS, LIST_STATUSES, RUN_KINDS, RUN_OUTCOMES } from '../lib/game-list'

// ─── A reader's own games (2026-12-15, "Ma liste de jeux" V1, lib/game-list.ts) ─────
// One entry per reader and game, in one of their lists (En cours, Prochains,
// Backlog, Envies; finished and abandoned games sit in their history), and
// their playthroughs of it: one row per run, finished or abandoned, with its
// platform, year, hours, rating out of 10 and an optional review. Written by
// the site only, deleted with the reader's account (Readers beforeDelete).

export const GameEntries: CollectionConfig = {
  slug: 'game-entries',
  labels: { singular: 'Game in a reader list', plural: 'Games in reader lists' },
  admin: {
    group: 'Readers',
    defaultColumns: ['reader', 'game', 'status', 'platform', 'updatedAt'],
    description: 'Readers’ own game lists. Written by the site only.',
  },
  access: { create: () => false, read: admins, update: () => false, delete: admins },
  indexes: [{ fields: ['reader', 'game'], unique: true }],
  fields: [
    { name: 'reader', type: 'relationship', relationTo: 'readers', required: true, index: true },
    { name: 'game', type: 'relationship', relationTo: 'games', required: true, index: true },
    {
      name: 'status',
      type: 'select',
      required: true,
      enumName: 'enum_game_entries_status',
      options: ENTRY_STATUSES.map((s) => ({ label: s, value: s })),
    },
    { name: 'platform', type: 'relationship', relationTo: 'platforms' },
    {
      name: 'format',
      type: 'select',
      enumName: 'enum_game_entries_format',
      options: FORMATS.map((s) => ({ label: s, value: s })),
    },
    // Their order in Prochains (up next), lowest first.
    { name: 'position', type: 'number' },
    {
      // The list it was in when a playthrough moved it to the history: where
      // it goes back if that playthrough is deleted (2026-12-16, Alex: deleting
      // a run sent Cyberpunk to the backlog). Empty: it came with its run, and
      // deleting the last run takes it out.
      name: 'listBefore',
      type: 'select',
      enumName: 'enum_game_entries_list_before',
      options: LIST_STATUSES.map((s) => ({ label: s, value: s })),
      admin: { readOnly: true },
    },
  ],
}

/** Every field read-only in the admin but one (editors moderate, the reader writes the rest). */
const readOnlyBut = (name: string, fields: Field[]): Field[] =>
  fields.map((f) =>
    'name' in f && f.name === name
      ? f
      : ({ ...f, admin: { ...(f.admin ?? {}), readOnly: true } } as Field),
  )

export const GameRuns: CollectionConfig = {
  slug: 'game-runs',
  labels: { singular: 'Playthrough', plural: 'Playthroughs' },
  admin: {
    group: 'Readers',
    defaultColumns: ['reader', 'game', 'outcome', 'year', 'hours', 'rating'],
    description:
      'Readers’ finished and abandoned playthroughs (game list → History), with their hours, rating and review. Written by the site only.',
  },
  // Editors can hide or restore a review here (`hidden`); the rest is the reader's.
  access: { create: () => false, read: admins, update: editors, delete: admins },
  hooks: {
    // Its reports go with it; the game's ratings and times follow (lib/game-reviews.ts).
    beforeDelete: [
      async ({ id, req }) => {
        await req.payload.delete({
          collection: 'review-reports',
          where: { run: { equals: id } },
          overrideAccess: true,
          req,
        })
      },
    ],
    afterChange: [
      async ({ doc, previousDoc, req }) => {
        for (const g of new Set([idOfRef(doc.game), idOfRef(previousDoc?.game)]))
          if (g) await recomputeGameStats(req.payload, g, req)
      },
    ],
    afterDelete: [
      async ({ doc, req }) => {
        const g = idOfRef(doc.game)
        if (g) await recomputeGameStats(req.payload, g, req)
      },
    ],
  },
  fields: readOnlyBut('hidden', [
    { name: 'reader', type: 'relationship', relationTo: 'readers', required: true, index: true },
    { name: 'game', type: 'relationship', relationTo: 'games', required: true, index: true },
    {
      name: 'outcome',
      type: 'select',
      required: true,
      enumName: 'enum_game_runs_outcome',
      options: RUN_OUTCOMES.map((s) => ({ label: s, value: s })),
    },
    // Main story, + extras, 100 %: a finished run only (its hours count in the game's time to beat).
    {
      name: 'kind',
      type: 'select',
      enumName: 'enum_game_runs_kind',
      options: RUN_KINDS.map((s) => ({ label: s, value: s })),
    },
    { name: 'platform', type: 'relationship', relationTo: 'platforms', required: true },
    {
      name: 'format',
      type: 'select',
      required: true,
      enumName: 'enum_game_runs_format',
      options: FORMATS.map((s) => ({ label: s, value: s })),
    },
    { name: 'year', type: 'number', required: true, index: true },
    // The exact day, when they gave it (else the year alone).
    { name: 'date', type: 'date', admin: { date: { pickerAppearance: 'dayOnly' } } },
    { name: 'hours', type: 'number', required: true },
    { name: 'rating', type: 'number', required: true, min: 1, max: 10 },
    { name: 'review', type: 'textarea', maxLength: 5000 },
    { name: 'spoilers', type: 'checkbox', defaultValue: false },
    // Moderation of the review shown on the game page (V2, 2026-12-16): like
    // comments, hidden by a moderator or after enough reports.
    {
      name: 'hidden',
      type: 'checkbox',
      defaultValue: false,
      index: true,
      admin: {
        position: 'sidebar',
        description: 'Hides the review on the game page (the rating still counts).',
      },
    },
    {
      name: 'autoHidden',
      type: 'checkbox',
      defaultValue: false,
      admin: { position: 'sidebar', readOnly: true },
    },
    {
      name: 'reportCount',
      type: 'number',
      defaultValue: 0,
      admin: { position: 'sidebar', readOnly: true },
    },
  ]),
}

const idOfRef = (v: unknown): number | null => {
  const raw = v && typeof v === 'object' ? (v as { id?: unknown }).id : v
  const n = Number(raw)
  return Number.isFinite(n) && n > 0 ? n : null
}

/** Reports on readers' reviews (game pages), like comment reports. */
export const ReviewReports: CollectionConfig = {
  slug: 'review-reports',
  labels: { singular: 'Review report', plural: 'Review reports' },
  admin: {
    group: 'Community',
    defaultColumns: ['reason', 'run', 'status', 'createdAt'],
    description:
      'Reports on readers’ reviews of games. Open the playthrough to hide its review (Hidden), then mark the report Resolved.',
  },
  defaultSort: '-createdAt',
  access: { create: () => false, read: editors, update: editors, delete: editors },
  indexes: [{ fields: ['reader', 'run'], unique: true }],
  fields: [
    {
      name: 'run',
      label: 'Playthrough',
      type: 'relationship',
      relationTo: 'game-runs',
      required: true,
      index: true,
      admin: { readOnly: true },
    },
    {
      name: 'reader',
      label: 'Reported by',
      type: 'relationship',
      relationTo: 'readers',
      required: true,
      index: true,
      admin: { readOnly: true },
    },
    {
      name: 'reason',
      type: 'select',
      required: true,
      enumName: 'enum_review_reports_reason',
      options: [
        { label: 'Spam', value: 'spam' },
        { label: 'Harassment or hate', value: 'harassment' },
        { label: 'Illegal content', value: 'illegal' },
        { label: 'Other', value: 'other' },
      ],
      admin: { readOnly: true },
    },
    { name: 'note', type: 'textarea', maxLength: 500, admin: { readOnly: true } },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'open',
      enumName: 'enum_review_reports_status',
      options: [
        { label: 'Open', value: 'open' },
        { label: 'Resolved', value: 'resolved' },
      ],
      index: true,
      admin: { position: 'sidebar' },
    },
  ],
}

/**
 * What the players say about a game (V2, 2026-12-16), one row per game,
 * rewritten when a playthrough changes (lib/game-reviews.ts): the average
 * rating (each reader's latest, once) and the average hours of finished runs
 * by kind. Public: the game page blends the hours with IGDB's in its time to
 * beat. Kept apart from `games` so a playthrough never refreshes the site's
 * cache (the page picks it up on its hourly timer).
 */
export const GameStats: CollectionConfig = {
  slug: 'game-stats',
  labels: { singular: 'Game players stats', plural: 'Game players stats' },
  admin: {
    group: 'Readers',
    defaultColumns: ['game', 'ratingAvg', 'ratingCount', 'main', 'mainRuns', 'updatedAt'],
    description:
      'Readers’ ratings and hours per game, computed from their playthroughs. Written by the CMS only.',
  },
  access: { create: () => false, read: () => true, update: () => false, delete: admins },
  fields: [
    {
      name: 'game',
      type: 'relationship',
      relationTo: 'games',
      required: true,
      unique: true,
      index: true,
    },
    { name: 'ratingAvg', type: 'number' },
    { name: 'ratingCount', type: 'number', defaultValue: 0 },
    { name: 'main', type: 'number' },
    { name: 'mainRuns', type: 'number', defaultValue: 0 },
    { name: 'extras', type: 'number' },
    { name: 'extrasRuns', type: 'number', defaultValue: 0 },
    { name: 'complete', type: 'number' },
    { name: 'completeRuns', type: 'number', defaultValue: 0 },
  ],
}
