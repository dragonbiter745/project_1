import { expect, type Page } from '@playwright/test';
import { URLS } from './constants';

/** Opens the ordering website (there are no tables: everyone starts on Home) and waits for the shops. */
export async function openMenu(page: Page, path = '/') {
  await page.goto(`${URLS.customer}${path}`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Shops at the court' })).toBeVisible({ timeout: 30_000 });
}

/** Opens a shop's menu: from Home (or the "Shops at the court" row on a shop's page) by tapping its card. */
export async function pickShop(page: Page, name: string) {
  const title = page.getByRole('heading', { name, level: 1 });
  if (await title.isVisible()) return;
  await page.locator('section[aria-labelledby="court-shops"]').getByRole('button', { name }).click();
  await expect(title).toBeVisible({ timeout: 30_000 });
}

/** A dish shows on more than one shelf ("Most ordered" and its own section); either card will do. */
export const dishCard = (page: Page, name: string) => page.locator('li').filter({ has: page.getByRole('button', { name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}, `) }) }).first();

export async function addDish(page: Page, name: string) {
  await dishCard(page, name).getByRole('button', { name: `Add ${name}`, exact: true }).click();
}

export const cartButton = (page: Page) => page.getByRole('button', { name: /View cart/ });
