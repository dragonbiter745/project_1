import { expect, type Page } from '@playwright/test';
import { URLS } from './constants';

/** Opens the ordering website (there are no tables: everyone starts here) and waits for the shops. */
export async function openMenu(page: Page, path = '/') {
  await page.goto(`${URLS.customer}${path}`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('tab', { name: 'Roll Me' })).toBeVisible({ timeout: 30_000 });
}

export async function pickShop(page: Page, name: string) {
  await page.getByRole('tab', { name }).click();
}

/** A dish shows on more than one shelf ("Most ordered" and its own section); either card will do. */
export const dishCard = (page: Page, name: string) => page.locator(`li[aria-label^="${name}, "]`).first();

export async function addDish(page: Page, name: string) {
  await dishCard(page, name).getByRole('button', { name: `Add ${name}`, exact: true }).click();
}

export const cartButton = (page: Page) => page.getByRole('button', { name: /View order/ });
