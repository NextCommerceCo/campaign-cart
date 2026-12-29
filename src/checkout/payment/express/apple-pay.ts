import type { Logger } from '../../../engine/runtime/log';
import type { Authorized, SheetRequest } from '../../../engine/types';
import { loadPaymentJs } from '../script';
import type { ExpressMethod, ExpressOrder } from './other';

export const applePay: ExpressMethod = {
  className: 'cc-apple-pay',
  logo: { className: 'payment-btn__logo', height: 24 },
  native: 'NextApplePay',
  available: () => !/android/i.test(navigator.userAgent),
};

/** A wallet's button from payment.js: every method's class has these. */
interface WalletButton {
  onReady: (() => void) | null;
  onClick: (() => Promise<SheetRequest>) | null;
  onAuthorized: ((authorized: Authorized) => void) | null;
  onSuccess: (() => void) | null;
  onError: ((payload?: { message?: string; errors?: Record<string, unknown> }) => void) | null;
  complete(result: { success: boolean }): void;
}

type WalletClass = new (config: { el: string; options?: Record<string, unknown> }) => WalletButton;

export interface NativeOptions {
  method: string;
  /** The method's payment.js class. */
  name: string;
  envKey: string;
  /** The redirect button it stands in for once it can pay. */
  fallback: HTMLButtonElement;
  order: ExpressOrder;
  /** The page's `button` options, over a plain black button. */
  button?: Record<string, unknown>;
  log: Logger;
}

const CLOSE_WAIT = 3000;
/** How long payment.js is given to say the device can pay, once it has loaded. */
const READY_WAIT = 3000;
const LOADING = 'next-loading';

let mounted = 0;

/**
 * A wallet's own button from payment.js, whose payment sheet opens on the page. It sits beside the redirect
 * button, which shows a spinner until payment.js answers, and takes its place, at its size, once the device can
 * pay; the redirect button takes presses where it cannot.
 */
export class NativeWallet {
  readonly host = document.createElement('div');
  private button?: WalletButton;
  private paying = false;
  private blocked = false;
  private opening?: Promise<SheetRequest>;
  private closed = () => {};
  private settle = () => this.options.fallback.classList.remove(LOADING);

  constructor(private options: NativeOptions) {
    const { method, fallback } = options;
    this.host.id = `next-native-pay-${++mounted}`;
    this.host.className = `next-native-pay cc-${method.replace(/_/g, '-')}-native`;
    this.host.setAttribute('data-next-express-native', method);
    this.host.style.display = 'none';
    fallback.after(this.host);
    fallback.classList.add(LOADING);
    void this.mount();
  }

  /** Whether it takes a press: not with an empty cart, nor while an order is on its way. */
  render(empty: boolean, busy: boolean): void {
    this.blocked = empty || busy;
    this.host.classList.toggle('next-cart-empty', empty);
    this.press();
  }

  /** No press is taken while its sheet is on its way either. */
  private press(): void {
    this.host.style.pointerEvents = this.blocked || this.opening ? 'none' : '';
    this.host.classList.toggle(LOADING, !!this.opening);
  }

  private async mount(): Promise<void> {
    const { method, name, envKey, order, log } = this.options;
    try {
      await loadPaymentJs(envKey, false);
      const Button = (window as unknown as Record<string, WalletClass | undefined>)[name];
      if (!Button) {
        log.info(`payment.js has no ${name}`);
        return this.settle();
      }
      const button = new Button({
        el: this.host.id,
        options: { buttonType: 'plain', buttonColor: 'black', ...this.options.button },
      });
      button.onReady = () => this.show(true);
      button.onClick = () => this.sheet();
      button.onAuthorized = (authorized) => void this.pay(authorized);
      button.onSuccess = () => this.closed();
      button.onError = (payload) => order.failed(method, payload?.message ?? Object.keys(payload?.errors ?? {}).join());
      this.button = button;
      setTimeout(this.settle, READY_WAIT);
    } catch (err) {
      log.warn(`${name} did not load`, String(err));
      this.settle();
    }
  }

  /** Its own button in place of the redirect button, or the redirect button back. */
  private show(native: boolean): void {
    const { fallback } = this.options;
    this.settle();
    const { flex } = getComputedStyle(fallback);
    const height = `${fallback.offsetHeight || 48}px`;
    if (native) Object.assign(this.host.style, { display: '', width: '100%', flex, height });
    else this.host.style.display = 'none';
    fallback.style.display = native ? 'none' : '';
  }

  /** What the sheet opens with. A sheet that cannot be priced never pays: the redirect button comes back. */
  private sheet(): Promise<SheetRequest> {
    this.opening ??= this.options.order
      .sheet()
      .then((request) => {
        if (request === null) this.show(false);
        return request ?? {};
      })
      .finally(() => {
        this.opening = undefined;
        this.press();
      });
    this.press();
    return this.opening;
  }

  private async pay(authorized: Authorized): Promise<void> {
    if (this.paying) return;
    this.paying = true;
    try {
      await this.options.order.pay(this.options.method, { authorized, close: (paid) => this.close(paid) });
    } catch {
      this.button?.complete({ success: false });
    } finally {
      this.paying = false;
    }
  }

  /** Tells the sheet how the order went; a paid one is given `CLOSE_WAIT` to close before the page moves on. */
  private close(paid: boolean): Promise<void> {
    this.button?.complete({ success: paid });
    if (!paid) return Promise.resolve();
    return new Promise<void>((done) => {
      this.closed = done;
      setTimeout(done, CLOSE_WAIT);
    });
  }
}
