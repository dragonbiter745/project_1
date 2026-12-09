/**
 * Sets Qrave's fee per dish (config/global.platformFeePaise). Dry run by default.
 *
 *   GCLOUD_PROJECT=reva-nest-foodcourt pnpm --filter scripts exec ts-node src/set-platform-fee.ts            # show it
 *   GCLOUD_PROJECT=reva-nest-foodcourt pnpm --filter scripts exec ts-node src/set-platform-fee.ts 100 --apply # ₹1 per dish
 *
 * Run it AFTER the new functions and sites are live: the old code charged this number once per order, the new code
 * charges it for every dish.
 */
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const PROJECT = process.env.GCLOUD_PROJECT;
if (!PROJECT) {
  console.error('Set GCLOUD_PROJECT (e.g. reva-nest-foodcourt, or demo-foodcourt with the emulator).');
  process.exit(1);
}
const APPLY = process.argv.includes('--apply');
const value = process.argv.slice(2).find((a) => /^\d+$/.test(a));
const db = getFirestore(initializeApp({ projectId: PROJECT }), process.env.FIRESTORE_DATABASE || 'default');
const where = process.env.FIRESTORE_EMULATOR_HOST ? `the emulator (${process.env.FIRESTORE_EMULATOR_HOST})` : `PRODUCTION project ${PROJECT}`;

(async () => {
  const ref = db.doc('config/global');
  const snap = await ref.get();
  const now = snap.data()?.platformFeePaise;
  console.log(`Target: ${where}\nplatformFeePaise now: ${now ?? '(not set)'} paise per dish`);
  if (value === undefined) return console.log('Give the new value in paise, e.g. 100 for ₹1 a dish. Nothing changed.');
  const next = Number(value);
  if (!Number.isInteger(next) || next < 0 || next > 1000) throw new Error('The fee must be a whole number of paise from 0 to 1000.');
  console.log(`Would set it to ${next} paise (${(next / 100).toFixed(2)} rupees) per dish.`);
  if (!APPLY) return console.log('Dry run: nothing written. Add --apply to do it.');
  await ref.set({ platformFeePaise: next }, { merge: true });
  console.log('Done. The catalogue and checkout use it right away.');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
