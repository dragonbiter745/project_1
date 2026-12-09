/**
 * One-off: remove the table QR codes from the database.
 *
 * Qrave is website only: there are no tables and no table QR codes. This deletes every document in the
 * `tables` collection (the table list and its secret QR tokens). Nothing else is touched: past orders,
 * tickets and sessions keep their `tableId` / `tableLabel` text, so receipts and history still read the same.
 *
 * Dry run by default; nothing is written without --apply. --apply first saves every table to a backup file
 * and stops if that file cannot be written.
 *
 *   GCLOUD_PROJECT=reva-nest-foodcourt pnpm --filter scripts exec ts-node src/retire-tables.ts                    # preview
 *   GCLOUD_PROJECT=reva-nest-foodcourt pnpm --filter scripts exec ts-node src/retire-tables.ts --apply            # back up, then delete
 *   GCLOUD_PROJECT=reva-nest-foodcourt pnpm --filter scripts exec ts-node src/retire-tables.ts --restore <backup.json> --apply
 *
 * Backups go to ~/Developer/qrave-backups/<date>-retire-tables/ (override with BACKUP_DIR).
 * Safe to run twice: with no tables left it says so and exits.
 */
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, type DocumentData } from 'firebase-admin/firestore';

const PROJECT = process.env.GCLOUD_PROJECT;
if (!PROJECT) {
  console.error('Set GCLOUD_PROJECT (e.g. reva-nest-foodcourt, or demo-foodcourt with the emulator).');
  process.exit(1);
}
const APPLY = process.argv.includes('--apply');
const restoreAt = process.argv.indexOf('--restore');
const RESTORE_FILE = restoreAt >= 0 ? process.argv[restoreAt + 1] : undefined;

const db = getFirestore(initializeApp({ projectId: PROJECT }), process.env.FIRESTORE_DATABASE || 'default');
const where = process.env.FIRESTORE_EMULATOR_HOST ? `the emulator (${process.env.FIRESTORE_EMULATOR_HOST})` : `PRODUCTION project ${PROJECT}`;

interface Saved {
  id: string;
  data: DocumentData;
}

async function restore(file: string) {
  const saved = JSON.parse(readFileSync(file, 'utf8')) as { tables: Saved[] };
  console.log(`Restore ${saved.tables.length} tables from ${file} into ${where}${APPLY ? '' : '  (dry run: add --apply)'}`);
  if (!APPLY) return;
  for (let i = 0; i < saved.tables.length; i += 400) {
    const batch = db.batch();
    for (const t of saved.tables.slice(i, i + 400)) batch.set(db.collection('tables').doc(t.id), t.data);
    await batch.commit();
  }
  console.log('Restored.');
}

async function retire() {
  const snap = await db.collection('tables').get();
  const withToken = snap.docs.filter((d) => d.data().qrToken).length;
  const active = snap.docs.filter((d) => d.data().active).length;
  console.log(`Target: ${where}`);
  console.log(`tables: ${snap.size} documents (${active} active, ${withToken} with a QR token)`);
  if (snap.empty) return console.log('Nothing to remove.');

  if (!APPLY) {
    console.log('Dry run: nothing written. Would save a backup, then delete all of them. Add --apply to do it.');
    return;
  }

  const dir = process.env.BACKUP_DIR || join(homedir(), 'Developer', 'qrave-backups', `${new Date().toISOString().slice(0, 10)}-retire-tables`);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  let file = join(dir, `tables-${Date.now()}.json`);
  if (existsSync(file)) file = file.replace('.json', '-2.json');
  writeFileSync(file, JSON.stringify({ project: PROJECT, savedAt: new Date().toISOString(), tables: snap.docs.map((d) => ({ id: d.id, data: d.data() })) }), { mode: 0o600 });
  chmodSync(file, 0o600);
  const check = JSON.parse(readFileSync(file, 'utf8')) as { tables: Saved[] };
  if (check.tables.length !== snap.size) throw new Error('Backup does not match what was read: nothing deleted.');
  console.log(`Backup saved: ${file} (${check.tables.length} tables)`);

  for (let i = 0; i < snap.docs.length; i += 400) {
    const batch = db.batch();
    for (const d of snap.docs.slice(i, i + 400)) batch.delete(d.ref);
    await batch.commit();
  }
  const left = (await db.collection('tables').get()).size;
  console.log(`Deleted ${snap.size} tables. Left in the collection: ${left}.`);
  console.log(`To undo: ... retire-tables.ts --restore ${file} --apply`);
}

(RESTORE_FILE ? restore(RESTORE_FILE) : retire()).catch((e) => {
  console.error(e);
  process.exit(1);
});
