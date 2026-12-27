/** The landing page with the 3D court; the website's Qrave logo links back to it. */
export const LANDING_URL = ((import.meta.env.VITE_LANDING_URL as string | undefined) ?? 'https://getqrave.in').replace(/\/$/, '');

/** Clears the table a phone remembered from the old QR flow (dropped in Dec 2026). */
export function forgetOldTable(): void {
  try {
    localStorage.removeItem('fc_last_table');
  } catch {
    // storage blocked: nothing remembered
  }
}
