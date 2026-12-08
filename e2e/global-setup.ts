import { URLS } from './helpers/constants';

/**
 * The seeded shops close at 21:00 and checkout refuses orders after that, so the suite would only pass in
 * the daytime. Keeps the emulator's shops open all day; it refuses to touch anything that is not local.
 */
export default async function globalSetup() {
  if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(URLS.firestore)) throw new Error('e2e only runs against the local emulator');
  const root = `${URLS.firestore}/v1`;
  const headers = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
  const res = await fetch(`${root}/projects/demo-foodcourt/databases/default/documents/vendors?pageSize=100`, { headers });
  if (!res.ok) throw new Error(`Could not list shops in the emulator (${res.status}). Is it running and seeded?`);
  const { documents = [] } = (await res.json()) as { documents?: Array<{ name: string }> };
  if (documents.length === 0) throw new Error('The emulator has no shops. Run `pnpm seed` against it first.');
  const hours = { mapValue: { fields: { open: { stringValue: '00:00' }, close: { stringValue: '23:59' } } } };
  for (const shop of documents) {
    const patched = await fetch(`${root}/${shop.name}?updateMask.fieldPaths=hours`, { method: 'PATCH', headers, body: JSON.stringify({ fields: { hours } }) });
    if (!patched.ok) throw new Error(`Could not open ${shop.name} all day (${patched.status})`);
  }
}
