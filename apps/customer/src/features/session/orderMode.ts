/**
 * Qrave is website only (Dec 2026): there are no tables or table QR codes. Diners browse and order on the
 * website, as a guest or with an account, and collect at the shop counter. Old /t/{token} links open the
 * website. `OrderMode` stays so shared code keeps compiling; it is always 'web'.
 */
export type OrderMode = 'table' | 'web';

export const ORDER_MODE: OrderMode = 'web';

export const isWebMode = true;

/** The landing page with the 3D court; the website's Qrave logo links back to it. */
export const LANDING_URL = ((import.meta.env.VITE_LANDING_URL as string | undefined) ?? 'https://getqrave.in').replace(/\/$/, '');

const LAST_TABLE_KEY = 'fc_last_table';

/** Clears the table a phone remembered from the old QR flow, so a home-screen launch opens the website. */
export function forgetOldTable(): void {
  try {
    localStorage.removeItem(LAST_TABLE_KEY);
  } catch {
    // storage blocked: nothing remembered
  }
}
