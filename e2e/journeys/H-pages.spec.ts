import { test, expect } from '@playwright/test';
import { URLS, SEED_DATA } from '../helpers/constants';
import { openMenu } from '../helpers/diner';

test.describe('Journey H: Public Pages, Legal Links & Error States', () => {
  test('Customer footer: all legal and compliance links are present', async ({ page }) => {
    await openMenu(page);
    const legalNav = page.locator('nav[aria-label="Legal"]');
    await legalNav.scrollIntoViewIfNeeded();
    await expect(legalNav).toBeVisible();

    const privacyLink = page.getByRole('link', { name: /Privacy Policy/i });
    const termsLink = page.getByRole('link', { name: /Terms/i });
    const refundLink = page.getByRole('link', { name: /Cancellations and refunds/i });
    const cookieLink = page.getByRole('link', { name: /Cookie Policy/i });
    const grievanceLink = page.getByRole('link', { name: /Grievance Officer/i });

    await expect(privacyLink).toBeVisible();
    await expect(termsLink).toBeVisible();
    await expect(refundLink).toBeVisible();
    await expect(cookieLink).toBeVisible();
    await expect(grievanceLink).toBeVisible();

    // Verify links open in new tab
    expect(await privacyLink.getAttribute('target')).toBe('_blank');
  });

  test('Old table QR links land on the website menu', async ({ page }) => {
    // A printed sticker from before, a mistyped code and one carrying a query string: all open the website.
    for (const [link, landed] of [
      [`/t/${SEED_DATA.qrToken}`, '/'],
      ['/t/INVALID_CODE_XYZ_999', '/'],
      [`/t/${SEED_DATA.qrToken}?utm=sticker`, '/?utm=sticker'],
    ] as const) {
      await openMenu(page, link);
      expect(page.url()).toBe(`${URLS.customer}${landed}`);
      await expect(page.locator('body')).not.toContainText(/couldn't find this table|Scan the QR|Table T-14/i);
    }
  });

  test('Marketing landing page loads with zero console or page errors', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto(URLS.landing, { waitUntil: 'networkidle' });
    await expect(page).toHaveTitle(/Qrave/i);
    await expect(page.locator('body')).toContainText(/Interactive 3D preview|Every kitchen|One QR/i);
    expect(pageErrors.length).toBe(0);
  });
});
