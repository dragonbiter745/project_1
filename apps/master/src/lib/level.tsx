import { createContext, useContext } from 'react';
import type { MasterLevel } from '@foodcourt/shared';

/** What the signed-in court login may do. The server and the rules check the same list; this only hides what would fail. */
export const LevelContext = createContext<MasterLevel>('viewer');
export const useLevel = () => useContext(LevelContext);
/** Runs shops, settings, customers, coupons and messages. */
export const runsCourt = (l: MasterLevel) => l === 'owner' || l === 'manager';
/** Records payouts, retries refunds, sets commission. */
export const handlesMoney = (l: MasterLevel) => l === 'owner' || l === 'finance';

/** Shops the court still has. A removed shop stays on file for its records but is on no list except Shop setup. */
export const isListed = (v: { status: string }) => v.status !== 'suspended';
