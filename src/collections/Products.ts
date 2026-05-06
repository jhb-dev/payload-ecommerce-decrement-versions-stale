import type { CollectionConfig } from 'payload'

/**
 * Minimal Products collection that mirrors the relevant aspects of the
 * ecommerce plugin's products collection for the purpose of this reproduction:
 *
 * - drafts enabled (matches a typical project that wants Save Draft / Publish)
 * - `inventory` numeric field (the field decremented by `confirmOrder`)
 *
 * The bug demonstrated by this reproduction is in the plugin's `confirmOrder`
 * endpoint, which calls `payload.db.updateOne` with a Mongo `$inc` operator
 * directly. That call only mutates the main collection, leaving the
 * `_versions` collection stale when drafts are enabled.
 */
export const Products: CollectionConfig = {
  slug: 'products',
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'inventory', '_status'],
  },
  versions: {
    drafts: true,
  },
  fields: [
    {
      name: 'title',
      type: 'text',
      required: true,
    },
    {
      name: 'inventory',
      type: 'number',
      defaultValue: 0,
      required: true,
    },
  ],
}
