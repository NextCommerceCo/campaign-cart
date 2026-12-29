import { paymentLabel, type OfferedMethod } from '../../../engine/order/payment';
import type { Authorized, SheetRequest } from '../../../engine/types';
import { paymentImage } from '../methods/other';

/** An express method: how its button looks, and what it does beyond sending the shopper to the gateway. */
export interface ExpressMethod {
  className: string;
  /** Its `payment-express` logo from i18n-rules, drawn this many pixels high. */
  logo?: { className: string; height: number };
  /** The method's payment.js class, when its payment sheet opens on the page. */
  native?: string;
  /** `false` on a device that cannot use the method. */
  available?(): boolean;
}

/** An approved payment, and its sheet: `close` tells it how the order went and waits for a paid one to close. */
export interface Wallet {
  authorized: Authorized;
  close(paid: boolean): Promise<void>;
}

/** What an express button asks of the checkout. */
export interface ExpressOrder {
  pay(method: string, wallet?: Wallet): Promise<void>;
  /** The order request a payment sheet opens with: `null` when it cannot be priced, none when there is nothing to pay. */
  sheet(): Promise<SheetRequest | null | undefined>;
  failed(method: string, reason?: string): void;
}

/** A method with no file of its own: its name on the button. */
export const otherExpress = (method: string): ExpressMethod => ({ className: `cc-${method.replace(/_/g, '-')}` });

/** A method's button: its logo, or its name when it has none or the logo does not load. Pressed, the order is placed and the shopper goes on to the gateway. */
export function expressButton(method: string, look: ExpressMethod, offered: OfferedMethod[]): HTMLButtonElement {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = `payment-btn ${look.className}`;
  el.setAttribute('data-next-express-checkout', method);
  el.setAttribute('data-action', 'submit');
  const name = paymentLabel(method, offered);
  const logo = document.createElement('div');
  const named = () => Object.assign(logo, { className: 'payment-btn__label', textContent: name });
  if (look.logo) {
    logo.className = look.logo.className;
    logo.append(Object.assign(paymentImage('payment-express', method, look.logo.height, name), { onerror: named }));
  } else named();
  const spinner = Object.assign(document.createElement('div'), {
    className: 'payment-btn-spinner',
    innerHTML: '<div class="spinner"></div>',
  });
  spinner.setAttribute('next-slot', 'spinner');
  el.append(logo, spinner);
  return el;
}
