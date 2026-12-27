/** The diner site: shops and menus for pickup orders. */
export const CUSTOMER_URL = (import.meta.env.VITE_CUSTOMER_URL ?? 'https://order.getqrave.in').replace(/\/$/, '');

/** Where every "Order online" button goes. */
export const orderOnline = () => CUSTOMER_URL;
