import { paymentLabel, type OfferedMethod } from '../../../engine/order/payment';
import type { Authorized, SheetRequest } from '../../../engine/types';
import { paymentImage } from '../methods/other';

interface Logo {
  className: string;
  height: number;
}

export interface ExpressMethod {
  className: string;
  logo?: Logo;
  /** The method's payment.js class, when its payment sheet opens on the page. */
  native?: string;
  /** `false` on a device that cannot use the method. */
  available?(): boolean;
}

export interface Wallet {
  authorized: Authorized;
  /** Tells the sheet how the order went, and waits for a paid one to close. */
  close(paid: boolean): Promise<void>;
}

export interface ExpressOrder {
  pay(method: string, wallet?: Wallet): Promise<void>;
  /** `null` when the order cannot be priced, nothing when there is nothing to pay. */
  sheet(): Promise<SheetRequest | null | undefined>;
  /** Prices the sheet before the button is pressed; settles once priced. */
  prepare(): Promise<void>;
  failed(method: string, reason?: string): void;
}

export function otherExpress(method: string): ExpressMethod {
  return { className: `cc-${method.replace(/_/g, '-')}` };
}

function nameOf(name: string): HTMLElement {
  const el = document.createElement('div');
  el.className = 'payment-btn__label';
  el.textContent = name;
  return el;
}

function logoOf(method: string, logo: Logo, name: string): HTMLElement {
  const el = document.createElement('div');
  el.className = logo.className;

  const image = paymentImage('payment-express', method, logo.height, name);
  image.onerror = () => el.replaceWith(nameOf(name));
  el.append(image);

  return el;
}

function spinner(): HTMLElement {
  const el = document.createElement('div');
  el.className = 'payment-btn-spinner';
  el.innerHTML = '<div class="spinner"></div>';
  el.setAttribute('next-slot', 'spinner');
  return el;
}

/** A method's button: its logo, or its name when it has no logo or the logo does not load. */
export function expressButton(method: string, look: ExpressMethod, offered: OfferedMethod[]): HTMLButtonElement {
  const name = paymentLabel(method, offered);

  const el = document.createElement('button');
  el.type = 'button';
  el.className = `payment-btn ${look.className}`;
  el.setAttribute('data-next-express-checkout', method);
  el.setAttribute('data-action', 'submit');

  el.append(look.logo ? logoOf(method, look.logo, name) : nameOf(name), spinner());
  return el;
}
