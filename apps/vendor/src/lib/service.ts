import { getIstDateKey } from '@foodcourt/shared';

// "Service has started" survives a reload: a tablet that restarts mid-lunch goes straight back to the board
// instead of sitting behind the Start button with orders arriving unseen.
const KEY = 'fc_kitchen_service';

export function serviceStarted(vendorId: string): boolean {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { vendorId: string; day: string } | null;
    return v?.vendorId === vendorId && v.day === getIstDateKey();
  } catch {
    return false;
  }
}

export function rememberService(vendorId: string | null): void {
  try {
    if (vendorId) localStorage.setItem(KEY, JSON.stringify({ vendorId, day: getIstDateKey() }));
    else localStorage.removeItem(KEY);
  } catch {
    // storage blocked: Start service shows again after a reload
  }
}
