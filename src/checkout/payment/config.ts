import { paymentCode } from '../../engine/order/payment';
import type { Scope } from '../state/rules';

export interface MethodSettings {
  validate?: 'all' | 'none' | string[];
  flow?: 'native' | 'redirect';
  button?: Record<string, unknown>;
}

/** The methods a page supports, by code; `undefined` when the page lists none, which is every method. */
export type Supported = Record<string, MethodSettings> | undefined;

function supported(list: unknown): Supported {
  if (!list || typeof list !== 'object' || Array.isArray(list)) return undefined;
  return Object.fromEntries(
    Object.entries(list).map(([code, settings]) => [paymentCode(code), (settings ?? {}) as MethodSettings]),
  );
}

/** `nextConfig.paymentConfig`: `paymentMethods` for the form, `expressPaymentMethods` for the express buttons. */
export function paymentConfig(): { form: Supported; express: Supported } {
  const config = (window as { nextConfig?: { paymentConfig?: Record<string, unknown> } }).nextConfig?.paymentConfig;
  return { form: supported(config?.paymentMethods), express: supported(config?.expressPaymentMethods) };
}

export const supports = (list: Supported, method: string): boolean => !list || paymentCode(method) in list;

/** What a wallet picked in the form checks, as its `validate` asks; `undefined` when the page does not say. */
export function walletChecks(method: string | undefined): Scope | null | undefined {
  const validate = paymentConfig().form?.[method ?? '']?.validate;
  return validate === 'none' ? null : validate;
}
