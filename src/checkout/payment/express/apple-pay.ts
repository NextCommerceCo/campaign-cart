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

interface WalletButton {
  onReady: (() => void) | null;
  onClick: (() => Promise<SheetRequest>) | null;
  onAuthorized: ((authorized: Authorized) => void) | null;
  onSuccess: (() => void) | null;
  onError: ((payload?: { message?: string; errors?: Record<string, unknown> }) => void) | null;
  onCancel: (() => void) | null;
  complete(result: { success: boolean }): void;
}

type WalletClass = new (config: { el: string; options?: Record<string, unknown> }) => WalletButton;

export interface NativeOptions {
  method: string;
  /** The method's payment.js class. */
  name: string;
  envKey: string;
  /** The redirect button it takes the place of once it can pay. */
  fallback: HTMLButtonElement;
  order: ExpressOrder;
  /** The page's `button` options, over a plain black button. */
  button?: Record<string, unknown>;
  log: Logger;
}

/** payment.js has no event for a device that cannot pay: the redirect button is used after this long. */
const READY_WAIT = 3000;
/** How long a paid sheet is given to close before the page moves on. */
const CLOSE_WAIT = 3000;
const LOADING = 'next-loading';

let mounted = 0;

/** A wallet's own button from payment.js, beside the redirect button, whose payment sheet opens on the page. */
export class NativeWallet {
  readonly host = document.createElement('div');

  private button?: WalletButton;
  private blocked = false;
  private paying = false;
  /** From a press until the sheet closes or fails. */
  private waiting = false;
  private shown = false;
  private pricing?: Promise<void>;
  private opening?: Promise<SheetRequest>;
  private closed = () => {};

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

  render(empty: boolean, busy: boolean): void {
    this.blocked = empty || busy;
    this.host.classList.toggle('next-cart-empty', empty);
    this.lock();
    this.prepare();
  }

  private lock(): void {
    const loading = this.waiting || !!this.pricing;

    this.host.style.pointerEvents = this.blocked || loading ? 'none' : '';
    this.host.classList.toggle(LOADING, loading);
  }

  /**
   * A wallet opens its sheet only right after the press, so the price is asked for before it, and the button takes
   * no press until it is there.
   */
  private prepare(): void {
    if (!this.shown || this.blocked || this.waiting) return;

    const pricing = this.options.order.prepare();
    this.pricing = pricing;
    this.lock();

    void pricing.then(() => {
      if (this.pricing !== pricing) return;

      this.pricing = undefined;
      this.lock();
    });
  }

  private wait(waiting: boolean): void {
    this.waiting = waiting;
    this.lock();
  }

  private loaded = (): void => {
    this.options.fallback.classList.remove(LOADING);
  };

  private async mount(): Promise<void> {
    const { method, name, envKey, order, log } = this.options;

    try {
      await loadPaymentJs(envKey);

      const Button = (window as unknown as Record<string, WalletClass | undefined>)[name];
      if (!Button) {
        log.info(`payment.js has no ${name}`);
        return this.loaded();
      }

      const button = new Button({
        el: this.host.id,
        options: { buttonType: 'plain', buttonColor: 'black', ...this.options.button },
      });

      button.onReady = () => this.show(true);
      button.onClick = () => this.sheet();
      button.onAuthorized = (authorized) => void this.pay(authorized);
      button.onCancel = () => this.wait(false);
      button.onSuccess = () => {
        this.wait(false);
        this.closed();
      };
      button.onError = (payload) => {
        this.wait(false);
        order.failed(method, payload?.message ?? Object.keys(payload?.errors ?? {}).join());
      };

      this.button = button;
      setTimeout(this.loaded, READY_WAIT);
    } catch (err) {
      log.warn(`${name} did not load`, String(err));
      this.loaded();
    }
  }

  /** Its own button at the redirect button's size and place, or the redirect button back. */
  private show(native: boolean): void {
    const { fallback } = this.options;
    this.loaded();

    if (native) {
      const { flex } = getComputedStyle(fallback);
      const height = `${fallback.offsetHeight || 48}px`;
      Object.assign(this.host.style, { display: '', width: '100%', flex, height });
    } else {
      this.host.style.display = 'none';
    }

    fallback.style.display = native ? 'none' : '';

    this.shown = native;
    this.prepare();
  }

  /** One request however often the button is pressed. A sheet that cannot be priced brings the redirect button back. */
  private sheet(): Promise<SheetRequest> {
    this.opening ??= this.request().finally(() => (this.opening = undefined));

    this.wait(true);
    return this.opening;
  }

  private async request(): Promise<SheetRequest> {
    let request: SheetRequest | null | undefined;

    try {
      request = await this.options.order.sheet();
    } finally {
      if (!request) this.wait(false);
    }

    if (request === null) this.show(false);
    return request ?? {};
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

  private close(paid: boolean): Promise<void> {
    this.button?.complete({ success: paid });
    if (!paid) return Promise.resolve();

    return new Promise<void>((done) => {
      this.closed = done;
      setTimeout(done, CLOSE_WAIT);
    });
  }
}
