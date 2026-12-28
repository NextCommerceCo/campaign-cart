import type { Authorized, SheetRequest } from '../../engine/types';
import { loadPaymentJs } from './script';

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

const CLOSE_WAIT = 3000;

/** An approved payment, and its sheet: `close` tells it how the order went and waits for a paid one to close. */
export interface Wallet {
  authorized: Authorized;
  close(paid: boolean): Promise<void>;
}

export interface NativeOrder {
  sheet(method: string): Promise<SheetRequest | undefined>;
  pay(method: string, wallet: Wallet): Promise<void>;
  failed(method: string, reason?: string): void;
}

let mounted = 0;

/** Mounts the method's payment.js button (`name`) in `host`; `ready` once it can pay, never on a device without the wallet. */
export function mountNative(
  method: string,
  name: string,
  envKey: string,
  host: HTMLElement,
  order: NativeOrder,
  ready: () => void,
  options?: Record<string, unknown>,
): void {
  host.id ||= `next-native-pay-${++mounted}`;
  void loadPaymentJs(envKey, false)
    .then(() => {
      const Button = (window as unknown as Record<string, WalletClass | undefined>)[name];
      if (!Button) return;
      const button = new Button({ el: host.id, options: { buttonType: 'plain', buttonColor: 'black', ...options } });
      let closed = () => {};
      const close = (paid: boolean) => {
        button.complete({ success: paid });
        if (!paid) return Promise.resolve();
        return new Promise<void>((done) => {
          closed = done;
          setTimeout(done, CLOSE_WAIT);
        });
      };
      button.onReady = ready;
      button.onClick = async () => (await order.sheet(method)) ?? {};
      button.onAuthorized = (authorized) =>
        void order.pay(method, { authorized, close }).catch(() => button.complete({ success: false }));
      button.onSuccess = () => closed();
      button.onError = (payload) => order.failed(method, payload?.message ?? Object.keys(payload?.errors ?? {}).join());
    })
    .catch(() => {});
}
