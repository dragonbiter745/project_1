import { setGlobalOptions } from 'firebase-functions/v2';
import { REGION } from './config';

setGlobalOptions({ region: REGION, maxInstances: 100 });

export { startSession } from './callable/startSession';
export { createCheckout } from './callable/createCheckout';
export { vendorAction } from './callable/vendorAction';
export { shopAdmin } from './callable/shopAdmin';
export { reportIssue } from './callable/reportIssue';
export { vendorAccess, inspectInvite, completeInvite } from './callable/vendorAccess';
export { accountAction } from './callable/account';
export { customerInsights } from './callable/customers';
export { couponAdmin, dinerCoupons } from './callable/coupons';
export { campaignAction, campaignSweeper, pushAction } from './callable/messages';
export { onTicketNotify } from './triggers/notify';
export { onPopularityChanged, onTicketCounted } from './triggers/popularity';
export { razorpayWebhook } from './webhook/razorpayWebhook';
export { verifyPayment } from './callable/verifyPayment';
export { nightlyClose, sweeper } from './scheduled/sweeper';
export { dailyReconcile, morningReconcile } from './scheduled/dailyReconcile';
export { settlementReconcile } from './scheduled/settlementReconcile';
export { renewSignupQuota } from './scheduled/signupQuota';
export { catalog, onFlagsChanged, onMenuChanged, onShopChanged, onStockChanged } from './catalog';
export { billingGuard } from './billing/killSwitch';
export { onTicketFailed } from './triggers/refunds';
export { financeReport, financeAction, founderReport, shopReport } from './callable/finance';
export { clientError } from './clientError';
export { moneyHealth } from './callable/moneyHealth';
