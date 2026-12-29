import type { CartSummary } from '../../src/engine/cart/types';
import { campaign } from './campaign';
import { ORDER, withUpsell } from './order';

export interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: any;
}

export interface FakeApiOptions {
  delays?: number[];
  ignoreAbort?: boolean;
  order?: (body: any) => Response;
  sheet?: (body: any) => Response | Promise<Response>;
  getOrder?: (ref: string) => Response;
  upsell?: (ref: string, body: any) => Response;
  offers?: Record<number, number>;
  openCart?: (cart: typeof OPEN_CART) => unknown;
  /** What the priced shipping method costs; `0` when left out. */
  shipping?: number;
}

export const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });

export const OPEN_CART = {
  user: {
    email: 'jane@example.com',
    first_name: 'Jane',
    last_name: 'Doe',
    accepts_marketing: true,
    language: 'en',
    ip: '203.0.113.7',
    user_agent: 'Mozilla/5.0 (test)',
  },
  lines: [{ id: 501, product_id: 11, quantity: 1, product_title: 'Olympus Earbuds', price_incl_tax: '89.00' }],
  discounts: [],
  total_discounts: '0.00',
  total_incl_tax: '89.00',
  total_excl_tax: '89.00',
  currency: 'USD',
  checkout_url: 'https://shop.test/c/7',
};

/** `POST /orders/payment-sheet/`: an order request for a wallet's button. */
export const SHEET = {
  currency: 'USD',
  lines: [{ product_id: 11, quantity: 1, price: '89.00' }],
  shipping_code: 'standard',
  shipping_price: '0.00',
  vouchers: [],
  payment_gateway: null,
  payment_gateway_group: 7,
};

/** What a wallet's button hands `onAuthorized`. */
export const AUTHORIZED = {
  user: { email: 'jane@example.com', first_name: 'Jane', last_name: 'Doe' },
  shipping_address: {
    first_name: 'Jane',
    last_name: 'Doe',
    line1: '1 Main St',
    line4: 'Austin',
    state: 'TX',
    postcode: '73301',
    country: 'US',
    phone_number: '+12025550123',
  },
  billing_address: {
    first_name: 'Jane',
    last_name: 'Doe',
    line1: '1 Main St',
    line4: 'Austin',
    state: 'TX',
    postcode: '73301',
    country: 'US',
  },
  shipping_code: 'express',
  payment_method: 'apple_pay',
  payment_details: { payment_gateway: 466, payment_data: { version: 'EC_v1', data: 'abc' }, cart_token: 'cart_1' },
};

export const ADDRESSES = [
  {
    label: '1 Main St, Austin, TX 73301, USA',
    address: {
      line1: '1 Main St',
      city: 'Austin',
      state: 'New York',
      state_code: 'NY',
      postcode: '73301',
      country: 'United States',
      country_code: 'US',
    },
  },
];

/** `fakeApi` whose price requests wait, after `hold()`, until `release()`. */
export function heldApi(options: FakeApiOptions = {}) {
  const api = fakeApi(options);
  let held: Promise<void> | undefined;
  let release = () => {};
  const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (body?.lines && body.vouchers) await held;
    return api.fetch(input, init);
  }) as typeof globalThis.fetch;
  const hold = () => {
    held = new Promise((r) => (release = () => ((held = undefined), r())));
  };
  return { ...api, fetch, hold, release: () => release() };
}

export function fakeApi(options: FakeApiOptions = {}) {
  const calls: Call[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ url, method: init.method ?? 'GET', headers: init.headers as Record<string, string>, body });
    const delay = options.delays?.[calls.length - 1] ?? 0;
    if (delay) await new Promise((r) => setTimeout(r, delay));
    if (init.signal?.aborted && !options.ignoreAbort) throw new DOMException('aborted', 'AbortError');
    const upsell = url.match(/\/orders\/([^/]+)\/upsells\/$/);
    if (upsell) return options.upsell?.(upsell[1]!, body) ?? json(withUpsell(ORDER, 99, body.lines[0].quantity));
    if (url.endsWith('/orders/payment-sheet/')) return options.sheet?.(body) ?? json(SHEET);
    const order = url.match(/\/orders\/([^/]+)\/$/);
    if (order) return options.getOrder?.(order[1]!) ?? json({ ...ORDER, ref_id: order[1] });
    if (url.endsWith('/orders/')) {
      return options.order?.(body) ?? json({ ref_id: 'R1', order_status_url: 'https://shop.test/status/R1' });
    }
    if (url.endsWith('/carts/')) return json(options.openCart?.(OPEN_CART) ?? OPEN_CART);
    if (url.includes('/addresses/autocomplete/')) {
      const query = new URL(url).searchParams.get('query_text') ?? '';
      return json({ results: ADDRESSES.filter((a) => a.label.toLowerCase().includes(query.toLowerCase())) });
    }
    const lines = body.lines as Array<{ package_id: number; quantity: number }>;
    const upsellPrice = url.includes('upsell=true');
    const rate = (packageId: number) => (upsellPrice ? 0.5 : 1 - (options.offers?.[packageId] ?? 0));
    const subtotal = lines.reduce(
      (n, l) => n + Number(campaign.packages.find((p) => p.ref_id === l.package_id)!.price_total) * l.quantity,
      0,
    );
    const discount = (body.vouchers as string[]).includes('SAVE10') ? 10 : 0;
    const shipping = (options.shipping ?? 0).toFixed(2);
    const summary: CartSummary = {
      lines: lines.map((l) => {
        const p = campaign.packages.find((x) => x.ref_id === l.package_id)!;
        const gross = Number(p.price_total) * l.quantity;
        return {
          package_id: l.package_id,
          quantity: l.quantity,
          unit_price: p.price,
          original_unit_price: p.price_retail ?? p.price,
          package_price: p.price_total,
          original_package_price: p.price_retail_total ?? p.price_total,
          subtotal: gross.toFixed(2),
          total_discount: (gross * (1 - rate(l.package_id))).toFixed(2),
          total: (gross * rate(l.package_id)).toFixed(2),
          discounts: discount
            ? [{ offer_id: 10, name: 'SAVE10', description: 'SAVE10', amount: '1.00', percentage: '10.00' }]
            : [],
        };
      }),
      offer_discounts: [],
      voucher_discounts: discount
        ? [{ offer_id: 10, name: 'SAVE10', description: 'SAVE10', amount: '10.00', percentage: '10.00' }]
        : [],
      subtotal: subtotal.toFixed(2),
      total_discount: discount.toFixed(2),
      total: (subtotal - discount + Number(shipping)).toFixed(2),
      currency: 'USD',
      shipping_method: { id: 1, name: 'Standard', code: 'standard', price: shipping, original_price: shipping },
    };
    return new Response(JSON.stringify(summary));
  }) as typeof fetch;
  return { calls, fetch: fetchImpl };
}
