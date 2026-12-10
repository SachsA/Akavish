import type { CollectionConfig } from 'payload'
import { editors } from '../access/roles'

// A game's Steam achievements (lib/game-details.ts), one row per game, apart
// from Games so the library's lists don't carry them. Read by the site.
export const GameAchievements: CollectionConfig = {
  slug: 'game-achievements',
  access: { read: () => true, create: editors, update: editors, delete: editors },
  admin: {
    useAsTitle: 'id',
    defaultColumns: ['game', 'count', 'checkedAt'],
    description: 'Steam achievements of the games, refreshed on their own (lib/game-details.ts).',
  },
  fields: [
    {
      name: 'game',
      type: 'relationship',
      relationTo: 'games',
      unique: true,
      index: true,
    },
    { name: 'appId', type: 'number' },
    { name: 'count', type: 'number' },
    { name: 'items', type: 'json' },
    { name: 'checkedAt', type: 'date' },
  ],
}
