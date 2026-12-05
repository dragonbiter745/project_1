/**
 * One-off: the starting order of Taamara's "Most ordered" list, before real orders build up.
 *
 * Writes popularity/vendor-taamara.seed: points for the dishes university students usually order (masala
 * dosa, chai, cold coffee, idli vada, fried rice...), 20 for the top one down to 1. Real orders are counted
 * separately (functions/src/triggers/popularity.ts) and added on top, one point per portion, so after a
 * few weeks of orders the list follows what Taamara's diners actually buy. Order counts are never touched.
 *
 *   GCLOUD_PROJECT=reva-nest-foodcourt npx ts-node src/taamara-popular.ts            # preview
 *   GCLOUD_PROJECT=reva-nest-foodcourt npx ts-node src/taamara-popular.ts --apply    # do it
 */
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import type { VendorMenu } from '@foodcourt/shared';

const PROJECT = process.env.GCLOUD_PROJECT;
if (!PROJECT) {
  console.error('Usage: GCLOUD_PROJECT=<project> ts-node src/taamara-popular.ts [--apply]');
  process.exit(1);
}
const APPLY = process.argv.includes('--apply');
const VENDOR_ID = 'vendor-taamara';

/** Most ordered first. */
const FAVOURITES = [
  'tm-masala-dosa',
  'tm-tea',
  'tm-cold-coffee',
  'tm-idli-2-vada',
  'tm-veg-fried-rice',
  'tm-samosa',
  'tm-coffee',
  'tm-vegetable-hyderabadi-dum-biryani',
  'tm-choco-nutella-blast',
  'tm-cold-coffee-boba',
  'tm-gobi-manchurian',
  'tm-butter-benne-masala-dosa',
  'tm-channa-batora',
  'tm-schezwan-paneer-fried-rice',
  'tm-ghee-onion-dosa',
  'tm-poori',
  'tm-veg-puff',
  'tm-oreo-boba',
  'tm-maska-bun',
  'tm-curd-rice',
];

const db = getFirestore(initializeApp({ projectId: PROJECT }), process.env.FIRESTORE_DATABASE || 'default');

async function main() {
  const menu = (await db.doc(`menus/${VENDOR_ID}`).get()).data() as VendorMenu | undefined;
  if (!menu) throw new Error(`menus/${VENDOR_ID} not found in ${PROJECT}`);
  const names = new Map(menu.categories.flatMap((c) => c.items.map((i) => [i.id, i.name] as const)));
  const missing = FAVOURITES.filter((id) => !names.has(id));
  if (missing.length) throw new Error(`Not on the menu: ${missing.join(', ')}`);
  const seed = Object.fromEntries(FAVOURITES.map((id, i) => [id, FAVOURITES.length - i]));
  FAVOURITES.forEach((id, i) => console.log(`${String(i + 1).padStart(2)}. ${names.get(id)} (${seed[id]})`));
  if (!APPLY) return console.log('\nDry run. Add --apply to save.');
  // `seed` is replaced whole (merge would keep dishes dropped from the list); `counts` is left alone.
  await db.doc(`popularity/${VENDOR_ID}`).set({ seed, updatedAt: Date.now() }, { mergeFields: ['seed', 'updatedAt'] });
  await db.collection('auditLogs').add({ at: Date.now(), by: 'script:taamara-popular', area: 'menus', action: 'POPULAR_SEED', vendorId: VENDOR_ID, dishes: FAVOURITES.length });
  console.log('Done. The diner menu follows within a couple of minutes.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
