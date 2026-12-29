import type { ExpressMethod } from './other';

export const paypal: ExpressMethod = {
  className: 'cc-paypal',
  logo: { className: 'paypal-btn', height: 22 },
};
