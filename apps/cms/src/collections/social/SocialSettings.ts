import type { GlobalConfig } from 'payload'
import { editors } from '../../access/roles'

const hidden = { read: () => false, update: () => false }

/**
 * Social networks (src/social/): which ones get the new articles, X's limits,
 * and the TikTok account the CMS is connected to. Tokens are never shown,
 * not even to admins; the posting code reads them with overrideAccess.
 */
export const SocialSettings: GlobalConfig = {
  slug: 'social-settings',
  label: 'Social settings',
  admin: { group: 'Social' },
  access: { read: editors, update: editors },
  fields: [
    {
      name: 'networks',
      type: 'group',
      admin: {
        description:
          'Every article is posted once, 2 to 3 minutes after its first publication (never the live updates nor the morning esport results). A network also needs its variables on Railway (DEPLOYMENT.md).',
      },
      fields: [
        { name: 'discord', type: 'checkbox', defaultValue: true },
        { name: 'facebook', type: 'checkbox', defaultValue: true },
        { name: 'instagram', type: 'checkbox', defaultValue: true },
        {
          name: 'tiktok',
          type: 'checkbox',
          defaultValue: true,
          admin: {
            description:
              'Only when you pick a visibility on the Discord card (empty = no TikTok). Connect the account first: /api/social/tiktok/connect.',
          },
        },
        {
          name: 'x',
          type: 'checkbox',
          defaultValue: false,
          admin: { description: 'Paid per post (about $0.20 with a link): big news only, below.' },
        },
      ],
    },
    {
      name: 'xMinScore',
      label: 'X: minimum score',
      type: 'number',
      defaultValue: 80,
      min: 0,
      max: 100,
      admin: { description: 'Only scout stories at or above this score go to X.' },
    },
    {
      name: 'xMonthlyCapUsd',
      label: 'X: monthly cap (USD)',
      type: 'number',
      defaultValue: 20,
      min: 0,
      admin: { description: 'No more X posts once this is spent in the month.' },
    },
    {
      name: 'tiktok',
      type: 'group',
      label: 'TikTok account',
      admin: {
        description:
          'Filled in by "Connect TikTok" (open /api/social/tiktok/connect while logged in here). Open it again to switch accounts or if the connection expires (about 6 months), and after changing the TikTok keys.',
      },
      fields: [
        { name: 'connectedAs', type: 'text', admin: { readOnly: true } },
        { name: 'connectedAt', type: 'date', admin: { readOnly: true } },
        { name: 'openId', type: 'text', access: hidden },
        { name: 'accessToken', type: 'text', access: hidden },
        { name: 'refreshToken', type: 'text', access: hidden },
        { name: 'expiresAt', type: 'date', access: hidden },
        { name: 'refreshExpiresAt', type: 'date', admin: { readOnly: true } },
      ],
    },
  ],
}
