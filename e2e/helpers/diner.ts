import { expect, type Page } from '@playwright/test';
import { URLS } from './constants';

/** Opens the ordering website (there are no tables: everyone starts on Home) and waits for the shops. */
export async function openMenu(page: Page, path = '/') {
  await page.goto(`${URLS.customer}${path}`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Shops at the court' })).toBeVisible({ timeout: 30_000 });
}

/** Opens a shop's menu: from Home by tapping its card, or by its tab once already on a shop's page. */
export async function pickShop(page: Page, name: string) {
  const tab = page.getByRole('tab', { name });
  if (await tab.isVisible()) {
    await tab.click();
    return;
  }
  await page.locator('section[aria-labelledby="court-shops"]').getByRole('button', { name }).click();
  await expect(page.getByRole('tab', { name })).toBeVisible({ timeout: 30_000 });
}

/** A dish shows on more than one shelf ("Most ordered" and its own section); either card will do. */
export const dishCard = (page: Page, name: string) => page.locator(`li[aria-label^="${name}, "]`).first();

export async function addDish(page: Page, name: string) {
  await dishCard(page, name).getByRole('button', { name: `Add ${name}`, exact: true }).click();
}

export const cartButton = (page: Page) => page.getByRole('button', { name: /View cart/ });
