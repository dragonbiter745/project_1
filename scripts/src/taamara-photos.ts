/**
 * One-off: put a photo on each Taamara dish, the same way Shop admin's "Dish photo" does it.
 *
 * Reads a folder prepared beforehand: <dish id>.jpg (longest side 1000px) and <dish id>-t.jpg (240px, what
 * menu lists load), plus manifest.json mapping dish id to its file. Uploads both to
 * menus/vendor-taamara/<dish id>.jpg in Storage (publicly readable, like every menu photo), points the
 * dish's imageUrl at it and bumps the menu version so the catalogue rebuilds. Dishes not in the manifest
 * keep whatever photo they have. The shop can replace any photo later from Shop admin.
 *
 * Photos come from Openverse and Wikimedia Commons, all under licences that allow commercial use and resizing; the site's
 * photo-credits page lists each one's author and licence.
 *
 *   GCLOUD_PROJECT=reva-nest-foodcourt npx ts-node src/taamara-photos.ts <folder>            # preview
 *   GCLOUD_PROJECT=reva-nest-foodcourt npx ts-node src/taamara-photos.ts <folder> --apply    # do it
 * Replacing photos already live: add --suffix=-v2 (then -v3...) so phones fetch the new files.
 * With the emulator: FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_STORAGE_EMULATOR_HOST=127.0.0.1:9199
 * GCLOUD_PROJECT=demo-foodcourt.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import type { VendorMenu } from '@foodcourt/shared';

const PROJECT = process.env.GCLOUD_PROJECT;
const DIR = process.argv[2];
if (!PROJECT || !DIR || DIR.startsWith('--')) {
  console.error('Usage: GCLOUD_PROJECT=<project> ts-node src/taamara-photos.ts <folder> [--apply]');
  process.exit(1);
}
const APPLY = process.argv.includes('--apply');
const VENDOR_ID = 'vendor-taamara';
const BUCKET = process.env.STORAGE_BUCKET || `${PROJECT}.firebasestorage.app`;
const EMU = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
/** New photos at an existing dish need a new name: menu photos are cached for a year under their URL. */
const SUFFIX = (process.argv.find((a) => a.startsWith('--suffix=')) ?? '').slice('--suffix='.length);
if (SUFFIX && !/^-[a-z0-9]+$/.test(SUFFIX)) {
  console.error('--suffix must look like -v2');
  process.exit(1);
}

const app = initializeApp({ projectId: PROJECT, storageBucket: BUCKET });
const db = getFirestore(app, process.env.FIRESTORE_DATABASE || 'default');
const bucket = getStorage(app).bucket();

/** The link shape Shop admin stores (no token: menu photos are public), so list thumbnails resolve too. */
const publicUrl = (path: string) =>
  `${EMU ? `http://${EMU}` : 'https://firebasestorage.googleapis.com'}/v0/b/${BUCKET}/o/${encodeURIComponent(path)}?alt=media`;

async function main() {
  const manifest = JSON.parse(readFileSync(join(DIR!, 'manifest.json'), 'utf8')) as Record<string, string>;
  const menuRef = db.doc(`menus/${VENDOR_ID}`);
  const menu = (await menuRef.get()).data() as VendorMenu | undefined;
  if (!menu) throw new Error(`menus/${VENDOR_ID} not found in ${PROJECT}`);

  const urls = new Map<string, string>();
  for (const [itemId, file] of Object.entries(manifest)) {
    const path = `menus/${VENDOR_ID}/${itemId}${SUFFIX}.jpg`;
    urls.set(itemId, publicUrl(path));
    console.log(`• ${itemId} ← ${file}`);
    if (!APPLY) continue;
    const meta = { contentType: 'image/jpeg', cacheControl: 'public,max-age=31536000,immutable' };
    await bucket.file(path).save(readFileSync(join(DIR!, file)), { metadata: meta, resumable: false });
    await bucket.file(path.replace(/\.jpg$/, '-t.jpg')).save(readFileSync(join(DIR!, file.replace(/\.jpg$/, '-t.jpg'))), { metadata: meta, resumable: false });
  }

  let changed = 0;
  const categories = menu.categories.map((cat) => ({
    ...cat,
    items: cat.items.map((item) => {
      const url = urls.get(item.id);
      if (!url || item.imageUrl === url) return item;
      changed++;
      return { ...item, imageUrl: url };
    }),
  }));
  const missing = [...urls.keys()].filter((id) => !menu.categories.some((c) => c.items.some((i) => i.id === id)));
  if (missing.length) console.log(`! Not on the menu, skipped: ${missing.join(', ')}`);
  console.log(`${changed} dishes get a new photo; menu v${menu.version} → v${menu.version + 1}`);
  if (!APPLY) return console.log('\nDry run. Add --apply to upload and save.');
  if (changed === 0) return;
  const now = Date.now();
  await menuRef.set({ ...menu, categories, version: menu.version + 1, updatedAt: now });
  await db.collection('auditLogs').add({ at: now, by: 'script:taamara-photos', area: 'menus', action: 'MENU_PHOTOS', vendorId: VENDOR_ID, dishes: changed });
  console.log('Done. The diner site shows them within a minute.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
