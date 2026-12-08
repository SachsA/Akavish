import type { CollectionConfig } from 'payload'
import { editors } from '../../access/roles'

/**
 * One row per article and network (src/social/): what was posted where, or
 * why not. Written by the posting job only. Delete a failed row, then
 * POST /api/social/post { article } to try that network again.
 * TikTok: the row exists from the draft card on (status "offered") and keeps
 * the editor's choices (visibility, comments, disclosure, text).
 */
export const SocialPosts: CollectionConfig = {
  slug: 'social-posts',
  labels: { singular: 'Social post', plural: 'Social posts' },
  admin: {
    group: 'Social',
    defaultColumns: ['article', 'network', 'status', 'postedAt', 'error'],
    description: 'Every article posted on the social networks, or why it was not.',
  },
  access: { create: () => false, update: () => false, read: editors, delete: editors },
  indexes: [{ fields: ['article', 'network'], unique: true }],
  fields: [
    {
      name: 'article',
      type: 'relationship',
      relationTo: 'articles',
      required: true,
      index: true,
    },
    {
      name: 'network',
      type: 'select',
      required: true,
      enumName: 'enum_social_posts_network',
      options: [
        { label: 'Discord', value: 'discord' },
        { label: 'Facebook', value: 'facebook' },
        { label: 'Instagram', value: 'instagram' },
        { label: 'TikTok', value: 'tiktok' },
        { label: 'X', value: 'x' },
      ],
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      enumName: 'enum_social_posts_status',
      options: [
        { label: 'Offered (TikTok, not chosen yet)', value: 'offered' },
        { label: 'Queued', value: 'queued' },
        { label: 'Processing', value: 'processing' },
        { label: 'Posted', value: 'posted' },
        { label: 'Skipped', value: 'skipped' },
        { label: 'Failed', value: 'failed' },
      ],
    },
    { name: 'url', type: 'text' },
    { name: 'externalId', type: 'text' },
    { name: 'error', type: 'text' },
    { name: 'postedAt', type: 'date' },
    {
      name: 'options',
      type: 'json',
      admin: { description: 'TikTok: the editor’s choices on the Discord card.' },
    },
  ],
  timestamps: true,
}
