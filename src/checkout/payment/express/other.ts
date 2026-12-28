import { paymentLabel, type OfferedMethod } from '../../../engine/order/payment';
import type { Authorized, SheetRequest } from '../../../engine/types';

/** An express method: how its button looks, and what it does beyond sending the shopper to the gateway. */
export interface ExpressMethod {
  className: string;
  logo?: { className: string; svg: string };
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
  sheet(method: string): Promise<SheetRequest | null | undefined>;
  failed(method: string, reason?: string): void;
}

/** A method with no file of its own: its name on the button. */
export const otherExpress = (method: string): ExpressMethod => ({ className: `cc-${method.replace(/_/g, '-')}` });

/** A method's button: its logo, or its name. Pressed, the order is placed and the shopper goes on to the gateway. */
export function expressButton(method: string, look: ExpressMethod, offered: OfferedMethod[]): HTMLButtonElement {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = `payment-btn ${look.className}`;
  el.setAttribute('data-next-express-checkout', method);
  el.setAttribute('data-action', 'submit');
  const logo = Object.assign(
    document.createElement('div'),
    look.logo
      ? { className: look.logo.className, innerHTML: look.logo.svg }
      : { className: 'payment-btn__label', textContent: paymentLabel(method, offered) },
  );
  const spinner = Object.assign(document.createElement('div'), {
    className: 'payment-btn-spinner',
    innerHTML: '<div class="spinner"></div>',
  });
  spinner.setAttribute('next-slot', 'spinner');
  el.append(logo, spinner);
  return el;
}
