import type { CollectionConfig } from 'payload'
import { revalidateAfterChange, revalidateAfterDelete } from '../lib/revalidate-web'
import { slugField } from '../fields/slug'
import { adminsField, editors } from '../access/roles'
import { cleanReleases, summarize } from '../lib/game-releases'
import { DATE_PRECISIONS } from '../lib/platforms'
import { notifyReleaseDate, releaseMoved } from '../lib/game-alerts'

export const Games: CollectionConfig = {
  slug: 'games',
  // The website shows these: refresh its cache on change (lib/revalidate-web.ts).
  hooks: {
    // The consoles and first date shown on the site come from the releases.
    beforeChange: [
      ({ data, originalDoc }) => {
        const rows = data.releases ?? originalDoc?.releases
        const releases = cleanReleases(rows)
        if (Array.isArray(data.releases)) {
          data.releases = data.releases.map((row: Record<string, unknown>, i: number) => ({
            ...row,
            precision: releases[i].precision,
            date: releases[i].date,
          }))
        }
        Object.assign(data, summarize(releases))
        return data
      },
    ],
    afterChange: [
      revalidateAfterChange,
      // A release date announced or moved: the readers waiting for it are told
      // (lib/game-alerts.ts). After the save, never holding it up.
      ({ doc, previousDoc, operation, req }) => {
        if (operation !== 'update' || !previousDoc) return
        if (!releaseMoved(previousDoc, doc, new Date())) return
        void notifyReleaseDate(req.payload, doc as never, previousDoc).catch((err) =>
          req.payload.logger.warn({ msg: '[games] release date alert failed', error: String(err) }),
        )
      },
    ],
    // Readers following it stop following it, and it leaves their lists and
    // histories (game lists): the links can't point to nothing.
    beforeDelete: [
      async ({ id, req }) => {
        for (const collection of ['game-follows', 'game-runs', 'game-entries', 'game-stats'])
          await req.payload.delete({
            collection: collection as never,
            where: { game: { equals: id } },
            overrideAccess: true,
            req,
          })
      },
    ],
    afterDelete: [revalidateAfterDelete],
  },
  access: { read: () => true, delete: editors },
  admin: { useAsTitle: 'name', defaultColumns: ['name', 'platforms', 'releaseDate', 'updatedAt'] },
  fields: [
    { name: 'name', type: 'text', required: true },
    slugField('name'),
    {
      // A reader added it from IGDB to their own games (game lists,
      // lib/game-create.ts): who, for the daily limit. Its page stays out of
      // search engines until it has a description. Admins only: the public
      // API never says which reader it was.
      name: 'addedBy',
      type: 'relationship',
      relationTo: 'readers',
      access: { read: adminsField, update: adminsField },
      admin: { readOnly: true, position: 'sidebar' },
    },
    {
      // A DLC or expansion (Phantom Liberty → Cyberpunk 2077), game lists V2
      // (2026-12-16): its own page, playthroughs and reviews, linked both ways
      // on the site, left out of the library's grid. Set when a reader adds
      // it from IGDB (lib/game-create.ts) or by hand.
      name: 'parentGame',
      label: 'DLC / expansion of',
      type: 'relationship',
      relationTo: 'games',
      index: true,
      filterOptions: ({ id }) => (id ? { id: { not_equals: id } } : true),
      admin: { position: 'sidebar' },
    },
    { name: 'cover', type: 'upload', relationTo: 'media' },
    {
      // More official visuals of the game (key art, trailer stills). The AI
      // scout rotates through cover + these so a game in the news every day
      // doesn't get the same picture on every article (scout/media.ts).
      name: 'gallery',
      label: 'Other images',
      type: 'upload',
      relationTo: 'media',
      hasMany: true,
      admin: {
        description:
          'Official visuals the AI scout can use as article covers, after the main cover. The scout adds the official images it finds online (IGDB, Steam) once a week while the game is in the news.',
      },
    },
    {
      // When the scout last looked for this game's official images online
      // (scout/game-images.ts), and the image URLs it already tried.
      name: 'imagesCheckedAt',
      type: 'date',
      label: 'Images looked for online',
      admin: { readOnly: true, position: 'sidebar' },
    },
    { name: 'imageSources', type: 'json', admin: { hidden: true } },
    {
      // One row per release: the consoles it came out on together, the date
      // and how precise it is. A port or a later console is its own row
      // (Cyberpunk 2077: PC/PS4/Xbox One 2020, PS5/Xbox Series 2022, Switch 2
      // 2025). The site's library filters on these (lib/game-releases.ts).
      name: 'releases',
      type: 'array',
      labels: { singular: 'Release', plural: 'Releases' },
      admin: {
        description:
          'Une ligne par sortie : les consoles sorties ensemble, la date et sa précision. Un portage ou une nouvelle console = une nouvelle ligne. Le scout met ces lignes à jour quand une news annonce une date, un report ou une console.',
      },
      fields: [
        {
          name: 'platforms',
          type: 'relationship',
          relationTo: 'platforms',
          hasMany: true,
          admin: {
            description:
              'Vide = consoles pas encore annoncées. Une console qui manque : « Create new » (ou Platforms).',
          },
        },
        {
          type: 'row',
          fields: [
            {
              name: 'precision',
              type: 'select',
              required: true,
              defaultValue: 'day',
              options: [
                { label: 'Day (19 Nov 2026)', value: 'day' },
                { label: 'Month (November 2026)', value: 'month' },
                { label: 'Quarter (Q4 2026)', value: 'quarter' },
                { label: 'Year (2026)', value: 'year' },
                { label: 'TBA', value: 'tba' },
              ],
            },
            {
              name: 'date',
              type: 'date',
              admin: {
                date: { pickerAppearance: 'dayOnly', displayFormat: 'd MMM yyyy' },
                description: 'Mois, trimestre ou année : n’importe quel jour dedans. Vide si TBA.',
                condition: (_, row) => row?.precision !== 'tba',
              },
            },
          ],
        },
      ],
    },
    {
      // Derived from the releases on save (read-only): every console and the
      // first known date. The site sorts and filters on these.
      name: 'platforms',
      type: 'relationship',
      relationTo: 'platforms',
      hasMany: true,
      admin: { readOnly: true, position: 'sidebar', description: 'Calculé depuis les sorties.' },
    },
    {
      name: 'releaseDate',
      type: 'date',
      admin: { readOnly: true, position: 'sidebar', description: 'Première sortie, calculée.' },
    },
    {
      name: 'releaseDatePrecision',
      type: 'select',
      options: [...DATE_PRECISIONS],
      admin: { readOnly: true, position: 'sidebar' },
    },
    { name: 'developers', type: 'relationship', relationTo: 'companies', hasMany: true },
    { name: 'publishers', type: 'relationship', relationTo: 'companies', hasMany: true },
    {
      name: 'genre',
      type: 'select',
      hasMany: true,
      options: [
        'FPS',
        'RPG',
        'Action',
        'Strategy',
        'Sports',
        'MOBA',
        'Battle Royale',
        'MMO',
        'Simulation',
        'Other',
      ],
    },
    // ─── Description, time to beat, achievements (lib/game-details.ts) ───
    {
      name: 'description',
      type: 'textarea',
      admin: {
        description:
          'Short description at the top of the game page, written from IGDB and Steam (lib/game-details.ts). Tick "locked" to keep your own text.',
      },
    },
    { name: 'descriptionFr', type: 'textarea', label: 'Description (FR)' },
    {
      name: 'descriptionLocked',
      type: 'checkbox',
      label: 'Description locked',
      admin: { description: 'Never rewritten automatically.' },
    },
    { name: 'descriptionKey', type: 'text', admin: { hidden: true } },
    {
      name: 'timeToBeat',
      type: 'group',
      label: 'Time to beat (IGDB, hours)',
      admin: {
        description: 'Players’ times on IGDB, refreshed on its own (shown from 3 players).',
      },
      fields: [
        { name: 'main', type: 'number', label: 'Main story' },
        { name: 'extras', type: 'number', label: 'Main + extras' },
        { name: 'complete', type: 'number', label: '100 %' },
        { name: 'count', type: 'number', label: 'Players' },
      ],
    },
    {
      name: 'igdbId',
      type: 'number',
      label: 'IGDB id',
      admin: {
        position: 'sidebar',
        description: 'Found by name; set it by hand when it picked the wrong game.',
      },
    },
    {
      name: 'steamAppId',
      type: 'number',
      label: 'Steam app id',
      admin: {
        position: 'sidebar',
        description: 'Found by name; set it by hand when it picked the wrong game.',
      },
    },
    {
      name: 'detailsCheckedAt',
      type: 'date',
      admin: { position: 'sidebar', readOnly: true, description: 'Last look at IGDB and Steam.' },
    },
  ],
}
