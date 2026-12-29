import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { loadPaymentJs as Load } from '../../../src/checkout/payment/script';

let tags: HTMLScriptElement[] = [];
let loadPaymentJs: typeof Load;
/** The script has run: it left `NextPayment` on the page, or nothing. */
const loaded = (tag: HTMLScriptElement, left = true) => {
  if (left) window.NextPayment = class {} as unknown as typeof window.NextPayment;
  tag.dispatchEvent(new Event('load'));
};

beforeEach(async () => {
  tags = [];
  vi.resetModules();
  ({ loadPaymentJs } = await import('../../../src/checkout/payment/script'));
  vi.spyOn(document.head, 'append').mockImplementation((tag) => void tags.push(tag as HTMLScriptElement));
});

afterEach(() => {
  vi.restoreAllMocks();
  delete window.NextPayment;
});

describe('payment.js', () => {
  it('is added to the page once for the card fields and a wallet button', async () => {
    const card = loadPaymentJs('key');
    const wallet = loadPaymentJs('key');
    expect(wallet).toBe(card);
    expect(tags).toHaveLength(1);
    loaded(tags[0]!);
    await card;

    await loadPaymentJs('key');
    expect(tags).toHaveLength(1);
  });

  it('is asked for again after a load that left nothing on the page', async () => {
    const first = loadPaymentJs('key');
    loaded(tags[0]!, false);
    await expect(first).rejects.toThrow('payment.js loaded without NextPayment');
    const again = loadPaymentJs('key');
    expect(tags).toHaveLength(2);
    loaded(tags[1]!);
    await again;
  });
});
