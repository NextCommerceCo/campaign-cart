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
  paymentSheet(method: string): Promise<SheetRequest | null | undefined>;
  /** The wallet's button reported a sheet that did not open or did not pay; an error already shown stays. */
  sheetFailed(method: string, reason?: string): void;
}

export function createPaymentSheet(ctx: Context, cart: CartActions): PaymentSheet {
  const state = () => ctx.getState().checkout!;
  const show = (form?: CheckoutError) => ctx.update('checkout', { errors: form ? { form } : {} });

  return {
    async paymentSheet(method) {
      if (state().status !== 'idle') return undefined;
      show();
      if (!cart.lines().length) return void show({ code: 'empty_cart' });
      await cart.settled();
      try {
        return await ctx.api.paymentSheet(selectionOf(ctx.getState(), cart.lines(), cart.vouchers()));
      } catch (err) {
        ctx.fail('payment.sheet', err);
        ctx.log.warn(`${method} payment sheet was not priced`);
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
