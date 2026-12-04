/**
 * One-off: make Taamara the only shop diners see, without deleting anything.
 *
 *   - Every other shop is switched to status 'suspended' (and stops taking orders). Its menu, stock,
 *     past orders, payouts and logins stay exactly as they are; the court manager still sees it and
 *     can switch it back on (or run this script with --restore).
 *   - Taamara is created (vendors/vendor-taamara) with its full menu, paused, so nothing can be
 *     ordered until someone is signed in at its kitchen screen and resumes orders.
 *
 * The diner catalogue only lists shops whose status is 'active', and the catalogue triggers rebuild
 * it on every vendors/menus write, so the site changes within a minute without a deploy.
 *
 * Dry run by default; nothing is written without --apply.
 *   GCLOUD_PROJECT=reva-nest-foodcourt pnpm --filter scripts exec ts-node src/launch-taamara.ts            # preview
 *   GCLOUD_PROJECT=reva-nest-foodcourt pnpm --filter scripts exec ts-node src/launch-taamara.ts --apply    # do it
 *   GCLOUD_PROJECT=reva-nest-foodcourt pnpm --filter scripts exec ts-node src/launch-taamara.ts --restore --apply
 *
 * Safe to run twice: shops already hidden are left alone, and Taamara's menu is only rewritten if it
 * differs from what is stored.
 */
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import type { MenuCategory, MenuItem, VendorMenu } from '@foodcourt/shared';

const PROJECT = process.env.GCLOUD_PROJECT;
if (!PROJECT) {
  console.error('Set GCLOUD_PROJECT (e.g. reva-nest-foodcourt, or demo-foodcourt with the emulator).');
  process.exit(1);
}
const APPLY = process.argv.includes('--apply');
const RESTORE = process.argv.includes('--restore');

const db = getFirestore(initializeApp({ projectId: PROJECT }), process.env.FIRESTORE_DATABASE || 'default');

const VENDOR_ID = 'vendor-taamara';
const MARK = 'launch-taamara'; // written on shops this script hid, so --restore brings back exactly those

// ─── Menu, from the two boards at the counter (photographed 2026-12-05). All pure veg. ─────────────

type Row = [name: string, rupees: number, desc?: string];

const SECTIONS: Array<[id: string, name: string, rows: Row[]]> = [
  ['breakfast', 'Breakfast Idly + Combo', [
    ['Idli (2)', 35],
    ['Idli (2) + Vada', 65],
    ['Tatte Idli (1)', 35],
    ['Ghee Pudi Idli (2)', 50],
    ['Ghee Pudi Tatte Idli (1)', 50],
    ['Ghee Button Idli', 60],
    ['Ghee Rava Idli', 40],
    ['Ghee Sambar Vada', 40],
    ['Vada (2)', 30],
    ['Breakfast Combo', 100, 'Idli (2), Vada (1), Masala Dosa (1), Upma / Pongal'],
  ]],
  ['pongal-paddu', 'Pongal & Paddu', [
    ['Ghee Pongal', 60],
    ['Ghee Paddu', 60],
    ['Ghee Upma / Karabath', 40],
    ['Poha', 40],
  ]],
  ['dosa', 'Dosa Items', [
    ['Wheat Dosa', 50],
    ['Ghee Plain Dosa', 50],
    ['Ghee Set Dosa', 60],
    ['Ragi Dosa', 60],
    ['Ghee Andhra Karam Dosa', 70],
    ['Masala Dosa', 70],
    ['Pesarattu / Green Moong Dosa', 70],
    ['Ghee Onion Dosa', 70],
    ['Onion Uttapam', 80],
    ['Masala Uttapam', 80],
    ['Cheese Uttapam', 90],
  ]],
  ['special-dosa', 'Special Dosa Items', [
    ['Ghee Andhra Karam Masala Dosa', 80],
    ['Butter / Benne Masala Dosa', 80],
    ['Open Butter Masala Dosa', 80],
    ['Ghee Pudi Masala Dosa', 80],
    ['Schezwan Masala Dosa', 80],
    ['Ragi Masala Dosa', 80],
    ['Beetroot Masala Dosa', 80],
    ['Paneer Masala Dosa', 90],
    ['Cheese Masala Dosa', 90],
    ['Paneer Cheese Masala Dosa', 100],
  ]],
  ['roti-poori', 'Roti & Poori', [
    ['Chapati Curry', 60],
    ['Parota Curry', 60],
    ['Poori', 60],
    ['Aloo Parota', 60],
    ['Channa Batora', 70],
    ['Chapati / Parota + Channa Curry', 80],
    ['Ragi Roti', 60],
    ['Coin Parota', 50],
  ]],
  ['rice-biryani', 'Rice & Biryani', [
    ['South Indian Meals', 80],
    ['Vegetable Hyderabadi Dum Biryani', 100],
    ['Vegetable Palav', 90],
    ['Pappu Annam with Avakaya & Ghee', 70],
    ['Tomato Rice', 70],
    ['Ghee Sambar Rice', 70],
    ['Mango Rice', 70],
    ['Lemon Rice / Chitranna', 70],
    ['Gongura Rice', 70],
    ['Puliogare', 70],
    ['Ghee Jira Rice', 70],
    ['Curd Rice', 60],
    ['Veg Fried Rice', 75],
    ['Schezwan Paneer Fried Rice', 80],
    ['Schezwan Mushroom Fried Rice', 80],
  ]],
  ['snacks', 'Snacks', [
    ['Samosa', 20],
    ['Masala Vada (2)', 30],
    ['Bonda (2)', 30],
    ['Mirchi Bajji', 30],
    ['Pakoda', 30],
    ['Veg Puff', 30],
    ['Paneer Puff', 40],
    ['Pani Puri', 40],
    ['Dahi Puri', 40],
    ['Maska Bun', 40],
    ['Gobi Manchurian', 80],
    ['Peanut Salad', 60],
  ]],
  ['boba', 'Bobas', [
    ['Cold Coffee Boba', 80],
    ['Chocolate Boba', 80],
    ['Strawberry Boba', 80],
    ['Mango Boba', 80],
    ['Vanilla Boba', 80],
    ['Oreo Boba', 80],
  ]],
  ['waffles', 'Waffles', [
    ['Choco Nutella Blast', 100],
    ['Oreo Choco Crunch', 100],
    ['Red Velvet Crunch Delight', 100],
    ['Brownie Choco Delight', 100],
    ['Classic Vanilla Dream', 100],
  ]],
  ['beverages', 'Beverages', [
    ['Tea', 15],
    ['Coffee', 15],
    ['Milk', 15],
    ['Black Coffee', 20],
    ['Boost', 20],
    ['Badam Milk', 20],
    ['Buttermilk', 20],
    ['Horlicks', 20],
    ['Cold Coffee', 70],
  ]],
];

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function buildCategories(): MenuCategory[] {
  const seen = new Set<string>();
  return SECTIONS.map(([id, name, rows], c) => ({
    id: `tm-${id}`,
    name,
    sort: c + 1,
    items: rows.map(([itemName, rupees, desc], i): MenuItem => {
      const itemId = `tm-${slug(itemName)}`;
      if (seen.has(itemId)) throw new Error(`Duplicate dish id ${itemId}`);
      if (!Number.isInteger(rupees) || rupees <= 0) throw new Error(`Bad price for ${itemName}`);
      seen.add(itemId);
      return { id: itemId, name: itemName, pricePaise: rupees * 100, veg: true, sort: i + 1, ...(desc ? { desc } : {}) };
    }),
  }));
}

const SHOP = {
  name: 'Taamara',
  code: 'TM',
  status: 'active' as const,
  acceptingOrders: false, // resumed from the kitchen screen once staff are signed in
  defaultPrepMin: 10,
  fulfilmentMode: 'pickup' as const,
  acceptSlaSec: 180,
  feePct: 3,
  perOrderFeePaise: 100,
  hours: { open: '07:00', close: '21:00' },
};

async function audit(action: string, extra: Record<string, unknown>) {
  if (APPLY) await db.collection('auditLogs').add({ at: Date.now(), by: `script:${MARK}`, area: 'vendors', action, ...extra });
}

async function hideOthers() {
  const snap = await db.collection('vendors').where('status', '==', 'active').get();
  const others = snap.docs.filter((d) => d.id !== VENDOR_ID);
  if (!others.length) console.log('• No other shops are visible. Nothing to hide.');
  for (const d of others) {
    console.log(`• Hide ${d.id} (${String(d.data().name)}): status active → suspended, orders off`);
    if (APPLY) await d.ref.update({ status: 'suspended', acceptingOrders: false, hiddenBy: MARK, updatedAt: Date.now() });
    await audit('ARCHIVE_SHOP', { vendorId: d.id, name: d.data().name, note: 'Hidden for the Taamara launch; data kept' });
  }
}

async function createTaamara() {
  const ref = db.doc(`vendors/${VENDOR_ID}`);
  const existing = await ref.get();
  const now = Date.now();
  if (existing.exists) {
    console.log(`• ${VENDOR_ID} already exists (status ${String(existing.data()?.status)}); shop settings left as they are`);
  } else {
    const clash = await db.collection('vendors').where('code', '==', SHOP.code).limit(1).get();
    if (!clash.empty) throw new Error(`Token code ${SHOP.code} is already used by ${clash.docs[0]!.id}. Change SHOP.code.`);
    console.log(`• Create ${VENDOR_ID}: Taamara, tokens TM-001…, paused, ${SHOP.hours.open}–${SHOP.hours.close}`);
    if (APPLY) {
      await ref.create({ ...SHOP, createdByKey: MARK, createdAt: now, updatedAt: now });
      await db.doc(`availability/${VENDOR_ID}`).set({ vendorId: VENDOR_ID, unavailable: {}, updatedAt: now });
    }
    await audit('CREATE_SHOP', { vendorId: VENDOR_ID, name: SHOP.name, code: SHOP.code });
  }

  const categories = buildCategories();
  const menuRef = db.doc(`menus/${VENDOR_ID}`);
  const current = (await menuRef.get()).data() as VendorMenu | undefined;
  const count = categories.reduce((n, c) => n + c.items.length, 0);
  if (current && JSON.stringify(current.categories) === JSON.stringify(categories)) {
    console.log(`• Menu already up to date (${count} dishes)`);
    return;
  }
  const version = (current?.version ?? 0) + 1;
  console.log(`• Write menu v${version}: ${categories.length} sections, ${count} dishes`);
  for (const c of categories) console.log(`    ${c.name}: ${c.items.map((i) => `${i.name} ₹${i.pricePaise / 100}`).join(', ')}`);
  if (APPLY) await menuRef.set({ vendorId: VENDOR_ID, version, categories, updatedAt: now });
  await audit('MENU_IMPORT', { vendorId: VENDOR_ID, dishes: count, version });
}

async function restore() {
  const snap = await db.collection('vendors').where('hiddenBy', '==', MARK).get();
  if (snap.empty) console.log('• No shops were hidden by this script.');
  for (const d of snap.docs) {
    console.log(`• Show ${d.id} (${String(d.data().name)}) again: status → active (orders stay off until the shop resumes)`);
    if (APPLY) await d.ref.update({ status: 'active', hiddenBy: null, updatedAt: Date.now() });
    await audit('RESTORE_SHOP', { vendorId: d.id, name: d.data().name });
  }
}

async function main() {
  console.log(`${APPLY ? 'APPLYING to' : 'DRY RUN on'} project ${PROJECT}${process.env.FIRESTORE_EMULATOR_HOST ? ` (emulator ${process.env.FIRESTORE_EMULATOR_HOST})` : ''}\n`);
  if (RESTORE) await restore();
  else {
    await createTaamara(); // first, so the site is never left with no shop at all
    await hideOthers();
  }
  console.log(APPLY ? '\nDone. The diner site updates within a minute.' : '\nNothing written. Add --apply to do it.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
