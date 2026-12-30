import { orderError } from '../../engine/runtime/api';
import type { CartActions } from '../../engine/cart/cart';
import type { Context } from '../../engine/engine';
import type { CheckoutError, SheetRequest } from '../../engine/types';
import { selectionOf } from './order-body';

export interface PaymentSheet {
  /**
   * The order request a wallet's button opens its payment sheet with, priced as the order will be: `null`, with the
   * error shown, when it cannot be priced; none when there is nothing to pay.
   */
  paymentSheet(): Promise<SheetRequest | null | undefined>;
  /** Prices the sheet ahead of a press, so the press itself waits for nothing. Shows no error; settles once priced. */
  prepareSheet(): Promise<void>;
  /** The wallet's button reported a sheet that did not open or did not pay; an error already shown stays. */
  sheetFailed(method: string, reason?: string): void;
}

export function createPaymentSheet(ctx: Context, cart: CartActions): PaymentSheet {
  const state = () => ctx.getState().checkout!;
  const show = (form?: CheckoutError) => ctx.update('checkout', { errors: form ? { form } : {} });

  let priced: { key: string; request: Promise<SheetRequest> } | undefined;

  /** One request per selection: a press reuses what `prepareSheet` asked for. */
  const price = (): Promise<SheetRequest> => {
    const body = selectionOf(ctx.getState(), cart.lines(), cart.vouchers());
    const key = JSON.stringify(body);

    if (priced?.key !== key) {
      const request = ctx.api.paymentSheet(body);
      priced = { key, request };
      request.catch(() => priced?.request === request && (priced = undefined));
    }

    return priced.request;
  };

  const payable = () => state().status === 'idle' && cart.lines().length > 0;

  return {
    async prepareSheet() {
      if (!payable()) return;

      try {
        await cart.settled();
        if (payable()) await price();
      } catch {
        // The press asks again, and shows why.
      }
    },
    async paymentSheet() {
      if (state().status !== 'idle') return undefined;
      show();
      if (!cart.lines().length) return void show({ code: 'empty_cart' });
      await cart.settled();
      try {
        return await price();
      } catch (err) {
        ctx.fail('payment.sheet', err);
        const error = orderError(err);
        show({ ...error, message: error.message || undefined });
        return null;
      }
    },
    sheetFailed(method, reason) {
      if (state().status !== 'idle' || state().errors.form) return;
      ctx.log.warn(`${method} payment sheet failed`, reason);
      show({ code: 'failed' });
    },
  };
}
