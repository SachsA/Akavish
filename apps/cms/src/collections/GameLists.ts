import type { CollectionConfig } from 'payload'
import { admins } from '../access/roles'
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

export const GameRuns: CollectionConfig = {
  slug: 'game-runs',
  labels: { singular: 'Playthrough', plural: 'Playthroughs' },
  admin: {
    group: 'Readers',
    defaultColumns: ['reader', 'game', 'outcome', 'year', 'hours', 'rating'],
    description:
      'Readers’ finished and abandoned playthroughs (game list → History), with their hours, rating and review. Written by the site only.',
  },
  access: { create: () => false, read: admins, update: () => false, delete: admins },
  fields: [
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
  ],
}
