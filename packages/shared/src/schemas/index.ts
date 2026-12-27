import { z } from 'zod';
import { COUPON_CODE, normaliseCode } from '../coupons';
import { MEAL_KEYS } from '../meals';
import { ALLERGENS, MASTER_LEVELS, type AllergenKey, type MasterLevel } from '../types';


/** Every session is a pickup session: ordered on the website, collected at the counter. */
export const StartPickupSessionSchema = z.object({ mode: z.literal('pickup') });

export type StartPickupSessionInput = z.infer<typeof StartPickupSessionSchema>;

export const CartItemSchema = z.object({
  itemId: z.string().min(1),
  vendorId: z.string().min(1),
  name: z.string().min(1),
  pricePaise: z.number().int().nonnegative(),
  veg: z.boolean(),
  qty: z.number().int().positive().max(50),
  note: z.string().max(120).nullish(),
});

export const CreateCheckoutSchema = z.object({
  sessionId: z.string().min(1).max(200).optional(),
  checkoutKey: z.string().min(8).max(80),
  items: z.array(CartItemSchema).min(1, 'Cart cannot be empty').max(40, 'That is too many dishes for one order'),
  // Required by the payment gateway for online payments; the server enforces it when payments are on.
  customerPhone: z.string().regex(/^[6-9]\d{9}$/, 'Invalid Indian mobile number').nullish(),
  // Re-checked from scratch on the server; the phone only says which code the diner entered.
  couponCode: z.string().trim().max(24).nullish(),
  // The diner confirmed they want the same cart again minutes after paying for it (see createCheckout).
  allowRepeat: z.boolean().optional(),
  source: z.enum(['app', 'counter']).nullish(),
  paymentMethod: z.enum(['cash', 'upi_direct']).nullish(),
  customerName: z.string().trim().max(100).nullish(),
});

export type CreateCheckoutInput = z.infer<typeof CreateCheckoutSchema>;

export const VENDOR_ACTIONS = ['ACCEPT', 'UNDO_ACCEPT', 'READY', 'UNDO_READY', 'COLLECTED', 'NOT_COLLECTED', 'ADD_TIME', 'REJECT', 'CANCEL'] as const;
export type VendorActionName = (typeof VENDOR_ACTIONS)[number];

export const VendorActionSchema = z.object({
  subOrderId: z.string().min(1).max(200),
  action: z.enum(VENDOR_ACTIONS),
  prepTimeOverrideMin: z.number().int().min(1).max(120).optional(),
  // Required for REJECT and CANCEL; shown to the diner.
  reason: z.string().trim().min(2).max(200).optional(),
  /** The staff member's PIN, when the shop uses them (REJECT and CANCEL). */
  pin: z.string().regex(/^\d{4,6}$/, 'Enter your PIN').optional(),
  /** ADD_TIME: how many more minutes the kitchen needs. */
  minutes: z.number().int().min(1).max(30).optional(),
});

export type VendorActionInput = z.infer<typeof VendorActionSchema>;

export const ToggleAvailabilitySchema = z.object({
  vendorId: z.string().min(1),
  itemId: z.string().min(1),
  unavailable: z.boolean(),
});

export type ToggleAvailabilityInput = z.infer<typeof ToggleAvailabilitySchema>;

export const PauseVendorOrdersSchema = z.object({
  vendorId: z.string().min(1),
  pauseDurationMin: z.number().int().min(0).max(1440), // 0 means unpause
});

export type PauseVendorOrdersInput = z.infer<typeof PauseVendorOrdersSchema>;

export const ISSUE_REASONS = ['missing_item', 'wrong_item', 'quality', 'wait', 'payment', 'allergy', 'access', 'other'] as const;

export const ReportIssueSchema = z.object({
  orderId: z.string().min(1).max(200),
  subOrderId: z.string().max(200).optional(),
  reason: z.enum(ISSUE_REASONS),
  text: z.string().trim().max(600).optional(),
});

export type IssueReason = (typeof ISSUE_REASONS)[number];
/** What each reason is called on staff screens. */
export const ISSUE_REASON_LABELS: Record<IssueReason, string> = {
  missing_item: 'Something is missing',
  wrong_item: 'Wrong item',
  quality: 'Food quality',
  wait: 'Taking too long',
  payment: 'Payment problem',
  allergy: 'Allergy or food safety',
  access: 'Needs help to collect or use Qrave',
  other: 'Something else',
};

export type ReportIssueInput = z.infer<typeof ReportIssueSchema>;

/** A shop can refund its own collected orders this long; after that only the court manager can. */
export const SHOP_REFUND_WINDOW_DAYS = 7;
/** 4 to 6 digits. */
export const PinSchema = z.string().regex(/^\d{4,6}$/, 'A PIN is 4 to 6 digits');
const ReplySchema = z.string().trim().min(3, 'Write a message for the customer').max(300);
export const ComplaintActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('REPLY'), issueId: z.string().min(1).max(200), reply: ReplySchema }),
  z.object({ action: z.literal('REFUND'), subOrderId: z.string().min(1).max(200), reply: ReplySchema, pin: PinSchema.optional() }),
]);
export type ComplaintActionInput = z.infer<typeof ComplaintActionSchema>;

const ID = z.string().min(1).max(200);

export const AccountActionSchema = z.discriminatedUnion('action', [
  // After Google sign-in. guestToken proves the anonymous uid whose orders should move into this account.
  // accept: the diner ticked "I agree to the Terms and Privacy Policy" for this policy version. Older app
  // builds also send `adult: true`; unknown keys are stripped, so they keep working.
  z.object({
    action: z.literal('SYNC'),
    sessionId: ID.optional(),
    guestToken: z.string().min(20).max(4096).optional(),
    accept: z.object({ version: z.string().min(1).max(20) }).optional(),
  }),
  z.object({
    action: z.literal('UPDATE_PROFILE'),
    sessionId: ID.optional(),
    name: z.string().trim().min(2, 'Enter at least 2 letters').max(40, 'Keep it under 40 letters').optional(),
    phone: z.union([z.literal(''), z.string().regex(/^[6-9]\d{9}$/, 'Enter a 10-digit Indian mobile number')]).optional(),
    studentId: z.string().trim().max(20).optional(),
  }),
  z.object({
    action: z.literal('SET_PREFS'),
    vegOnly: z.boolean().optional(),
    offers: z.boolean().optional(),
    orderUpdates: z.boolean().optional(),
  }),
  z.object({ action: z.literal('FAVOURITE'), vendorId: ID, itemId: ID, on: z.boolean() }),
  z.object({ action: z.literal('DELETE_ACCOUNT'), confirm: z.literal('DELETE') }),
  // Everything Qrave holds about this account, for the diner to keep (DPDP s.11).
  z.object({ action: z.literal('MY_DATA') }),
]);

export type AccountActionInput = z.infer<typeof AccountActionSchema>;

const DATE_KEY = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a YYYY-MM-DD date');

export const FinanceReportSchema = z
  .object({ from: DATE_KEY, to: DATE_KEY })
  .refine((r) => r.from <= r.to, 'The start date must be before the end date')
  .refine((r) => Date.parse(r.to) - Date.parse(r.from) <= 400 * 86_400_000, 'Pick a range of about a year or less');

const ENTRY_FIELDS = {
  kind: z.enum(['CAPITAL', 'DRAWING', 'EXPENSE']),
  amountPaise: z.number().int().min(100, 'Enter at least ₹1').max(1_000_000_000, 'That amount is too large'),
  date: DATE_KEY,
  partnerId: z.string().max(30).optional(),
  category: z.enum(['hardware', 'software', 'printing', 'marketing', 'staff', 'rent', 'fees', 'legal', 'travel', 'other']).optional(),
  paidBy: z.string().max(30).optional(),
  note: z.string().trim().max(200).optional(),
  reference: z.string().trim().max(60).optional(),
};

export const FinanceActionSchema = z.discriminatedUnion('action', [
  // Records money sent to a shop; requestKey makes a double submit land once.
  z.object({
    action: z.literal('RECORD_PAYOUT'),
    requestKey: z.string().min(8).max(80),
    vendorId: z.string().min(1).max(100),
    amountPaise: z.number().int().min(100, 'Enter at least ₹1').max(1_000_000_000, 'That amount is too large'),
    paidOn: DATE_KEY,
    reference: z.string().trim().min(3, 'Enter the UTR or UPI reference').max(60),
    note: z.string().trim().max(200).optional(),
    // Required only when the amount is more than the court owes the shop (an advance or a correction).
    overBalanceReason: z.string().trim().min(3, 'Say why').max(200).optional(),
  }),
  // Payouts are never deleted: a mistaken one is voided with a reason and stays in the history.
  z.object({ action: z.literal('VOID_PAYOUT'), payoutId: z.string().min(1).max(100), reason: z.string().trim().min(3, 'Say why').max(200) }),
  // Founder books (master console → Finance → Founders).
  z.object({
    action: z.literal('SET_PARTNERS'),
    partners: z
      .array(z.object({ id: z.string().regex(/^[a-z0-9-]{2,30}$/), name: z.string().trim().min(2, 'Enter each name').max(60), shareBps: z.number().int().min(0).max(10_000) }))
      .min(1)
      .max(10)
      .refine((ps) => ps.reduce((n, p) => n + p.shareBps, 0) === 10_000, 'Shares must add up to 100%')
      .refine((ps) => new Set(ps.map((p) => p.id)).size === ps.length, 'Each partner needs a different id'),
  }),
  z.object({ action: z.literal('RECORD_ENTRY'), requestKey: z.string().min(8).max(80), ...ENTRY_FIELDS }),
  z.object({ action: z.literal('VOID_ENTRY'), entryId: z.string().min(1).max(100), reason: z.string().trim().min(3, 'Say why').max(200) }),
  // Sends a refund Razorpay marked failed again (a new attempt with a new refund id); audited.
  z.object({ action: z.literal('RETRY_REFUND'), subOrderId: z.string().min(1).max(200) }),
  // Asks Razorpay about one unpaid order now (settles it if paid, refunds it if it arrived too late).
  z.object({ action: z.literal('CHECK_PAYMENT'), orderId: z.string().min(1).max(200) }),
  // Runs the money check for one IST day now instead of waiting for the night.
  z.object({ action: z.literal('RUN_RECONCILE'), dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
  // Marks a money issue handled, with what was done.
  z.object({ action: z.literal('RESOLVE_ISSUE'), issueId: z.string().min(1).max(200), note: z.string().trim().min(3, 'Say what was done').max(300) }),
  // Answers a diner's complaint: the reply shows on their order, and the complaint is closed.
  // Applies to tickets created from now on.
  z.object({
    action: z.literal('SET_COMMISSION'),
    vendorId: z.string().min(1).max(100),
    feePct: z.number().min(0).max(50).multipleOf(0.01),
    perOrderFeePaise: z.number().int().min(0).max(10_000),
  }),
]);

export type FinanceReportInput = z.infer<typeof FinanceReportSchema>;
export type FinanceActionInput = z.infer<typeof FinanceActionSchema>;

// ─── Coupons (master edits; diners preview) ─────────────────────────────────

const COUPON_ID = z.string().min(1).max(100);
const CODE = z
  .string()
  .transform(normaliseCode)
  .pipe(z.string().regex(COUPON_CODE, 'Use 3 to 20 letters, numbers or dashes'));

export const CouponInputSchema = z
  .object({
    code: CODE,
    title: z.string().trim().min(3, 'Give it a short title').max(60),
    description: z.string().trim().max(200).optional(),
    kind: z.enum(['PERCENT', 'FLAT']),
    percentBps: z.number().int().min(100, 'At least 1%').max(10_000).optional(),
    flatPaise: z.number().int().min(100, 'At least ₹1').max(1_000_000).optional(),
    maxDiscountPaise: z.number().int().min(100).max(1_000_000).nullable().optional(),
    minOrderPaise: z.number().int().min(0).max(10_000_000),
    scope: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('ALL') }),
      z.object({ kind: z.literal('VENDORS'), vendorIds: z.array(COUPON_ID).min(1, 'Pick at least one shop').max(30) }),
      z.object({ kind: z.literal('CATEGORIES'), categories: z.array(z.object({ vendorId: COUPON_ID, categoryId: COUPON_ID })).min(1, 'Pick at least one category').max(100) }),
    ]),
    audience: z.enum(['EVERYONE', 'MEMBERS']),
    firstOrderOnly: z.boolean(),
    showInWallet: z.boolean(),
    startsAt: z.number().int().min(0),
    endsAt: z.number().int().nullable(),
    // The court pays every discount, so a coupon always has a number of uses: with the cap, that is its budget.
    totalLimit: z.number({ invalid_type_error: 'Enter how many times it can be used in total', required_error: 'Enter how many times it can be used in total' }).int().min(1, 'Enter how many times it can be used in total').max(100_000),
    perCustomerLimit: z.number().int().min(1).max(100),
  })
  .refine((c) => (c.kind === 'PERCENT' ? c.percentBps !== undefined : c.flatPaise !== undefined), 'Enter how much the coupon takes off')
  .refine((c) => c.kind !== 'PERCENT' || Boolean(c.maxDiscountPaise), 'Enter the most it can take off one order (Up to ₹)')
  .refine((c) => c.endsAt === null || c.endsAt > c.startsAt, 'The end must be after the start');

export type CouponInput = z.infer<typeof CouponInputSchema>;

export const CouponActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('SAVE'), coupon: CouponInputSchema, create: z.boolean() }),
  z.object({ action: z.literal('SET_ACTIVE'), code: CODE, active: z.boolean() }),
]);

export const PreviewCouponSchema = z.object({ code: CODE });

// ─── Messages ────────────────────────────────────────────────────────────────

const MSG_ID = z.string().min(1).max(128);

export const CampaignAudienceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('MEMBERS') }),
  z.object({ kind: z.literal('REGULARS') }),
  z.object({ kind: z.literal('NEW') }),
  z.object({ kind: z.literal('LAPSED') }),
  z.object({ kind: z.literal('SHOP'), vendorId: MSG_ID }),
  z.object({ kind: z.literal('CATEGORY'), vendorId: MSG_ID, categoryId: MSG_ID }),
  z.object({ kind: z.literal('PEOPLE'), uids: z.array(MSG_ID).min(1, 'Pick at least one diner').max(500) }),
  z.object({ kind: z.literal('KITCHENS'), vendorIds: z.array(MSG_ID).min(1, 'Pick at least one kitchen').max(50) }),
  z.object({ kind: z.literal('EVERYONE') }),
]);

export const CampaignActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('ESTIMATE'), audience: CampaignAudienceSchema }),
  z.object({
    action: z.literal('SEND'),
    requestKey: z.string().min(8).max(80),
    title: z.string().trim().min(3, 'Add a title').max(60, 'Keep the title under 60 characters'),
    body: z.string().trim().min(3, 'Write the message').max(240, 'Keep the message under 240 characters'),
    audience: CampaignAudienceSchema,
    couponCode: z.string().trim().max(24).optional(),
    /** Omitted: send now. */
    sendAt: z.number().int().positive().optional(),
  }),
  z.object({ action: z.literal('CANCEL'), campaignId: MSG_ID }),
  // Takes a sent message back: out of every inbox, off every screen. A phone alert already shown cannot be unsent.
  z.object({ action: z.literal('RECALL'), campaignId: MSG_ID }),
]);

export type CampaignActionInput = z.infer<typeof CampaignActionSchema>;

export const PushActionSchema = z.object({
  action: z.enum(['REGISTER', 'UNREGISTER']),
  token: z.string().min(20).max(4096),
});

// ─── Shop admin (the owner edits their own menu and settings) ───────────────

const SHOP_ID = z.string().min(1).max(100);
const REQUEST_KEY = z.string().min(8).max(80);
const CLOCK = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour time like 09:30');
/** Rupees in the form, paise on the wire: ₹1 to ₹5,000 a dish. */
export const MENU_PRICE_MIN_PAISE = 100;
export const MENU_PRICE_MAX_PAISE = 500_000;

export const ShopAdminActionSchema = z.discriminatedUnion('action', [
  // Adds a dish, or edits one when itemId is given. Without an itemId the id comes from requestKey,
  // so a double tap on "Add dish" lands once.
  z.object({
    action: z.literal('SAVE_ITEM'),
    vendorId: SHOP_ID.optional(),
    requestKey: REQUEST_KEY,
    categoryId: z.string().min(1).max(100),
    itemId: z.string().min(1).max(100).optional(),
    name: z.string().trim().min(2, 'Give the dish a name').max(60, 'Keep the name under 60 letters'),
    pricePaise: z.number().int().min(MENU_PRICE_MIN_PAISE, 'The price must be at least ₹1').max(MENU_PRICE_MAX_PAISE, 'The price cannot be more than ₹5,000'),
    veg: z.boolean(),
    desc: z.string().trim().max(200, 'Keep the description under 200 letters').nullish(),
    imageUrl: z.string().url().max(600).nullish(),
    prepMin: z.number().int().min(1).max(120).nullish(),
    /** Shows in the menu's Favourites tab. Left out: unchanged. */
    favourite: z.boolean().optional(),
    /** null: the shop has not said. Left out: unchanged. */
    allergens: z.array(z.enum(Object.keys(ALLERGENS) as [AllergenKey, ...AllergenKey[]])).max(12).nullish(),
  }),
  z.object({ action: z.literal('DELETE_ITEM'), vendorId: SHOP_ID.optional(), itemId: z.string().min(1).max(100) }),
  z.object({
    action: z.literal('SAVE_CATEGORY'),
    vendorId: SHOP_ID.optional(),
    requestKey: REQUEST_KEY,
    categoryId: z.string().min(1).max(100).optional(),
    name: z.string().trim().min(2, 'Give the section a name').max(40, 'Keep the name under 40 letters'),
    /** The meal tabs it shows under. Left out: unchanged (a new section is then placed by its name). */
    meals: z.array(z.enum(MEAL_KEYS)).max(MEAL_KEYS.length).optional(),
  }),
  // A section can only be removed once it has no dishes, so a tap never wipes a menu.
  z.object({ action: z.literal('DELETE_CATEGORY'), vendorId: SHOP_ID.optional(), categoryId: z.string().min(1).max(100) }),
  // The new order of sections, or of one section's dishes.
  z.object({
    action: z.literal('REORDER'),
    vendorId: SHOP_ID.optional(),
    categoryId: z.string().min(1).max(100).optional(),
    ids: z.array(z.string().min(1).max(100)).min(1).max(300),
  }),
  z.object({
    action: z.literal('UPDATE_SETTINGS'),
    vendorId: SHOP_ID.optional(),
    open: CLOCK,
    close: CLOCK,
    defaultPrepMin: z.number().int().min(1).max(120),
    fulfilmentMode: z.enum(['pickup', 'table_service']),
    logoUrl: z.string().url().max(600).nullish(),
    week: z.record(z.enum(['0', '1', '2', '3', '4', '5', '6']), z.object({ open: CLOCK, close: CLOCK }).refine((d) => d.open !== d.close, 'Opening and closing time cannot be the same').nullable()).optional(),
    holidays: z.array(DATE_KEY).max(60, 'Remove some old holidays first').optional(),
    counterNote: z.string().trim().max(80, 'Keep it under 80 letters').nullish(),
    fssai: z.union([z.literal(''), z.string().trim().regex(/^\d{14}$/, 'An FSSAI number has 14 digits')]).nullish(),
    gstin: z.union([z.literal(''), z.string().trim().toUpperCase().regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, 'That GSTIN does not look right')]).nullish(),
  }),
  // Today's special: pick one dish (and a short line), or itemId null to clear it.
  z.object({
    action: z.literal('SET_SPECIAL'),
    vendorId: SHOP_ID.optional(),
    itemId: z.string().min(1).max(100).nullable(),
    note: z.string().trim().max(80, 'Keep the line under 80 letters').nullish(),
    /** When it switches itself off today (India time): 12 noon, 3 PM, or the shop's closing time. Left out: until the owner switches it off. */
    until: z.enum(['noon', 'three', 'closing']).nullish(),
  }),
  // The people who work at the shop. Their PIN goes on record whenever money is given back.
  z.object({ action: z.literal('LIST_STAFF'), vendorId: SHOP_ID.optional() }),
  z.object({
    action: z.literal('SAVE_STAFF'),
    vendorId: SHOP_ID.optional(),
    staffId: z.string().min(8).max(80).regex(/^[A-Za-z0-9-]+$/),
    name: z.string().trim().min(2, 'Enter the name').max(40, 'Keep the name under 40 letters'),
    canApprove: z.boolean(),
    pin: PinSchema.optional(),
  }),
  z.object({ action: z.literal('REMOVE_STAFF'), vendorId: SHOP_ID.optional(), staffId: z.string().min(1).max(80) }),
  // Signs the shop's kitchen logins out on every device.
  z.object({ action: z.literal('SIGN_OUT_KITCHENS'), vendorId: SHOP_ID.optional() }),
  // The owner sets the password of the shop's kitchen (order screen) login.
  z.object({
    action: z.literal('SET_KITCHEN_PASSWORD'),
    vendorId: SHOP_ID.optional(),
    kitchenEmail: z.string().trim().toLowerCase().email('Enter the email the kitchen signs in with'),
    password: z.string().min(8, 'Use at least 8 characters').max(64, 'Use at most 64 characters'),
  }),
]);

export type ShopAdminInput = z.infer<typeof ShopAdminActionSchema>;

// ─── Vendor access (court manager adds shops and sends logins) ─────────────────────────────────────

export const VENDOR_LOGIN_ROLES = ['vendorStaff', 'vendorAdmin', 'vendorFinance'] as const;
export type VendorLoginRole = (typeof VENDOR_LOGIN_ROLES)[number];
export const VENDOR_LOGIN_LABEL: Record<VendorLoginRole, string> = {
  // Named by what each one opens: "Shop owner" used to mean a kitchen login, and owners were invited to the wrong app.
  vendorStaff: 'Kitchen screen',
  vendorAdmin: 'Kitchen screen (head)',
  vendorFinance: 'Shop owner (menu and money)',
};
/** How long an emailed set-password link works. Single use. */
export const INVITE_TTL_HOURS = 72;
export const PASSWORD_MIN = 10;

export const PasswordSchema = z
  .string()
  .min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters`)
  .max(128, 'Keep it under 128 characters')
  .refine((p) => /[A-Za-z]/.test(p) && /\d/.test(p), 'Use at least one letter and one number');

const EMAIL = z.string().trim().toLowerCase().email('Enter a valid email address').max(200);

const FSSAI = z.union([z.literal(''), z.string().trim().regex(/^\d{14}$/, 'An FSSAI number has 14 digits')]);
const GSTIN = z.union([z.literal(''), z.string().trim().toUpperCase().regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, 'That GSTIN does not look right')]);
const SHORT = (n: number) => z.string().trim().max(n).optional();
export const ShopDetailsSchema = z.object({
  ownerName: SHORT(80),
  ownerPhone: z.union([z.literal(''), z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a 10-digit mobile number')]).optional(),
  legalName: SHORT(120),
  address: SHORT(300),
  bankHolder: SHORT(120),
  bankAccount: z.union([z.literal(''), z.string().trim().regex(/^\d{9,18}$/, 'A bank account number has 9 to 18 digits')]).optional(),
  ifsc: z.union([z.literal(''), z.string().trim().toUpperCase().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'That IFSC code does not look right')]).optional(),
  upiId: z.union([z.literal(''), z.string().trim().regex(/^[\w.-]{2,60}@[A-Za-z]{2,30}$/, 'That UPI ID does not look right')]).optional(),
});

// ─── The court's own logins (founder only) ──────────────────────────────────

export const TeamActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('LIST') }),
  z.object({ action: z.literal('INVITE'), email: EMAIL, level: z.enum(MASTER_LEVELS) }),
  z.object({ action: z.literal('SET_LEVEL'), uid: z.string().min(1).max(128), level: z.enum(MASTER_LEVELS) }),
  z.object({ action: z.literal('SET_ENABLED'), uid: z.string().min(1).max(128), enabled: z.boolean() }),
  z.object({ action: z.literal('REMOVE'), uid: z.string().min(1).max(128) }),
]);
export type TeamActionInput = z.infer<typeof TeamActionSchema>;

/** Stops a diner from ordering online, or lets them again. */
export const DinerActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('BLOCK'), uid: z.string().min(1).max(128), reason: z.string().trim().min(3, 'Say why').max(200) }),
  z.object({ action: z.literal('UNBLOCK'), uid: z.string().min(1).max(128) }),
]);
export type DinerActionInput = z.infer<typeof DinerActionSchema>;

export const VendorAccessActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('LIST') }),
  // Creates the login (or finds it) and emails a link where the person picks their own password.
  z.object({ action: z.literal('INVITE'), email: EMAIL, vendorId: SHOP_ID, role: z.enum(VENDOR_LOGIN_ROLES) }),
  // A fresh link for an existing login: first-time setup that was missed, or a forgotten password.
  z.object({ action: z.literal('RESEND'), uid: z.string().min(1).max(128) }),
  z.object({ action: z.literal('SET_ENABLED'), uid: z.string().min(1).max(128), enabled: z.boolean() }),
  z.object({ action: z.literal('REMOVE_LOGIN'), uid: z.string().min(1).max(128) }),
  z.object({
    action: z.literal('CREATE_SHOP'),
    requestKey: REQUEST_KEY,
    name: z.string().trim().min(2, 'Give the shop a name').max(60, 'Keep the name under 60 letters'),
    code: z.string().trim().toUpperCase().regex(/^[A-Z]{2,4}$/, 'The token code is 2 to 4 letters, like RM'),
    open: CLOCK.default('09:00'),
    close: CLOCK.default('21:00'),
    defaultPrepMin: z.number().int().min(1).max(120).default(10),
    feePct: z.number().min(0).max(30).default(3),
    perOrderFeePaise: z.number().int().min(0).max(10_000).default(100),
    fssai: FSSAI.optional(),
    gstin: GSTIN.optional(),
    details: ShopDetailsSchema.optional(),
  }),
  // Legal and bank details, seen by the court and the shop's own owner login only.
  z.object({ action: z.literal('SAVE_SHOP_DETAILS'), vendorId: SHOP_ID, fssai: FSSAI.optional(), gstin: GSTIN.optional(), details: ShopDetailsSchema }),
  // Brings back a shop that was removed but kept for its records. It returns paused.
  z.object({ action: z.literal('RESTORE_SHOP'), vendorId: SHOP_ID }),
  // Removes a shop with no order history; one with history is switched off instead so past orders and money still add up.
  z.object({ action: z.literal('DELETE_SHOP'), vendorId: SHOP_ID, confirmName: z.string().trim().min(1).max(60), /** The manager has seen that the court still owes this shop money. */ owedAnyway: z.boolean().optional() }),
]);
export type VendorAccessInput = z.infer<typeof VendorAccessActionSchema>;

export const InviteLookupSchema = z.object({ token: z.string().min(20).max(100) });
export const InviteCompleteSchema = z.object({ token: z.string().min(20).max(100), password: PasswordSchema });

/** What the master console shows for one login. */
export interface VendorLoginRow {
  uid: string;
  email: string;
  vendorId: string;
  role: VendorLoginRole;
  /** invited: link sent, not used yet. active: has set a password. disabled: switched off. */
  status: 'invited' | 'active' | 'disabled';
  /** A seeded stand-in address (not a real inbox); invite the real email instead. */
  placeholder: boolean;
  lastSentAt?: number;
  activatedAt?: number;
  lastSignInAt?: number;
}
export interface VendorAccessList {
  logins: VendorLoginRow[];
}
export interface InviteInfo {
  email: string;
  role: VendorLoginRole | 'master';
  level?: MasterLevel;
  shopName: string;
  /** Which app to open after the password is set. */
  app: 'kitchen' | 'shop-admin' | 'console';
}
