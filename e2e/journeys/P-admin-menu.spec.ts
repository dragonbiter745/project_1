import { test, expect, type Page } from '@playwright/test';
import { URLS } from '../helpers/constants';

// The shop admin's menu edits. Adding a dish, adding a section and reordering sections used to fail
// with "Expected string, received null" (an unset field was sent as null); this keeps them working.

async function openMenu(page: Page) {
  await page.goto(URLS.admin, { waitUntil: 'domcontentloaded' });
  await page.fill('input[type="email"]', 'finance-rm@foodcourt.local');
  await page.fill('input[type="password"]', 'password123');
  await page.click('button[type="submit"]');
  await page.locator('nav button:has-text("Menu")').first().click();
  await expect(page.getByRole('heading', { name: 'Menu', level: 1 })).toBeVisible();
}

test.describe('Journey P: shop admin menu', () => {
  test('Add a section and a dish, reorder sections, then remove them again', async ({ page }) => {
    test.setTimeout(120_000);
    const section = `QA Section ${Date.now() % 100000}`;
    const dish = `QA Dish ${Date.now() % 100000}`;
    await openMenu(page);

    // Add a section.
    await page.getByRole('button', { name: '+ Section', exact: true }).click();
    const sheet = page.getByRole('dialog').last();
    await sheet.getByLabel('Section name').fill(section);
    await sheet.getByRole('button', { name: 'Add section', exact: true }).click();
    await expect(page.getByRole('button', { name: new RegExp(`^${section}`) })).toBeVisible({ timeout: 15_000 });

    // Add a dish to it.
    await page.getByRole('button', { name: new RegExp(`^${section}`) }).click();
    await page.getByRole('button', { name: '+ Add dish', exact: true }).click();
    const dishSheet = page.getByRole('dialog').last();
    await dishSheet.getByLabel('Dish name').fill(dish);
    await dishSheet.getByLabel(/price/i).fill('55');
    await dishSheet.getByRole('button', { name: 'Add dish', exact: true }).click();
    await expect(page.getByText(dish)).toBeVisible({ timeout: 15_000 });

    // Reorder: the new section is last, move it up and see it above the old last one.
    await page.getByRole('button', { name: 'Order sections' }).click();
    const names = () => page.locator('ul > li span.block:first-child').allInnerTexts();
    const before = await names();
    expect(before.at(-1)).toBe(section);
    await page.getByRole('button', { name: `Move ${section} up` }).click();
    await expect.poll(async () => (await names()).at(-2), { timeout: 15_000 }).toBe(section);
    await page.getByRole('button', { name: 'Done ordering' }).click();

    // Remove the dish, then the now-empty section.
    await page.getByRole('button', { name: new RegExp(`^${section}`) }).click();
    await page.getByText(dish).click();
    await page.getByRole('dialog').last().getByRole('button', { name: 'Remove this dish' }).click();
    await page.getByRole('button', { name: 'Yes, remove' }).click();
    await expect(page.getByText(dish)).toHaveCount(0, { timeout: 15_000 });
    await page.getByRole('button', { name: `Edit section ${section}` }).click();
    await page.getByRole('dialog').last().getByRole('button', { name: 'Remove this section' }).click();
    await expect(page.getByRole('button', { name: new RegExp(`^${section}`) })).toHaveCount(0, { timeout: 15_000 });
  });

  test('Money opens on this month, switches period, and keeps the figures in rupees', async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto(URLS.admin, { waitUntil: 'domcontentloaded' });
    await page.fill('input[type="email"]', 'finance-rm@foodcourt.local');
    await page.fill('input[type="password"]', 'password123');
    await page.click('button[type="submit"]');
    await page.locator('nav button:has-text("Money")').first().click();
    await expect(page.getByRole('heading', { name: 'Money', level: 1 })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Totals' })).toContainText('Your earnings', { timeout: 30_000 });
    await expect(page.getByRole('region', { name: 'Totals' })).toContainText('₹');
    await page.getByRole('button', { name: 'Week', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Week', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Earlier' }).click();
    await expect(page.getByRole('region', { name: 'Totals' })).toContainText('Food sold', { timeout: 30_000 });
    await page.getByRole('switch', { name: /Compare/ }).click();
    await expect(page.getByText('Vs before')).toHaveCount(0);
  });
});
