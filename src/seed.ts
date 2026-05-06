import type { Payload } from 'payload'

/**
 * Demonstrates the inventory-decrement-vs-_versions stale-data bug from the
 * ecommerce plugin's `confirmOrder` endpoint:
 *
 *   https://github.com/payloadcms/payload/blob/v3.84.1/packages/plugin-ecommerce/src/endpoints/confirmOrder.ts#L182-L210
 *
 * The plugin's stock decrement is a direct `payload.db.updateOne` with a Mongo
 * `$inc` on the `inventory` field. When the products collection has drafts
 * enabled, Payload stores data in two places:
 *
 *   - the main `products` collection (latest published doc)
 *   - the `_products_versions` collection (all snapshots, with `latest: true`
 *     marking the row that the admin list view reads through `queryDrafts`)
 *
 * `payload.db.updateOne` only writes to the main collection. The `_versions`
 * doc with `latest: true` keeps its pre-decrement inventory value, so the
 * admin list view continues showing stale stock after order confirmation.
 *
 * This seed creates a product, calls the *exact* `payload.db.updateOne` shape
 * the plugin uses, and then logs both the main-collection value and the
 * `latest: true` `_versions` value to make the divergence visible.
 */
export async function seed(payload: Payload) {
  const existing = await payload.find({
    collection: 'products' as never,
    limit: 1,
  })

  if (existing.totalDocs > 0) {
    return
  }

  payload.logger.info('--- Reproduction: stock $inc leaves _versions stale ---')

  const product = (await payload.create({
    collection: 'products' as never,
    data: {
      title: 'Test Product',
      inventory: 10,
      _status: 'published',
    } as never,
  })) as { id: string | number }

  payload.logger.info(`Created product ${product.id} with inventory=10 (published)`)

  // This is exactly the call shape used by the plugin's confirmOrder endpoint
  // (lines 182-210 of confirmOrder.ts). Decrement inventory by 1.
  await payload.db.updateOne({
    id: product.id,
    collection: 'products' as never,
    data: {
      inventory: {
        $inc: -1,
      },
    } as never,
  })

  payload.logger.info('Called payload.db.updateOne({ inventory: { $inc: -1 } })')

  // Read the main collection directly. Should be 9.
  const mainDoc = await payload.db.findOne({
    collection: 'products' as never,
    where: { id: { equals: product.id } },
  })

  // Read the latest _versions doc. This is what queryDrafts reads, and what
  // the admin list view shows. Should also be 9 — but it is still 10.
  const latestVersion = await payload.db.findVersions({
    collection: 'products' as never,
    where: {
      and: [
        { parent: { equals: product.id } },
        { latest: { equals: true } },
      ],
    },
    limit: 1,
  })

  const versionInventory = latestVersion.docs[0]?.version?.inventory

  const mainInventory = (mainDoc as any)?.inventory
  payload.logger.info(`Main collection inventory:    ${mainInventory}`)
  payload.logger.info(`_versions latest inventory:   ${versionInventory}`)

  // The admin list view uses queryDrafts internally; reproduce that read here.
  const findDraft = await payload.find({
    collection: 'products' as never,
    draft: true,
    where: { id: { equals: product.id } },
  })

  const findDraftInventory = (findDraft.docs[0] as any)?.inventory
  payload.logger.info(
    `find({ draft: true }) inventory: ${findDraftInventory} (this is what the admin list view shows)`,
  )

  if (mainInventory === 9 && versionInventory === 10) {
    payload.logger.error(
      'BUG REPRODUCED: main collection decremented to 9, but _versions still shows 10. The admin list view will show 10.',
    )
  } else {
    payload.logger.info(
      `Unexpected state — main=${mainInventory}, versions=${versionInventory}`,
    )
  }
}
