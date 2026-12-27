import { execFileSync } from 'child_process';
import * as path from 'path';
import { test, expect, type Page } from '@playwright/test';
import { URLS, SEED_DATA } from '../helpers/constants';
import { addDish, cartButton, openMenu, pickShop } from '../helpers/diner';

const COMING_SOON = ['Roll Me', 'Siddi Vinayaka Garden', 'Basil', 'Yash Fruit Juice & Icecream Corner', 'Sweet Cravings'];

async function signIn(page: Page, url: string, who: { email: string; password: string }) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.fill('input[type="email"]', who.email);
  await page.fill('input[type="password"]', who.password);
  await page.click('button[type="submit"]');
}

async function consolePage(page: Page, name: string) {
  await signIn(page, URLS.master, SEED_DATA.staff.master);
  await page.locator(`nav button:has-text("${name}")`).first().click();
}

test.describe('Journey O: website-only redesign', () => {
  test('Diner: no shop reads "coming soon" before the catalogue arrives', async ({ page }) => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/api/status', async (route) => {
      await held;
      await route.continue();
    });
    await page.goto(URLS.customer, { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('navigation', { name: 'Legal' })).toBeVisible();
    await expect(page.getByText('Coming soon')).toHaveCount(0);
    release();
    await expect(page.getByRole('heading', { name: 'Shops at the court' })).toBeVisible({ timeout: 20_000 });
  });

  test('Diner: a shop outside its hours never reads "Open now"', async ({ page }) => {
    // global-setup gives every shop 00:00-23:59, so the last minute of the day is the closed one.
    await page.clock.setFixedTime(new Date('2026-12-09T23:59:30+05:30'));
    await openMenu(page);
    const shops = page.getByRole('region', { name: 'Shops at the court' });
    await expect(shops.getByRole('button', { name: /Roll Me.*Opens tomorrow/ })).toBeVisible();
    await expect(shops.getByText('Open now')).toHaveCount(0);
    await expect(shops).toContainText('0 open');
  });

  test('Diner: the hidden order bar stays off screen while only the cart shows', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openMenu(page);
    await pickShop(page, 'Roll Me');
    await addDish(page, 'Chickpet Donne Biriyani');
    await expect(cartButton(page)).toBeVisible();
    await expect(page.getByRole('button', { name: /Track/, includeHidden: true })).not.toBeInViewport();
  });

  test('Kitchen: Today shows order counts and no money totals', async ({ page }) => {
    await signIn(page, URLS.vendor, SEED_DATA.staff.kitchenRollMe);
    await page.getByRole('button', { name: 'Start service' }).click();
    await page.getByRole('button', { name: 'Today', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Today' });
    await expect(sheet).toContainText('Orders collected');
    await expect(sheet).toContainText('App vs counter');
    // One order's refund amount may show; the day's takings may not.
    await expect(sheet).not.toContainText(/Money today|Cash in the drawer|Paid online/);
    await expect(sheet).not.toContainText(/sales/i);
  });

  test("Kitchen: the owner's login does see cash, UPI and online apart", async ({ page }) => {
    await signIn(page, URLS.vendor, SEED_DATA.staff.ownerRollMe);
    await page.getByRole('button', { name: 'Start service' }).click();
    await page.getByRole('button', { name: 'Today', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Today' });
    for (const label of ['Cash in the drawer', 'UPI at your counter', 'Paid online on Qrave']) await expect(sheet).toContainText(label);
  });

  test('Console: add a stock item, send one out, and the history records both', async ({ page }) => {
    const name = `Kitchen tablet ${Date.now()}`;
    await consolePage(page, 'Inventory');
    await page.getByRole('button', { name: 'Add an item' }).click();
    const add = page.getByRole('dialog', { name: 'Add an item' });
    await add.getByLabel('Name').fill(name);
    await add.getByLabel('Spare').fill('3');
    await add.getByLabel('Cost of one (₹)').fill('9500.50');
    await add.getByRole('button', { name: 'Save' }).click();

    const row = page.locator('tr', { hasText: name });
    await expect(row).toContainText('₹9,500.50');
    await expect(row.locator('td').nth(3)).toHaveText('3');

    await row.getByRole('button', { name: 'Send out' }).click();
    const send = page.getByRole('dialog', { name: `Send out ${name}` });
    // More than is on the shelf cannot be sent.
    await send.getByLabel('How many').fill('4');
    await expect(send.getByRole('button', { name: 'Save' })).toBeDisabled();
    await send.getByLabel('How many').fill('1');
    await send.getByRole('button', { name: 'Save' }).click();

    await expect(row.locator('td').nth(2)).toHaveText('1');
    await expect(row.locator('td').nth(3)).toHaveText('2');
    const history = page.locator('li', { hasText: name });
    await expect(history).toHaveCount(2);
    await expect(history.first()).toContainText('-1 spare, +1 in use');
    await expect(history.first()).toContainText(SEED_DATA.staff.master.email);

    // It survives a reload, so it was written and not only shown.
    await page.reload();
    await expect(page.locator('tr', { hasText: name }).locator('td').nth(2)).toHaveText('1');
  });

  test('Console: a new campus is a draft until every step is ticked, then launches', async ({ page }) => {
    const name = `Test Campus ${Date.now()}`;
    await consolePage(page, 'Locations');
    await page.getByRole('button', { name: 'Add a new location' }).click();
    const form = page.getByRole('dialog', { name: 'Add a new location' });
    await form.getByLabel('Campus name').fill(name);
    await form.getByRole('button', { name: 'Create draft' }).click();

    await expect(page.getByRole('heading', { name })).toBeVisible();
    const launch = page.getByRole('button', { name: 'Launch this location' });
    await expect(launch).toBeDisabled();
    for (const step of ['Agreement signed', 'Shops signed up', 'Tablets and printers sent', 'Website link shared', 'Test day']) {
      await expect(launch).toBeDisabled();
      const toggle = page.getByRole('button', { name: new RegExp(`^${step}`) });
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    }
    page.once('dialog', (dialog) => void dialog.accept());
    await launch.click();
    await expect(page.getByRole('button', { name: new RegExp(`${name}.*Live`) })).toBeVisible();
    await expect(launch).toHaveCount(0);
  });

  // Last on purpose: it switches the emulator to the launch-day line-up and puts it back afterwards.
  test.describe('with Taamara as the only live shop', () => {
    const firestore = new URL(URLS.firestore).host;
    const launchScript = (...args: string[]) =>
      execFileSync('pnpm', ['--filter', 'scripts', 'exec', 'ts-node', 'src/launch-taamara.ts', ...args], {
        cwd: path.resolve(__dirname, '../..'),
        env: { ...process.env, GCLOUD_PROJECT: 'demo-foodcourt', FIRESTORE_EMULATOR_HOST: firestore },
      });
    const patchTaamara = (field: string, value: object) =>
      fetch(`${URLS.firestore}/v1/projects/demo-foodcourt/databases/default/documents/vendors/vendor-taamara?updateMask.fieldPaths=${field}`, {
        method: 'PATCH',
        headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: { [field]: value } }),
      });
    // Status and catalogue are cached separately (10 s and 30 s), so wait for both to show the new line-up.
    const served = async () => {
      const [status, data] = await Promise.all(
        ['status', 'catalog'].map(async (path) => (await fetch(`${URLS.customer}/api/${path}`)).json())
      );
      const live = Object.entries(status.vendors as Record<string, { acceptingOrders: boolean }>).map(([id, v]) => `${id}:${v.acceptingOrders}`);
      return `${live.join(',')} | ${(data.vendors as { id: string; hours?: { open: string } }[]).map((v) => `${v.id}@${v.hours?.open}`).join(',')}`;
    };

    test.beforeAll(async () => {
      launchScript('--apply');
      // The script creates Taamara with its real hours, after global-setup ran: open it all day like the rest.
      await patchTaamara('hours', { mapValue: { fields: { open: { stringValue: '00:00' }, close: { stringValue: '23:59' } } } });
      await patchTaamara('acceptingOrders', { booleanValue: true });
    });
    test.afterAll(async () => {
      launchScript('--restore', '--apply');
      await patchTaamara('status', { stringValue: 'suspended' });
    });

    test('Diner: Shops at the court lists Taamara live and five shops coming soon', async ({ page }) => {
      test.setTimeout(120_000);
      await expect.poll(served, { timeout: 90_000 }).toBe('vendor-taamara:true | vendor-taamara@00:00');
      const shops = page.getByRole('region', { name: 'Shops at the court' });
      // Each server copy keeps the status for 10 s, so an early load can still show the old line-up.
      await expect(async () => {
        await page.goto(URLS.customer, { waitUntil: 'domcontentloaded' });
        await expect(shops).toContainText('1 open · 5 coming soon', { timeout: 5_000 });
      }).toPass({ timeout: 60_000 });
      await expect(shops.getByRole('button', { name: /Taamara.*Open till/ })).toBeVisible();
      for (const name of COMING_SOON) await expect(shops.getByRole('button', { name: new RegExp(`${name}.*Coming soon`) })).toBeVisible();

      await shops.getByRole('button', { name: /Basil.*Coming soon/ }).click();
      const sheet = page.getByRole('dialog', { name: 'Basil' });
      await expect(sheet).toContainText('This shop is joining Qrave');
      await expect(sheet.getByRole('button', { name: /^Add|Pay/ })).toHaveCount(0);
    });
  });
});
