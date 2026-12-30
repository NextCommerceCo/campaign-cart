import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bindCheckout } from '../../src/checkout';
import type { Checkout } from '../../src/engine/events/checkout';
import { Query } from '../../src/engine/display/query';
import { migrate } from '../../scripts/migrate.mjs';
import type { Campaign } from '../../src/engine/types';
import { StorageAdapter } from '../../src/engine/runtime/storage';
import { AUTHORIZED, fakeApi, json, SHEET } from '../fixtures/api';
import { campaign } from '../fixtures/campaign';
import { flush, makeEngine } from '../fixtures/engine';
import { releasePageAfterEach } from '../fixtures/release';
import { fakeRules } from '../fixtures/rules';

const CAMPAIGN: Campaign = {
  ...campaign,
  payment_env_key: 'env_test',
  available_shipping_countries: [
    { code: 'US', label: 'United States' },
    { code: 'GB', label: 'United Kingdom' },
  ],
  available_payment_methods: [
    { code: 'bankcard', label: 'Card' },
    { code: 'paypal', label: 'PayPal' },
    { code: 'klarna', label: 'Klarna' },
  ],
  available_express_payment_methods: [
    { code: 'paypal', label: 'PayPal' },
    { code: 'apple_pay', label: 'Apple Pay', native: true },
  ],
};

class FakeNextPayment {
  static fail: string | undefined;
  static refuse: Array<{ attribute?: string; message?: string }> | undefined;
  static submitted: Array<Record<string, string>> = [];
  static metadata: Record<string, string> | undefined;
  static last: FakeNextPayment;
  static options: { styling?: Record<string, Record<string, string>> } | undefined;
  onReady = () => {};
  onFieldStateChange = (_: unknown) => {};
  onValidation = (_: unknown) => {};
  onError = (_: unknown) => {};
  onTokenized = (_: unknown) => {};
  constructor(options?: typeof FakeNextPayment.options) {
    FakeNextPayment.last = this;
    FakeNextPayment.options = options;
    queueMicrotask(() => this.onReady());
  }
  submit(card: Record<string, string>, options?: { metadata?: Record<string, string> }) {
    FakeNextPayment.submitted.push(card);
    FakeNextPayment.metadata = options?.metadata;
    queueMicrotask(() =>
      FakeNextPayment.refuse
        ? this.onValidation({ errors: FakeNextPayment.refuse })
        : FakeNextPayment.fail
          ? this.onError({ message: FakeNextPayment.fail })
          : this.onTokenized({ tokenResponse: { payment_method: { token: 'tok_1' } } }),
    );
  }
  destroy() {}
}

class FakeNextApplePay {
  static last: FakeNextApplePay | undefined;
  static canPay = true;
  completed: Array<{ success: boolean }> = [];
  onReady = () => {};
  onClick = async (): Promise<unknown> => ({});
  onAuthorized = (_: unknown) => {};
  onSuccess = () => {};
  onError = (_?: unknown) => {};
  onCancel = () => {};
  constructor(readonly config: { el: string }) {
    FakeNextApplePay.last = this;
    document.getElementById(config.el)!.replaceChildren(document.createElement('span'));
    if (FakeNextApplePay.canPay) queueMicrotask(() => this.onReady());
  }
  complete(result: { success: boolean }) {
    this.completed.push(result);
    if (result.success) queueMicrotask(() => this.onSuccess());
    else queueMicrotask(() => this.onError(result));
  }
}

const SHIPPING = {
  email: 'jane@example.com',
  fname: 'Jane',
  lname: 'Doe',
  address1: '1 Main St',
  city: 'Austin',
  province: 'CA',
  postal: '90210',
};

async function mount(
  file: string,
  options: {
    order?: (body: any) => Response;
    sheet?: (body: any) => Response | Promise<Response>;
    rulesDown?: boolean;
    countries?: Campaign['available_shipping_countries'];
    markup?: (body: HTMLElement) => void;
    empty?: boolean;
    legacyCheckoutStarted?: (checkout: Checkout) => void;
    html?: string;
    campaign?: Partial<Campaign>;
    locale?: string;
    translations?: Record<string, Record<string, string>>;
    locales?: Record<string, unknown>;
    debug?: boolean;
  } = {},
) {
  const source = options.html ?? readFileSync(`tests/fixtures/pages/${file}`, 'utf8');
  const doc = new DOMParser().parseFromString(source, 'text/html');
  document.head.innerHTML = doc.head.innerHTML;
  document.body.innerHTML = doc.body.innerHTML;
  doc.documentElement.remove();
  options.markup?.(document.body);
  const rules = fakeRules({ geo: 'US', down: options.rulesDown, locales: options.locales });
  vi.stubGlobal('fetch', rules.send);
  (window as unknown as { NextPayment: unknown }).NextPayment = FakeNextPayment;
  const api = fakeApi({ order: options.order, sheet: options.sheet });
  const campaign = {
    ...CAMPAIGN,
    ...(options.countries && { available_shipping_countries: options.countries }),
    ...options.campaign,
  };
  const { engine } = makeEngine({
    fetch: api.fetch,
    campaign: Promise.resolve(campaign),
    session: sessionStorage,
    locale: options.locale,
    debug: options.debug,
  });
  await engine.start();
  if (!options.empty) await engine.cart.addItem(2);
  const navigate = vi.fn();
  const form = document.querySelector<HTMLFormElement>('form[data-next-checkout]')!;
  const query = new Query(engine);
  const checkout = bindCheckout(engine, form, {
    navigate,
    legacyCheckoutStarted: options.legacyCheckoutStarted,
    query,
    translations: options.translations,
  });
  await flush();
  await flush();
  const $ = <T extends HTMLElement = HTMLInputElement>(s: string) => document.querySelector<T>(s)!;
  const field = (name: string) => $(`[data-next-checkout-field="${name}"]`);
  const type = (name: string, value: string) => {
    const el = field(name);
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const fill = (values: Record<string, string>) => Object.entries(values).forEach(([k, v]) => type(k, v));
  const submit = async () => {
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    await flush();
  };
  const orders = () => api.calls.filter((c) => c.url.endsWith('/orders/'));
  const card = () => {
    $<HTMLSelectElement>('[data-next-checkout-field="exp-month"]').value = '12';
    $<HTMLSelectElement>('[data-next-checkout-field="exp-year"]').value = String(new Date().getFullYear() + 2);
  };
  return { engine, checkout, form, navigate, api, rules, query, $, field, type, fill, submit, orders, card };
}

releasePageAfterEach();

beforeEach(() => {
  history.replaceState(null, '', '/olympus/checkout/');
  FakeNextPayment.fail = undefined;
  FakeNextPayment.refuse = undefined;
  FakeNextPayment.submitted = [];
  FakeNextApplePay.last = undefined;
  FakeNextApplePay.canPay = true;
  delete (window as unknown as { NextApplePay?: unknown }).NextApplePay;
  sessionStorage.clear();
});

afterEach(() => {
  delete (window as unknown as { nextConfig?: unknown }).nextConfig;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.head.innerHTML = '';
  document.body.innerHTML = '';
});

describe('checkout page (olympus, 0.4.43 markup)', () => {
  it('names the months it fills in the page language, and keeps a month list the page wrote', async () => {
    const texts = () =>
      [...document.querySelector<HTMLSelectElement>('[data-next-checkout-field="exp-month"]')!.options].map(
        (o) => o.text,
      );
    await mount('olympus/checkout.html', { locale: 'fr' });
    expect(texts().slice(1, 3)).toEqual(['(01) janvier', '(02) février']);

    document.body.innerHTML = '';
    await mount('olympus/checkout.html', {
      locale: 'fr',
      markup: (body) => {
        const month = body.querySelector<HTMLSelectElement>('[data-next-checkout-field="exp-month"]')!;
        month.innerHTML =
          '<option value="">Mois</option><option value="01">01 - Jan</option><option value="02">02 - Fév</option>';
      },
    });
    expect(texts()).toEqual(['Mois', '01 - Jan', '02 - Fév']);
  });

  it('fills the selects, payment panels and express buttons the page leaves empty', async () => {
    const warn = vi.spyOn(console, 'warn');
    const { $, field, type } = await mount('olympus/checkout.html');
    const options = (name: string) =>
      [...$<HTMLSelectElement>(`[data-next-checkout-field="${name}"]`).options].map((o) => o.value);
    expect(options('country')).toEqual(['', 'US', 'GB']);
    expect(field('country').value).toBe('US');
    expect(options('province')).toEqual(['', 'CA', 'NY']);
    expect(options('exp-month')).toHaveLength(13);
    expect($('[data-next-payment-method="credit"]').classList.contains('next-selected')).toBe(true);
    expect($('[data-next-payment-method="paypal"] [data-next-payment-form]').classList).toContain(
      'payment-method__form--collapsed',
    );
    expect($('[data-next-payment-method="apple-pay"]').classList.contains('next-hidden')).toBe(true);
    const express = [...document.querySelectorAll('[data-next-express-checkout="buttons"] button')];
    expect(express.map((b) => b.getAttribute('data-next-express-checkout'))).toEqual(
      expect.arrayContaining(['paypal', 'apple_pay']),
    );
    expect($('#spreedly-number').getAttribute('data-spreedly')).toBe('number');
    const location = $('[data-next-component="location"]');
    expect(location.style.display).toBe('none');
    type('address1', '1 Main St');
    await flush();
    expect(location.style.display).toBe('flex');
    expect(warn).not.toHaveBeenCalled();
    expect(document.querySelector<HTMLFormElement>('form[data-next-checkout]')!.noValidate).toBe(true);
  });

  it('shows each problem under its field, and clears it as the shopper types', async () => {
    const { field, submit, orders, $ } = await mount('olympus/checkout.html');
    await submit();
    expect(orders()).toHaveLength(0);
    expect(field('fname').classList).toContain('next-error-field');
    expect($('.next-error-label[data-next-error-for="first_name"]').textContent).toBe('First name is required');
    expect($('.next-error-label[data-next-error-for="state"]').textContent).toBe('Select a state');
    field('fname').value = 'J';
    field('fname').dispatchEvent(new Event('input', { bubbles: true }));
    await flush();
    expect(field('fname').classList).not.toContain('next-error-field');
    expect(document.querySelector('[data-next-error-for="first_name"]')).toBeNull();
  });

  it('names the fields it cannot point at in the error box', async () => {
    const { fill, card, submit, $, field, orders } = await mount('olympus/checkout.html');
    fill(SHIPPING);
    card();
    field('city').value = '';
    field('city').dispatchEvent(new Event('input', { bubbles: true }));
    field('city').style.display = 'none';
    await submit();
    expect(orders()).toHaveLength(0);
    expect($('[data-next-component="credit-error-text"]').textContent).toBe('Please check the following fields: City');
  });

  it('reads values the browser filled in without telling anyone', async () => {
    const { field, card, submit, orders } = await mount('olympus/checkout.html');
    for (const [name, value] of Object.entries(SHIPPING)) field(name).value = value;
    card();
    await submit();
    await flush();
    expect(orders()[0]!.body.shipping_address).toMatchObject({ first_name: 'Jane', postcode: '90210' });
  });

  it('says when the page has no success URL, which the purchase report and the gateway need', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { engine } = await mount('olympus/checkout.html');
    expect(error).not.toHaveBeenCalled();
    expect(engine.getState().checkout!.step).toBe(0);
    await mount('olympus/checkout.html', {
      markup: () => document.querySelector('meta[name="next-success-url"]')!.remove(),
    });
    expect(error).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/next-success-url.*not be tracked.*\/success/));
  });

  it('starts the checkout when the cart first gets lines after the form is bound', async () => {
    const { engine } = await mount('olympus/checkout.html', { empty: true });
    const started = vi.fn();
    engine.on('checkout.started', started);
    expect(engine.getState().checkout!.id).toBeUndefined();
    await engine.cart.addItem(2);
    expect(started).toHaveBeenCalledOnce();
    expect(engine.getState().checkout!.id).toBeTruthy();
  });

  it('draws the card fields with the text style the page sets on their containers', async () => {
    const hosts = '[data-next-checkout-field="cc-number"], [data-next-checkout-field="cvv"]';
    await mount('olympus/checkout.html', {
      markup: (body) =>
        body.querySelectorAll<HTMLElement>(hosts).forEach((el) => {
          el.style.setProperty('--next-card-color', '#f4f1ea');
          el.style.setProperty('--next-card-font-size', '16px');
          el.style.setProperty('--next-card-font-family', 'Georgia, serif');
          el.style.setProperty('--next-card-font-weight', '500');
          el.style.setProperty('--next-card-placeholder-color', '#8a857c');
          el.style.setProperty('--next-card-background', '#d6d2c9');
          el.style.setProperty('--next-card-padding', '0 12px');
        }),
    });
    const text = {
      color: '#f4f1ea',
      fontSize: '16px',
      fontFamily: 'Georgia, serif',
      fontWeight: '500',
      backgroundColor: '#d6d2c9',
      padding: '0 12px',
    };
    expect(FakeNextPayment.options!.styling).toMatchObject({
      number: text,
      cvv: text,
      placeholder: { color: '#8a857c' },
    });
  });

  it('keeps its own card text style on a page that sets none', async () => {
    await mount('olympus/checkout.html');
    const { styling } = FakeNextPayment.options!;
    expect(styling!.number).toMatchObject({ color: '#212529', fontSize: '.925rem', fontWeight: '400' });
    expect(styling!.number).not.toHaveProperty('backgroundColor');
    expect(styling!.number).not.toHaveProperty('padding');
    expect(styling!.cvv).toEqual(styling!.number);
    expect(styling!.placeholder).toBeUndefined();
  });

  it('places a card order with the page’s fields and goes to the success page', async () => {
    const { fill, card, submit, orders, navigate } = await mount('olympus/checkout.html');
    fill(SHIPPING);
    card();
    await submit();
    await flush();
    expect(FakeNextPayment.submitted[0]).toMatchObject({ full_name: 'Jane Doe', month: '12' });
    expect(FakeNextPayment.metadata).toEqual({
      source: 'next-campaign-cart',
      sdk_version: expect.any(String),
      campaign_id: '1310',
      page: `${location.origin}/olympus/checkout/`,
    });
    expect(orders()[0]!.body).toMatchObject({
      payment_detail: { payment_method: 'card_token', card_token: 'tok_1' },
      shipping_address: { first_name: 'Jane', line1: '1 Main St', line4: 'Austin', state: 'CA', postcode: '90210' },
      user: { email: 'jane@example.com' },
      success_url: `${location.origin}/olympus/upsell-bundle-stepper/`,
    });
    expect(navigate).toHaveBeenCalledWith(`${location.origin}/olympus/upsell-bundle-stepper/?ref_id=R1`);
  });

  it('shows a decline in the card error box, never in the gateway’s words, and lets the shopper retry', async () => {
    const answers = [json({ payment_response_code: '51', payment_details: 'Insufficient funds' }, 400)];
    const { fill, card, submit, $, orders } = await mount('olympus/checkout.html', {
      order: () => answers.shift() ?? json({ ref_id: 'R2' }),
    });
    fill(SHIPPING);
    card();
    await submit();
    await flush();
    const box = $('[data-next-component="credit-error"]');
    expect(box.style.display).toBe('flex');
    expect($('[data-next-component="credit-error-text"]').textContent).toBe(
      'Your card couldn’t be processed. Try again.',
    );
    expect($('button[type="submit"]').getAttribute('aria-busy')).toBe('false');
    await submit();
    await flush();
    expect(orders()).toHaveLength(2);
  });

  it('holds every submit button of the form while the order is placed', async () => {
    let answer = (_: Response) => {};
    const { fill, card, submit, form } = await mount('olympus/checkout.html', {
      markup: (body) =>
        body
          .querySelector('form[data-next-checkout]')!
          .append(Object.assign(document.createElement('button'), { type: 'submit', className: 'mobile-submit' })),
      order: () => new Promise<Response>((resolve) => (answer = resolve)) as unknown as Response,
    });
    const buttons = [...form.querySelectorAll<HTMLButtonElement>('button[type="submit"]')];
    expect(buttons).toHaveLength(2);
    fill(SHIPPING);
    card();
    await submit();
    await flush();
    expect(buttons.map((b) => [b.disabled, b.getAttribute('aria-busy')])).toEqual([
      [true, 'true'],
      [true, 'true'],
    ]);
    answer(json({ payment_response_code: '51' }, 400));
    await flush();
    await flush();
    expect(buttons.map((b) => [b.disabled, b.getAttribute('aria-busy')])).toEqual([
      [false, 'false'],
      [false, 'false'],
    ]);
  });

  it('writes the checkout in nextConfig.locale, the page’s translations over i18n-rules’ texts (0.4.x)', async () => {
    const answers = [json({ payment_response_code: '3005', payment_details: 'Invalid Card Number' }, 400)];
    const { fill, card, submit, $, rules } = await mount('olympus/checkout.html', {
      locale: 'th-TH',
      translations: {
        th: {
          'fields.first_name.errors.blank': 'กรุณากรอกชื่อ',
          'fields.state.errors.blank': 'กรุณาเลือกรัฐ',
          'payment.card.expiry_month.errors.blank': 'เลือกเดือนหมดอายุ',
        },
      },
      locales: { th: { payment: { errors: { 3005: 'ตรวจสอบหมายเลขบัตรแล้วลองอีกครั้ง' } } } },
      order: () => answers.shift() ?? json({ ref_id: 'R2' }),
    });
    expect(rules.calls).toContain('GET /v1/countries?lang=th-TH');
    await submit();
    const error = (name: string) => $(`.next-error-label[data-next-error-for="${name}"]`).textContent;
    expect([error('first_name'), error('state'), error('month')]).toEqual([
      'กรุณากรอกชื่อ',
      'กรุณาเลือกรัฐ',
      'เลือกเดือนหมดอายุ',
    ]);
    fill(SHIPPING);
    card();
    await submit();
    await flush();
    expect($('[data-next-component="credit-error-text"]').textContent).toBe('ตรวจสอบหมายเลขบัตรแล้วลองอีกครั้ง');
  });

  it('checks the expiry before the card, and shows what payment.js refused', async () => {
    const { fill, card, submit, $, orders } = await mount('olympus/checkout.html');
    fill(SHIPPING);
    await submit();
    expect($('.next-error-label[data-next-error-for="month"]').textContent).toBe('Select an expiry month');
    expect(FakeNextPayment.submitted).toHaveLength(0);
    card();
    FakeNextPayment.fail = 'Card number is invalid';
    await submit();
    await flush();
    expect($('[data-next-component="credit-error-text"]').textContent).toBe('Card number is invalid');
    expect(document.querySelector('[data-next-error-for="month"]')).toBeNull();
    expect(orders()).toHaveLength(0);
  });

  it('keeps the card fields of a page left open for hours, and pays on the press after payment.js refused one', async () => {
    const { fill, card, submit, $, orders } = await mount('olympus/checkout.html');
    const fields = FakeNextPayment.last;
    fill(SHIPPING);
    card();
    const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 3 * 60 * 60 * 1000);
    document.dispatchEvent(new Event('visibilitychange'));
    FakeNextPayment.fail = 'Signature expired';
    await submit();
    await flush();
    expect($('[data-next-component="credit-error-text"]').textContent).toBe('Signature expired');
    FakeNextPayment.fail = undefined;
    await submit();
    await flush();
    await flush();
    now.mockRestore();
    expect(FakeNextPayment.last).toBe(fields);
    expect(FakeNextPayment.submitted).toHaveLength(2);
    expect(orders()).toHaveLength(1);
  });

  it('asks for the security code again, at its field, once the hosted field emptied it', async () => {
    const { fill, card, submit, $, orders } = await mount('olympus/checkout.html');
    const again = 'Enter your security code again';
    const atField = () => document.querySelector('.next-error-label[data-next-error-for="cvv"]')?.textContent;
    fill(SHIPPING);
    card();
    FakeNextPayment.last.onError({ message: 'Session ended', reason: 'timeout' });
    expect(atField()).toBeUndefined();
    FakeNextPayment.last.onError({ message: 'CVV expired after 3 minutes', reason: 'PCI DSS 3.2.3 TTL compliance' });
    expect(atField()).toBe(again);
    const scrolled = vi.fn();
    $('#spreedly-cvv').scrollIntoView = scrolled;
    await submit();
    await flush();
    expect(FakeNextPayment.submitted).toHaveLength(0);
    expect([atField(), $('[data-next-component="credit-error-text"]').textContent]).toEqual([again, again]);
    await new Promise((r) => setTimeout(r, 120));
    expect(scrolled).toHaveBeenCalled();
    FakeNextPayment.last.onFieldStateChange({ field: 'cvv', action: 'input', validCvv: true });
    expect(atField()).toBeUndefined();
    await submit();
    await flush();
    expect(orders()).toHaveLength(1);
  });

  describe('when the hosted field empties the security code', () => {
    const again = 'Enter your security code again';
    const atField = () => document.querySelector('.next-error-label[data-next-error-for="cvv"]')?.textContent;
    const typed = { validNumber: true, validCvv: true, numberLength: 16, cvvLength: 3 };
    const emptied = { validNumber: true, validCvv: false, numberLength: 16, cvvLength: 0 };

    async function typedCard() {
      const page = await mount('olympus/checkout.html');
      page.fill(SHIPPING);
      page.card();
      const fields = FakeNextPayment.last;
      fields.onFieldStateChange({ ...typed, field: 'cvv', action: 'focus' });
      fields.onFieldStateChange({ ...typed, field: 'cvv', action: 'input' });
      fields.onFieldStateChange({ ...typed, field: 'cvv', action: 'blur' });
      return { ...page, fields };
    }

    it('asks for it again at its field as soon as the field reports it empty', async () => {
      const { fields } = await typedCard();
      fields.onFieldStateChange({ ...emptied, field: 'cvv', action: 'input' });
      expect(atField()).toBe(again);
    });

    it('keeps asking when the field reports itself empty after the clear message', async () => {
      const { fields } = await typedCard();
      fields.onError({ message: 'CVV expired after 3 minutes', reason: 'PCI DSS 3.2.3 TTL compliance' });
      fields.onFieldStateChange({ ...emptied, field: 'cvv', action: 'input' });
      expect(atField()).toBe(again);
    });

    it('does not ask again when the shopper deletes it in the field', async () => {
      const { fields } = await typedCard();
      fields.onFieldStateChange({ ...typed, field: 'cvv', action: 'focus' });
      fields.onFieldStateChange({ ...emptied, field: 'cvv', action: 'input' });
      expect(atField()).toBeUndefined();
    });

    it('asks for it again on pay, not “required”, when payment.js refuses a code it reported typed', async () => {
      const { fields, submit, $, orders } = await typedCard();
      FakeNextPayment.refuse = [{ attribute: 'cvv', message: 'Security code is required' }];
      await submit();
      await flush();
      expect([atField(), $('[data-next-component="credit-error-text"]').textContent]).toEqual([again, again]);
      FakeNextPayment.refuse = undefined;
      await submit();
      await flush();
      expect(FakeNextPayment.submitted).toHaveLength(1);
      expect(atField()).toBe(again);
      fields.onFieldStateChange({ ...typed, field: 'cvv', action: 'input' });
      expect(atField()).toBeUndefined();
      await submit();
      await flush();
      expect(orders()).toHaveLength(1);
    });
  });

  it('words what payment.js refused without a message in the page’s translations', async () => {
    const { fill, card, submit, $ } = await mount('olympus/checkout.html', {
      locale: 'th-TH',
      translations: { th: { 'payment.card.number.errors.invalid': 'กรุณากรอกหมายเลขบัตรให้ถูกต้อง' } },
    });
    fill(SHIPPING);
    card();
    FakeNextPayment.refuse = [{ attribute: 'number' }];
    await submit();
    await flush();
    expect($('.next-error-label[data-next-error-for="number"]').textContent).toBe('กรุณากรอกหมายเลขบัตรให้ถูกต้อง');
  });

  it('pays by SEPA under `sepa_debit`, the code the page and the orders API share', async () => {
    const { fill, submit, orders, $ } = await mount('starter/olympus-checkout.html', {
      campaign: {
        available_payment_methods: [
          ...CAMPAIGN.available_payment_methods!,
          { code: 'sepa_debit', label: 'SEPA Direct Debit' },
        ],
      },
    });
    expect($('[data-next-payment-method="sepa_debit"]').classList.contains('next-hidden')).toBe(false);
    const sepa = $('input[name="payment_method"][value="sepa_debit"]');
    sepa.checked = true;
    sepa.dispatchEvent(new Event('change', { bubbles: true }));
    await flush();
    expect($('[data-next-payment-method="sepa_debit"]').classList.contains('next-selected')).toBe(true);
    fill(SHIPPING);
    await submit();
    await flush();
    expect(orders()[0]!.body.payment_detail).toEqual({ payment_method: 'sepa_debit' });
  });

  it('pays by Klarna without touching the card form', async () => {
    const { fill, submit, orders, $ } = await mount('olympus/checkout.html');
    const klarna = $('input[name="payment_method"][value="klarna"]');
    klarna.checked = true;
    klarna.dispatchEvent(new Event('change', { bubbles: true }));
    await flush();
    expect($('[data-next-payment-method="klarna"]').classList.contains('next-selected')).toBe(true);
    fill(SHIPPING);
    await submit();
    await flush();
    expect(FakeNextPayment.submitted).toHaveLength(0);
    expect(orders()[0]!.body.payment_detail).toEqual({ payment_method: 'klarna' });
  });

  it('collects a different billing address in rows cloned from shipping', async () => {
    const { fill, card, submit, orders, $, field } = await mount('olympus/checkout.html');
    const toggle = $('input[name="use_shipping_address"]');
    const section = $('[os-checkout-element="different-billing-address"]');
    expect(section.style.display).toBe('none');
    toggle.checked = false;
    toggle.dispatchEvent(new Event('change', { bubbles: true }));
    await flush();
    expect(section.style.display).toBe('');
    expect(field('billing-fname').id).toBe('billing_shipping_fname');
    fill(SHIPPING);
    fill({ 'billing-fname': 'Ann', 'billing-lname': 'Lee', 'billing-address1': '2 Side St', 'billing-city': 'Reno' });
    fill({ 'billing-province': 'NY', 'billing-postal': '10001' });
    card();
    await submit();
    await flush();
    expect(orders()[0]!.body).toMatchObject({
      billing_same_as_shipping_address: false,
      billing_address: { first_name: 'Ann', line1: '2 Side St', line4: 'Reno', state: 'NY', country: 'US' },
    });
  });

  it('clones v2 fields into billing rows as billing fields', async () => {
    const html = migrate(readFileSync('tests/fixtures/pages/olympus-multi-variant/checkout.html', 'utf8')).html;
    const { $, engine } = await mount('', { html });
    const billing = (key: string) => $(`[data-next-address="billing"] [data-next-field="${key}"]`);
    expect(billing('first_name').getAttribute('name')).toBe('billing_fname');
    expect(document.querySelectorAll('[data-next-field="email"]')).toHaveLength(1);
    expect($<HTMLSelectElement>('#billing_shipping_province').options[0]!.text).not.toBe('Select State');
    billing('first_name').value = 'Ann';
    billing('first_name').dispatchEvent(new Event('input', { bubbles: true }));
    expect(engine.getState().checkout!.fields).toMatchObject({ billing_first_name: 'Ann' });
    expect(engine.getState().checkout!.fields.first_name).toBeUndefined();
  });

  it('pays with PayPal express from the injected button, before the form is filled, like 0.4.x', async () => {
    const { orders, navigate } = await mount('olympus/checkout.html', {
      order: () => json({ ref_id: 'R3', payment_complete_url: 'https://paypal.test/R3' }),
    });
    document.querySelector<HTMLButtonElement>('button[data-next-express-checkout="paypal"]')!.click();
    await flush();
    await flush();
    expect(Object.keys(orders()[0]!.body)).not.toContain('shipping_address');
    expect(navigate).toHaveBeenCalledWith('https://paypal.test/R3');
  });

  it('checks the whole form before a PayPal order chosen in the form, and sends the shopper and address', async () => {
    const { fill, submit, orders, $, field, navigate } = await mount('olympus/checkout.html', {
      order: () => json({ ref_id: 'R4', payment_complete_url: 'https://paypal.test/R4' }),
    });
    const paypal = $('input[name="payment_method"][value="paypal"]');
    paypal.checked = true;
    paypal.dispatchEvent(new Event('change', { bubbles: true }));
    await flush();
    fill({ email: 'jane@example.com', fname: 'Jane', lname: 'Doe' });
    await submit();
    expect(orders()).toHaveLength(0);
    expect(field('address1').classList).toContain('next-error-field');
    fill(SHIPPING);
    await submit();
    await flush();
    expect(orders()[0]!.body).toMatchObject({
      payment_detail: { payment_method: 'paypal' },
      user: { email: 'jane@example.com', first_name: 'Jane' },
      shipping_address: { line1: '1 Main St', line4: 'Austin', state: 'CA', postcode: '90210' },
      billing_same_as_shipping_address: true,
    });
    expect(navigate).toHaveBeenCalledWith('https://paypal.test/R4');
  });

  it('applies nextConfig.paymentConfig.expressCheckout checks to a wallet picked in the form, never to an express button, like 0.4.x', async () => {
    const click = async () => {
      document.querySelector<HTMLButtonElement>('button[data-next-express-checkout="paypal"]')!.click();
      await flush();
      await flush();
    };
    const config = (expressCheckout: object) =>
      ((window as unknown as { nextConfig: unknown }).nextConfig = { paymentConfig: { expressCheckout } });
    const pickPaypal = (page: Awaited<ReturnType<typeof mount>>) => {
      const radio = page.$('input[name="payment_method"][value="paypal"]');
      radio.checked = true;
      radio.dispatchEvent(new Event('change', { bubbles: true }));
    };

    config({ requireValidation: true, requiredFields: ['email', 'fname', 'lname'] });
    const button = await mount('olympus/checkout.html');
    await click();
    expect(button.orders()).toHaveLength(1);
    expect(Object.keys(button.orders()[0]!.body)).not.toContain('user');

    const listed = await mount('olympus/checkout.html');
    pickPaypal(listed);
    listed.fill({ fname: 'Jane', lname: 'Doe' });
    await listed.submit();
    expect(listed.orders()).toHaveLength(0);
    expect(listed.field('email').classList).toContain('next-error-field');
    expect(listed.field('address1').classList).not.toContain('next-error-field');
    listed.type('email', 'jane@example.com');
    await listed.submit();
    expect(listed.orders()[0]!.body.user).toMatchObject({ email: 'jane@example.com' });

    config({ requireValidation: true });
    const whole = await mount('olympus/checkout.html');
    pickPaypal(whole);
    whole.fill({ email: 'jane@example.com', fname: 'Jane', lname: 'Doe' });
    await whole.submit();
    expect(whole.orders()).toHaveLength(0);
    expect(whole.field('address1').classList).toContain('next-error-field');

    config({ requireValidation: false });
    const off = await mount('olympus/checkout.html');
    pickPaypal(off);
    await off.submit();
    expect(off.orders()).toHaveLength(1);
  });

  it('shows only the methods nextConfig.paymentConfig lists, and checks what a wallet’s validate asks', async () => {
    const config = (paymentConfig: object) =>
      ((window as unknown as { nextConfig: unknown }).nextConfig = { paymentConfig });
    const hidden = (page: Awaited<ReturnType<typeof mount>>, method: string) =>
      page.$(`[data-next-payment-method="${method}"]`).classList.contains('next-hidden');
    const pickPaypal = (page: Awaited<ReturnType<typeof mount>>) => {
      const radio = page.$('input[name="payment_method"][value="paypal"]');
      radio.checked = true;
      radio.dispatchEvent(new Event('change', { bubbles: true }));
    };

    config({
      paymentMethods: { card_token: {}, paypal: { validate: ['email'] } },
      expressPaymentMethods: { paypal: {} },
    });
    const listed = await mount('olympus/checkout.html');
    const buttons = [...document.querySelectorAll('button[data-next-express-checkout]')];
    expect(buttons.map((b) => b.getAttribute('data-next-express-checkout'))).toEqual(['paypal']);
    expect([hidden(listed, 'credit'), hidden(listed, 'paypal'), hidden(listed, 'klarna')]).toEqual([
      false,
      false,
      true,
    ]);
    pickPaypal(listed);
    await listed.submit();
    expect(listed.orders()).toHaveLength(0);
    expect(listed.field('email').classList).toContain('next-error-field');
    expect(listed.field('address1').classList).not.toContain('next-error-field');
    listed.type('email', 'jane@example.com');
    await listed.submit();
    expect(listed.orders()).toHaveLength(1);

    document.body.innerHTML = '';
    config({
      paymentMethods: { paypal: { validate: 'none' } },
      expressPaymentMethods: {},
      expressCheckout: { requireValidation: true },
    });
    const none = await mount('olympus/checkout.html');
    expect(none.$('[data-next-express-checkout="container"]').style.display).toBe('none');
    expect([hidden(none, 'credit'), hidden(none, 'paypal')]).toEqual([true, false]);
    await none.submit();
    expect(none.orders()[0]!.body.payment_detail).toEqual({ payment_method: 'paypal' });
  });

  it('draws an express button for each method the campaign offers, by name when the SDK has no logo for it', async () => {
    const page = await mount('olympus/checkout.html', {
      campaign: {
        available_express_payment_methods: [
          ...CAMPAIGN.available_express_payment_methods!,
          { code: 'link', label: 'Link' },
          { code: 'acme_pay', label: 'Acme Pay' },
        ],
      },
    });
    const buttons = [...document.querySelectorAll<HTMLButtonElement>('button[data-next-express-checkout]')];
    expect(buttons.map((b) => b.getAttribute('data-next-express-checkout'))).toEqual([
      'paypal',
      'apple_pay',
      'link',
      'acme_pay',
    ]);
    expect(buttons.slice(0, 3).map((b) => b.querySelector('img')?.getAttribute('src'))).toEqual(
      ['paypal', 'apple_pay', 'link'].map(
        (code) => `https://i18n-rules.nextcommerce.com/v1/payment-express/${code}.svg`,
      ),
    );
    expect(buttons[0]!.querySelector('img')?.alt).toBe('PayPal');
    buttons[0]!.querySelector('img')!.dispatchEvent(new Event('error'));
    expect(buttons[0]!.querySelector('img')).toBeNull();
    expect(buttons[0]!.querySelector('.payment-btn__label')?.textContent).toBe('PayPal');
    expect(buttons[2]!.classList).toContain('cc-link');
    expect(buttons[3]!.querySelector('.payment-btn__label')?.textContent).toBe('Acme Pay');
    buttons[3]!.click();
    await flush();
    await flush();
    expect(page.orders()[0]!.body.payment_detail).toMatchObject({ payment_method: 'acme_pay' });
  });

  it('draws every express button when the debug panel asks, and sends an order only for the ones the campaign offers', async () => {
    const ask = () =>
      new StorageAdapter({ prefix: 'next', version: 1, backends: [sessionStorage] }).set('debug', {
        panel: { allPayments: true },
      });
    const drawn = () =>
      [...document.querySelectorAll<HTMLButtonElement>('button[data-next-express-checkout]')].map((b) =>
        b.getAttribute('data-next-express-checkout'),
      );

    ask();
    await mount('olympus/checkout.html');
    expect(drawn()).toEqual(['paypal', 'apple_pay']);

    ask();
    const page = await mount('olympus/checkout.html', { debug: true });
    expect(drawn()).toEqual(['apple_pay', 'google_pay', 'link', 'paypal', 'shop_pay']);

    document.querySelector<HTMLButtonElement>('button[data-next-express-checkout="shop_pay"]')!.click();
    await flush();
    await flush();
    expect(page.orders()).toHaveLength(0);

    document.querySelector<HTMLButtonElement>('button[data-next-express-checkout="paypal"]')!.click();
    await flush();
    await flush();
    expect(page.orders()[0]!.body.payment_detail).toMatchObject({ payment_method: 'paypal' });
  });

  it('applies the same checks to Shop Pay picked in the form, as 0.4.x did', async () => {
    (window as unknown as { nextConfig: unknown }).nextConfig = {
      paymentConfig: { expressCheckout: { requireValidation: true, requiredFields: ['email'] } },
    };
    const page = await mount('olympus/checkout.html', {
      campaign: {
        available_payment_methods: [...CAMPAIGN.available_payment_methods!, { code: 'shop_pay', label: 'Shop Pay' }],
      },
      markup: (body) =>
        body
          .querySelector('input[name="payment_method"][value="paypal"]')!
          .insertAdjacentHTML('afterend', '<input type="radio" name="payment_method" value="shop_pay">'),
    });
    const radio = page.$('input[name="payment_method"][value="shop_pay"]');
    radio.checked = true;
    radio.dispatchEvent(new Event('change', { bubbles: true }));
    page.type('email', 'jane@example.com');
    await page.submit();
    expect(page.orders()).toHaveLength(1);
    expect(page.orders()[0]!.body.payment_detail).toMatchObject({ payment_method: 'shop_pay' });
  });

  it('keeps the states and express order nextConfig.addressConfig and paymentConfig ask for, like 0.4.x', async () => {
    (window as unknown as { nextConfig: unknown }).nextConfig = {
      addressConfig: { dontShowStates: ['NY'] },
      paymentConfig: { expressCheckout: { methodOrder: ['apple_pay', 'paypal'] } },
    };
    const { $ } = await mount('olympus/checkout.html');
    expect([...$<HTMLSelectElement>('[data-next-checkout-field="province"]').options].map((o) => o.value)).toEqual([
      '',
      'CA',
    ]);
    const express = [...document.querySelectorAll('[data-next-express-checkout="buttons"] button')];
    expect(express.map((b) => b.getAttribute('data-next-express-checkout'))).toEqual(['apple_pay', 'paypal']);
  });

  it('suggests addresses from the NextCommerce lookup and fills the address, like 0.4.x', async () => {
    (window as unknown as { nextConfig: unknown }).nextConfig = { addressConfig: { enableAutocomplete: true } };
    const { field, api, engine } = await mount('olympus/checkout.html');
    const input = field('address1');
    input.focus();
    input.value = '1 Main';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 350));
    const lookup = api.calls.find((c) => c.url.includes('/addresses/autocomplete/'))!;
    expect(new URL(lookup.url).searchParams.toString()).toBe('query_text=1+Main&country=US');
    const items = [...document.querySelectorAll<HTMLElement>('.pac-container-nextcommerce .pac-item-nextcommerce')];
    expect(items.map((i) => i.textContent)).toEqual(['1 Main St, Austin, TX 73301, USA']);
    expect(items[0]!.querySelector('b')!.textContent).toBe('1');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    expect(input.value).toBe('1 Main St, Austin, TX 73301, USA');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(input.value).toBe('1 Main');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'n' }));
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 350));
    document.querySelector<HTMLElement>('.pac-item-nextcommerce')!.click();
    await new Promise((r) => setTimeout(r, 350));
    expect([field('address1').value, field('city').value, field('postal').value, field('province').value]).toEqual([
      '1 Main St',
      'Austin',
      '73301',
      'NY',
    ]);
    expect(engine.getState().checkout!.fields).toMatchObject({ line1: '1 Main St', city: 'Austin', state: 'NY' });
    delete (window as unknown as { nextConfig?: unknown }).nextConfig;
  });

  it('writes the error box from text keys, and its field names as the country calls them', async () => {
    const hide = (body: HTMLElement) =>
      body.querySelector<HTMLElement>('[data-next-checkout-field="postal"]')!.style.setProperty('display', 'none');
    const english = await mount('olympus/checkout.html', { markup: hide });
    await english.submit();
    expect(english.$('[data-next-component="credit-error-text"]').textContent).toBe(
      'Please check the following fields: City, State, ZIP Code',
    );
    const translated = await mount('olympus/checkout.html', {
      markup: hide,
      translations: { en: { 'order.errors.hidden_fields': 'Verifique: {{fields}}' } },
    });
    await translated.submit();
    expect(translated.$('[data-next-component="credit-error-text"]').textContent).toBe(
      'Verifique: City, State, ZIP Code',
    );
  });

  it('titles the address suggestions in English, or with the text of checkout.address_suggestions.title', async () => {
    (window as unknown as { nextConfig: unknown }).nextConfig = { addressConfig: { enableAutocomplete: true } };
    const suggest = async (options?: Parameters<typeof mount>[1]) => {
      const { field } = await mount('olympus/checkout.html', options);
      const input = field('address1');
      input.focus();
      input.value = '1 Main';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 350));
      const box = document.querySelector<HTMLElement>('.pac-container-nextcommerce')!;
      const shown = {
        title: box.style.getPropertyValue('--next-suggestions-title'),
        close: box.querySelector('button')!.getAttribute('aria-label'),
      };
      input.blur();
      return shown;
    };
    expect(await suggest()).toEqual({ title: '"Suggestions"', close: 'Close suggestions' });
    const translations = {
      en: { 'checkout.address_suggestions.title': 'Sugestões "aqui"', 'checkout.address_suggestions.close': 'Fechar' },
    };
    expect(await suggest({ translations })).toEqual({ title: '"Sugestões \\"aqui\\""', close: 'Fechar' });
    delete (window as unknown as { nextConfig?: unknown }).nextConfig;
  });

  it('keeps the address suggestions closed when the field is left before they arrive, and shows them on return', async () => {
    (window as unknown as { nextConfig: unknown }).nextConfig = { addressConfig: { enableAutocomplete: true } };
    const { field, api } = await mount('olympus/checkout.html');
    const input = field('address1');
    const lookups = () => api.calls.filter((c) => c.url.includes('/addresses/autocomplete/'));
    const open = () =>
      [...document.querySelectorAll<HTMLElement>('.pac-container-nextcommerce')].filter(
        (box) => box.style.display === 'block',
      );
    input.focus();
    input.value = '1 Main';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    field('city').focus();
    await new Promise((r) => setTimeout(r, 350));
    expect(lookups()).toHaveLength(0);
    expect(open()).toHaveLength(0);
    input.focus();
    await new Promise((r) => setTimeout(r, 50));
    expect(lookups()).toHaveLength(1);
    expect(open()).toHaveLength(1);
    delete (window as unknown as { nextConfig?: unknown }).nextConfig;
  });

  it('floats each label above its field once the field has a value', async () => {
    const { type, field, engine } = await mount('olympus/checkout.html');
    const label = (name: string) => field(name).closest('.form-group')!.querySelector('label.label-checkout')!;
    expect(label('email').classList).not.toContain('has-value');
    type('email', 'jane@example.com');
    expect(label('email').classList).toContain('has-value');
    expect(field('email').style.paddingTop).toBe('14px');
    type('email', '');
    expect(label('email').classList).not.toContain('has-value');
    engine.checkout!.setField('city', 'Austin');
    await flush();
    expect(field('city').value).toBe('Austin');
    expect(label('city').classList).toContain('has-value');
    engine.checkout!.setField('state', 'NY');
    await flush();
    expect(field('province').value).toBe('NY');
    expect(label('province').classList).toContain('has-value');
  });

  it('floats a placeholder-style label while its field has focus', async () => {
    document.body.innerHTML = `<form><div class="form-group"><div class="form-input">
      <label class="label-checkout label-checkout--floating">Email</label>
      <input data-next-checkout-field="email" data-label-behavior="placeholder" placeholder="Email*">
    </div></div></form>`;
    const { bindLabels } = await import('../../src/checkout/form/labels');
    bindLabels(document.querySelector('form')!);
    const input = document.querySelector('input')!;
    const label = document.querySelector('label')!;
    input.focus();
    input.dispatchEvent(new Event('focus'));
    expect([...label.classList]).toEqual(expect.arrayContaining(['has-value', 'is-focused']));
    expect(input.placeholder).toBe('');
    input.blur();
    input.dispatchEvent(new Event('blur'));
    expect(label.classList).not.toContain('has-value');
    expect(input.placeholder).toBe('Email*');
  });

  it('floats the label of a field autofill filled without an event, for the first 30 seconds', async () => {
    vi.useFakeTimers();
    document.body.innerHTML = `<form><div class="form-group"><div class="form-input">
      <label class="label-checkout">Email</label><input data-next-checkout-field="email">
    </div></div><div class="form-group"><div class="form-input">
      <label class="label-checkout">City</label><input data-next-checkout-field="city">
    </div></div></form>`;
    const { bindLabels } = await import('../../src/checkout/form/labels');
    bindLabels(document.querySelector('form')!);
    const [email, city] = [...document.querySelectorAll('input')];
    const [emailLabel, cityLabel] = [...document.querySelectorAll('label')];
    email!.value = 'jane@example.com';
    vi.advanceTimersByTime(500);
    expect(emailLabel!.classList).toContain('has-value');
    vi.advanceTimersByTime(30_000);
    city!.value = 'Austin';
    vi.advanceTimersByTime(500);
    expect(cityLabel!.classList).not.toContain('has-value');
    vi.useRealTimers();
  });

  describe('Apple Pay on the page', () => {
    const native = () => document.querySelector<HTMLElement>('[data-next-express-native="apple_pay"]')!;
    const redirect = () => document.querySelector<HTMLButtonElement>('button[data-next-express-checkout="apple_pay"]')!;
    const withApplePay = () => ((window as unknown as { NextApplePay: unknown }).NextApplePay = FakeNextApplePay);

    it('opens the payment sheet with the cart’s prices and pays the order without leaving for the gateway', async () => {
      withApplePay();
      const { orders, navigate, api } = await mount('olympus/checkout.html');
      const button = FakeNextApplePay.last!;
      expect(native().style.display).toBe('');
      expect(native().firstElementChild).not.toBeNull();
      expect(redirect().style.display).toBe('none');

      expect(await button.onClick()).toEqual(SHEET);
      const sheet = api.calls.find((c) => c.url.endsWith('/orders/payment-sheet/'))!.body;
      button.onAuthorized(AUTHORIZED);
      await flush();
      await flush();
      expect(orders()[0]!.body).toMatchObject({
        ...sheet,
        user: { email: 'jane@example.com' },
        shipping_address: AUTHORIZED.shipping_address,
        payment_detail: { payment_method: 'apple_pay', ...AUTHORIZED.payment_details },
      });
      expect(button.completed).toEqual([{ success: true }]);
      await flush();
      expect(navigate).toHaveBeenCalledWith(expect.stringContaining('ref_id=R1'));
    });

    it('places one order when the sheet reports its approval twice', async () => {
      withApplePay();
      const { orders } = await mount('olympus/checkout.html');
      const button = FakeNextApplePay.last!;
      await button.onClick();
      button.onAuthorized(AUTHORIZED);
      button.onAuthorized(AUTHORIZED);
      await flush();
      await flush();
      expect(orders()).toHaveLength(1);
      expect(button.completed).toEqual([{ success: true }]);
    });

    it('shows it is loading from the press until the sheet closes or fails, and takes no second press until then', async () => {
      withApplePay();
      let priced = (_: Response) => {};
      const { api } = await mount('olympus/checkout.html', {
        sheet: () => new Promise<Response>((done) => (priced = done)),
      });
      expect(redirect().classList).not.toContain('next-loading');
      const button = FakeNextApplePay.last!;
      const first = button.onClick();
      const second = button.onClick();
      await flush();
      expect(native().classList).toContain('next-loading');
      expect(native().style.pointerEvents).toBe('none');
      expect(api.calls.filter((c) => c.url.endsWith('/orders/payment-sheet/'))).toHaveLength(1);
      priced(json(SHEET));
      expect(await second).toEqual(await first);
      const loading = () => [native().classList.contains('next-loading'), native().style.pointerEvents];
      const press = async () => {
        const request = button.onClick();
        await flush();
        priced(json(SHEET));
        await request;
      };
      expect(loading()).toEqual([true, 'none']);
      button.onCancel();
      expect(loading()).toEqual([false, '']);

      await press();
      expect(loading()).toEqual([true, 'none']);
      button.onError({ message: 'Declined' });
      expect(loading()).toEqual([false, '']);

      await press();
      button.onAuthorized(AUTHORIZED);
      expect(loading()).toEqual([true, 'none']);
      await flush();
      await flush();
      await flush();
      expect(button.completed).toEqual([{ success: true }]);
      expect(native().classList).not.toContain('next-loading');
    });

    it('takes no press until the sheet is priced, so the press itself waits for nothing', async () => {
      withApplePay();
      let priced = (_: Response) => {};
      const { api } = await mount('olympus/checkout.html', {
        sheet: () => new Promise<Response>((done) => (priced = done)),
      });
      const loading = () => [native().classList.contains('next-loading'), native().style.pointerEvents];
      const sheets = () => api.calls.filter((c) => c.url.endsWith('/orders/payment-sheet/'));
      await flush();
      expect(sheets()).toHaveLength(1);
      expect(loading()).toEqual([true, 'none']);

      priced(json(SHEET));
      await flush();
      await flush();
      expect(loading()).toEqual([false, '']);

      expect(await FakeNextApplePay.last!.onClick()).toEqual(SHEET);
      expect(sheets()).toHaveLength(1);
    });

    it('takes a press again when the sheet could not be priced ahead of it, with no error shown', async () => {
      withApplePay();
      const { $ } = await mount('olympus/checkout.html', { sheet: () => json({}, 500) });
      await flush();
      await flush();
      expect([native().classList.contains('next-loading'), native().style.pointerEvents]).toEqual([false, '']);
      expect(native().style.display).toBe('');
      expect($('[data-next-component="express-error"]').style.display).not.toBe('flex');
    });

    it('keeps the shopper on the checkout with the reason when the order is refused', async () => {
      withApplePay();
      const { navigate, $ } = await mount('olympus/checkout.html', {
        order: () => json({ payment_details: 'Card declined', payment_response_code: '05' }, 400),
      });
      const button = FakeNextApplePay.last!;
      await button.onClick();
      button.onAuthorized(AUTHORIZED);
      await flush();
      await flush();
      await flush();
      expect(button.completed).toEqual([{ success: false }]);
      expect(navigate).not.toHaveBeenCalled();
      expect($('[data-next-component="express-error"]').style.display).toBe('flex');
      expect($('[data-next-component="credit-error"]').style.display).toBe('none');
    });

    it('says so next to the express buttons when the sheet cannot be priced, and pays at the gateway from then on', async () => {
      withApplePay();
      const { $, orders } = await mount('olympus/checkout.html', { sheet: () => json({}, 500) });
      expect(await FakeNextApplePay.last!.onClick()).toEqual({});
      expect(native().classList).not.toContain('next-loading');
      expect(native().style.display).toBe('none');
      expect(redirect().style.display).toBe('');
      FakeNextApplePay.last!.onError({ success: false, errors: { lines: ['This field is required.'] } });
      await flush();
      expect($('[data-next-component="express-error"]').style.display).toBe('flex');
      expect(orders()).toHaveLength(0);
    });

    it('keeps the button that pays at the gateway where the device or payment.js has no Apple Pay sheet', async () => {
      const { engine } = await mount('olympus/checkout.html');
      expect(FakeNextApplePay.last).toBeUndefined();
      expect(redirect().style.display).toBe('');
      expect(engine.log.entries().map((entry) => entry.message)).toContain('payment.js has no NextApplePay');

      document.body.innerHTML = '';
      withApplePay();
      FakeNextApplePay.canPay = false;
      const timers = vi.spyOn(globalThis, 'setTimeout');
      const { orders, navigate } = await mount('olympus/checkout.html', {
        order: () => json({ ref_id: 'R5', payment_complete_url: 'https://pay.test/R5' }),
      });
      expect(native().style.display).toBe('none');
      expect(redirect().classList).toContain('next-loading');
      redirect().click();
      await flush();
      expect(orders()).toHaveLength(0);
      (timers.mock.calls.find(([, wait]) => wait === 3000)![0] as () => void)();
      timers.mockRestore();
      expect(redirect().classList).not.toContain('next-loading');
      redirect().click();
      await flush();
      await flush();
      expect(orders()[0]!.body.payment_detail).toEqual({ payment_method: 'apple_pay' });
      expect(navigate).toHaveBeenCalledWith('https://pay.test/R5');
    });

    it('keeps the button that pays at the gateway, and logs why, when payment.js cannot draw its button', async () => {
      (window as unknown as { NextApplePay: unknown }).NextApplePay = class {
        constructor() {
          throw new Error('unknown buttonType');
        }
      };
      const { engine } = await mount('olympus/checkout.html');
      expect(redirect().style.display).toBe('');
      expect(native().style.display).toBe('none');
      expect(engine.log.entries().filter((entry) => entry.level === 'warn')).toMatchObject([
        { message: 'NextApplePay did not load', data: 'Error: unknown buttonType' },
      ]);
    });

    it.each([
      ['says its sheet cannot open on this page', { native: false }],
      ['does not say where its sheet opens', {}],
    ])('pays at the gateway, without payment.js’s button, when the campaign %s', async (_, flag) => {
      withApplePay();
      const { orders, navigate } = await mount('olympus/checkout.html', {
        campaign: { available_express_payment_methods: [{ code: 'apple_pay', label: 'Apple Pay', ...flag }] },
        order: () => json({ ref_id: 'R6', payment_complete_url: 'https://pay.test/R6' }),
      });
      expect(FakeNextApplePay.last).toBeUndefined();
      expect(document.querySelector('[data-next-express-native]')).toBeNull();
      expect(redirect().style.display).toBe('');
      expect(redirect().classList).not.toContain('next-loading');
      redirect().click();
      await flush();
      await flush();
      expect(orders()[0]!.body.payment_detail).toEqual({ payment_method: 'apple_pay' });
      expect(navigate).toHaveBeenCalledWith('https://pay.test/R6');
    });

    it('pays at the gateway when the page sets flow: redirect, and gives a native button the page’s options', async () => {
      const config = (apple_pay: object) =>
        ((window as unknown as { nextConfig: unknown }).nextConfig = {
          paymentConfig: { expressPaymentMethods: { apple_pay } },
        });
      withApplePay();
      config({ flow: 'redirect' });
      await mount('olympus/checkout.html');
      expect(FakeNextApplePay.last).toBeUndefined();
      expect(document.querySelector('[data-next-express-native]')).toBeNull();
      expect(redirect().style.display).toBe('');

      document.body.innerHTML = '';
      config({ button: { buttonColor: 'white' } });
      await mount('olympus/checkout.html');
      expect(FakeNextApplePay.last!.config).toMatchObject({ options: { buttonType: 'plain', buttonColor: 'white' } });
      expect(native().style.display).toBe('');
    });
  });

  it('shows an express failure next to the express buttons', async () => {
    const { type, $ } = await mount('olympus/checkout.html', {
      order: () => json({ message: 'PayPal is unavailable' }, 400),
    });
    type('email', 'jane@example.com');
    type('fname', 'Jane');
    type('lname', 'Doe');
    document.querySelector<HTMLButtonElement>('button[data-next-express-checkout="paypal"]')!.click();
    await flush();
    await flush();
    const express = $('[data-next-component="express-error"]');
    expect(express.style.display).toBe('flex');
    expect(express.textContent).toContain('PayPal is unavailable. Please try a different payment method.');
    expect($('[data-next-component="credit-error"]').style.display).toBe('none');
  });

  it('words an order the API refused by its field, for an express order and a card order', async () => {
    const refuse = () => json({ lines: ['Don’t have enough stock for Red Light Therapy'] }, 400);
    const item = 'An item in your order isn’t available right now. Please contact support.';
    const express = await mount('olympus/checkout.html', { order: refuse });
    express.type('email', 'jane@example.com');
    express.type('fname', 'Jane');
    express.type('lname', 'Doe');
    document.querySelector<HTMLButtonElement>('button[data-next-express-checkout="paypal"]')!.click();
    await flush();
    await flush();
    expect(express.$('[data-next-component="express-error"]').style.display).toBe('flex');
    expect(express.$('[data-next-component="express-error-text"]').textContent).toBe(item);

    sessionStorage.clear();
    const card = await mount('olympus/checkout.html', { order: refuse });
    card.fill(SHIPPING);
    card.card();
    await card.submit();
    await flush();
    expect(card.$('[data-next-component="credit-error-text"]').textContent).toBe(item);
    expect(card.engine.log.entries().map((entry) => entry.message)).toContain(
      'order.create failed (rejected): POST /api/v1/orders/ → 400: lines: Don’t have enough stock for Red Light Therapy',
    );
  });

  it('words a refused order in the page’s translations, and one without a text of its own as the general one', async () => {
    const answers = [json({ lines: ['Out of stock'] }, 400), json({ non_field_errors: ['Try later'] }, 400)];
    const { fill, card, submit, $ } = await mount('olympus/checkout.html', {
      order: () => answers.shift()!,
      locale: 'th-TH',
      translations: {
        th: {
          'order.errors.lines': 'สินค้าในคำสั่งซื้อไม่พร้อมจำหน่าย',
          'order.errors.generic': 'ไม่สามารถสั่งซื้อได้',
        },
      },
    });
    fill(SHIPPING);
    card();
    await submit();
    await flush();
    expect($('[data-next-component="credit-error-text"]').textContent).toBe('สินค้าในคำสั่งซื้อไม่พร้อมจำหน่าย');
    await submit();
    await flush();
    expect($('[data-next-component="credit-error-text"]').textContent).toBe('ไม่สามารถสั่งซื้อได้');
  });

  it('puts the phone in E.164 on its field for page forwarders while the number checks out', async () => {
    const { type, field } = await mount('olympus/checkout.html');
    type('phone', '(415) 555-2671');
    await flush();
    expect(field('phone').getAttribute('data-next-phone-e164')).toBe('+14155552671');
    field('phone').value = '(415) 555-26';
    field('phone').dispatchEvent(new Event('input', { bubbles: true }));
    await flush();
    expect(field('phone').hasAttribute('data-next-phone-e164')).toBe(false);
  });

  it("shows the phone's flag from i18n-rules inside the field and keeps the page's placeholder", async () => {
    const { field } = await mount('olympus/checkout.html');
    const phone = field('phone');
    const flag = phone.previousElementSibling as HTMLImageElement;
    expect(flag.className).toBe('next-phone-flag');
    expect(flag.getAttribute('aria-hidden')).toBe('true');
    expect(flag.src).toBe('https://i18n-rules.nextcommerce.com/v1/flags/us.svg');
    expect(flag.hidden).toBe(false);
    expect(phone.getAttribute('data-next-phone-country')).toBe('US');
    expect(phone.classList).toContain('next-phone-input');
    expect(phone.parentElement!.classList).toContain('next-phone-field');
    expect(phone.style.paddingRight).toBe('44px');
    expect(phone.placeholder).toBe('201-555-0123');
  });

  it("masks the number in its country's format as it is typed, keeping the caret after the same digit", async () => {
    const { field } = await mount('olympus/checkout.html');
    const phone = field('phone');
    phone.focus();
    const typeText = (value: string, caret = value.length) => {
      phone.value = value;
      phone.setSelectionRange(caret, caret);
      phone.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
    };
    typeText('415555');
    expect(phone.value).toBe('(415) 555');
    expect(phone.selectionStart).toBe(9);
    typeText('(415) 5558', 4);
    expect(phone.value).toBe('(415) 555-8');
    expect(phone.selectionStart).toBe(4);
    typeText('๐๘๑');
    expect(phone.value).toBe('(081');
  });

  it('reads the number after a pause in typing, and on leaving writes it the way its country does', async () => {
    const { field } = await mount('olympus/checkout.html');
    const phone = field('phone');
    const flag = phone.previousElementSibling as HTMLImageElement;
    phone.focus();
    phone.value = '+66812345678';
    phone.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
    await new Promise((done) => setTimeout(done, 450));
    expect(phone.getAttribute('data-next-phone-e164')).toBe('+66812345678');
    expect(phone.getAttribute('data-next-phone-country')).toBe('TH');
    expect(flag.src).toBe('https://i18n-rules.nextcommerce.com/v1/flags/th.svg');
    expect(phone.value).toBe('+66812345678');
    phone.blur();
    await flush();
    await flush();
    expect(phone.value).toBe('+66 81 234 5678');
    expect(phone.getAttribute('data-next-phone-e164')).toBe('+66812345678');
  });

  it("shows the service's message under the phone once the shopper leaves it", async () => {
    const { field, type } = await mount('olympus/checkout.html');
    type('phone', '2015550123');
    await flush();
    await flush();
    expect(field('phone').value).toBe('(201) 555-0123');
    expect(field('phone').closest('.form-group')!.textContent).toContain(
      'Enter a valid phone number, like (201) 555-0123',
    );
  });

  it("relabels the page's postcode, state and city for the country, keeping its required marker", async () => {
    const { field, type } = await mount('olympus/checkout.html');
    const postal = field('postal');
    const city = field('city');
    expect(postal.labels![0]!.textContent).toBe('ZIP Code');
    expect(postal.placeholder).toBe('ZIP Code*');
    expect(postal.getAttribute('maxlength')).toBe('64');
    expect(postal.getAttribute('inputmode')).toBe('numeric');
    expect(postal.getAttribute('autocapitalize')).toBe('characters');
    expect((field('province') as unknown as HTMLSelectElement).options[0]!.text).toBe('Choose…');
    type('country', 'GB');
    await flush();
    expect(postal.labels![0]!.textContent).toBe('Postcode');
    expect(postal.placeholder).toBe('Postcode*');
    expect(postal.hasAttribute('inputmode')).toBe(false);
    expect(city.labels![0]!.textContent).toBe('Town/City');
    expect(city.placeholder).toBe('Town/City*');
    expect(field('province').closest<HTMLElement>('.form-group')!.style.display).toBe('none');
  });

  it("writes the postcode in its country's mask as it is typed", async () => {
    const { field, type } = await mount('olympus/checkout.html', {
      countries: [
        { code: 'US', label: 'United States' },
        { code: 'CA', label: 'Canada' },
      ],
    });
    type('country', 'CA');
    await flush();
    const postal = field('postal');
    postal.focus();
    postal.value = 'k1a0b1';
    postal.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
    expect(postal.value).toBe('K1A 0B1');
  });

  it('turns the state select into a text field where the country asks for a typed region, and hides the postcode it lacks', async () => {
    const { field, type, fill, card, submit, orders } = await mount('olympus/checkout.html', {
      countries: [
        { code: 'US', label: 'United States' },
        { code: 'HK', label: 'Hong Kong' },
      ],
    });
    const select = field('province');
    fill({ ...SHIPPING, country: 'HK' });
    await flush();
    const region = field('province');
    expect(region).toBeInstanceOf(HTMLInputElement);
    expect(region.id).toBe(select.id);
    expect(region.labels![0]!.textContent).toBe('Region');
    expect(field('postal').closest<HTMLElement>('.form-group')!.style.display).toBe('none');
    type('country', 'US');
    await flush();
    expect(field('province')).toBe(select);
    type('country', 'HK');
    await flush();
    type('province', 'Kowloon City');
    card();
    await submit();
    await flush();
    expect(orders()[0]!.body.shipping_address).toMatchObject({ country: 'HK', state: 'Kowloon City' });
    expect(orders()[0]!.body.shipping_address).not.toHaveProperty('postcode');
  });

  it('hides the city a Singapore address has none of, and places the order without it', async () => {
    const { field, fill, card, submit, orders } = await mount('olympus/checkout.html', {
      countries: [
        { code: 'US', label: 'United States' },
        { code: 'SG', label: 'Singapore' },
      ],
    });
    fill({ ...SHIPPING, country: 'SG', city: '', postal: '018956' });
    await flush();
    expect(field('city').closest<HTMLElement>('.form-group')!.style.display).toBe('none');
    card();
    await submit();
    await flush();
    expect(orders()[0]!.body.shipping_address).toMatchObject({ country: 'SG', postcode: '018956' });
  });

  it('reads data-next-lead however it is written, and 0.4.x data-trigger-on and data-auto-create', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const on = (attrs: Record<string, string>) => (body: HTMLElement) =>
      Object.entries(attrs).forEach(([k, v]) => body.querySelector('form[data-next-checkout]')!.setAttribute(k, v));
    const carts = async (attrs: Record<string, string>) => {
      sessionStorage.clear();
      const { fill, api } = await mount('olympus/checkout.html', { markup: on(attrs) });
      fill({ email: 'jane@example.com', fname: 'Jane', lname: 'Doe' });
      await flush();
      return api.calls.filter((c) => c.url.endsWith('/carts/')).length;
    };
    expect(await carts({})).toBe(1);
    expect(await carts({ 'data-next-lead': 'off' })).toBe(0);
    expect(await carts({ 'data-next-lead': 'Phone + Email' })).toBe(0);
    expect(await carts({ 'data-next-lead': 'mail' })).toBe(1);
    expect(await carts({ 'data-trigger-on': 'manual' })).toBe(0);
    expect(await carts({ 'data-auto-create': 'false' })).toBe(0);
    expect(await carts({ 'data-next-lead': 'email', 'data-trigger-on': 'manual' })).toBe(1);
    expect(await carts({ 'data-trigger-on': 'soon', 'data-prospect-config': '{}' })).toBe(1);
    expect(warn.mock.calls.map(([m]) => m)).toEqual([
      '[next] data-next-lead="mail" is not email, phone, email+phone or off; using email',
      '[next] data-prospect-config on the checkout form is no longer read; set data-next-lead instead',
      '[next] data-trigger-on="soon" is not one of emailEntry, phoneEntry, emailAndPhone, manual, formStart',
    ]);
  }, 20_000);

  it('tells page scripts about the prospect cart, once', async () => {
    const { fill, form } = await mount('olympus/checkout.html');
    const created = vi.fn();
    form.addEventListener('next:prospect-cart-created', (e) => created((e as CustomEvent).detail));
    fill({ email: 'jane@example.com', fname: 'Jane', lname: 'Doe' });
    await flush();
    fill({ lname: 'Does' });
    await flush();
    expect(created).toHaveBeenCalledTimes(1);
    expect(created.mock.calls[0]![0].prospectCart).toMatchObject({
      prospect_id: 'https://shop.test/c/7',
      email: 'jane@example.com',
    });
  });

  it('sends the marketing checkbox as the page left it on the prospect cart, like 0.4.x', async () => {
    const { fill, api } = await mount('olympus/checkout.html', {
      markup: (body) =>
        body
          .querySelector('form[data-next-checkout]')!
          .insertAdjacentHTML('beforeend', '<input type="checkbox" data-next-checkout-field="accepts_marketing">'),
    });
    fill({ email: 'jane@example.com', fname: 'Jane', lname: 'Doe' });
    await flush();
    const prospect = api.calls.find((c) => c.url.endsWith('/carts/'))!;
    expect(prospect.body.user.accepts_marketing).toBe(false);
  });
});

describe('SDK-built address blocks (starter templates, data-next-address)', () => {
  const rows = (block: string) =>
    [...document.querySelectorAll(`[data-next-address="${block}"] .next-address-row`)].map((row) =>
      [...row.querySelectorAll('[data-next-checkout-field]')].map((el) => el.getAttribute('data-next-checkout-field')),
    );

  it('builds the fields the country asks for, in its order, minus those the page writes itself', async () => {
    const { $ } = await mount('starter/olympus-checkout.html');
    expect(rows('shipping')).toEqual([['country'], ['address1'], ['address2'], ['city', 'province', 'postal']]);
    const block = $<HTMLElement>('[data-next-address="shipping"]');
    expect(block.getAttribute('data-next-address-state')).toBe('ready');
    expect(block.querySelector('[data-next-component="location"]')).toBe(
      block.querySelectorAll('.next-address-row')[3],
    );
    const postal = $('[data-next-checkout-field="postal"]');
    expect(postal.placeholder).toBe('ZIP Code');
    expect(
      postal.closest('.form-group.next-address-field')!.querySelector('label.next-address-label')!.textContent,
    ).toBe('ZIP Code');
    expect($<HTMLSelectElement>('[data-next-checkout-field="province"]').options.length).toBe(3);
    const countries = [...$<HTMLSelectElement>('[data-next-checkout-field="country"]').options].map((o) => o.value);
    expect(countries).toEqual(['US', 'GB']);
    expect(rows('billing')[1]).toEqual(['billing-fname', 'billing-lname']);
  });

  const typeAddress = async (input: HTMLInputElement) => {
    input.focus();
    input.value = '1 Main';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 350));
  };
  const lookups = (api: { calls: Array<{ url: string }> }) =>
    api.calls.filter((c) => c.url.includes('/addresses/autocomplete/')).length;

  it('suggests addresses for both addresses of a page that sets addressConfig.enableAutocomplete', async () => {
    (window as unknown as { nextConfig: unknown }).nextConfig = { addressConfig: { enableAutocomplete: true } };
    const { field, api, engine } = await mount('starter/olympus-checkout.html');
    await typeAddress(field('address1'));
    expect(lookups(api)).toBe(1);
    document.querySelector<HTMLElement>('.pac-container-nextcommerce .pac-item-nextcommerce')!.click();
    await new Promise((r) => setTimeout(r, 350));
    expect([field('address1').value, field('city').value, field('postal').value]).toEqual([
      '1 Main St',
      'Austin',
      '73301',
    ]);
    expect(engine.getState().checkout!.fields).toMatchObject({ line1: '1 Main St', city: 'Austin' });
    await typeAddress(field('billing-address1'));
    expect(lookups(api)).toBe(2);
    delete (window as unknown as { nextConfig?: unknown }).nextConfig;
  });

  it('looks no address up on a page that asks for no suggestions', async () => {
    const { field, api } = await mount('starter/olympus-checkout.html');
    await typeAddress(field('address1'));
    expect(lookups(api)).toBe(0);
    expect(document.querySelector('.pac-container-nextcommerce')).toBeNull();
  });

  it('shows the card’s problems with the address’s on the first submit, like 0.4.x', async () => {
    const { submit, orders, $ } = await mount('starter/olympus-checkout.html');
    await submit();
    expect(orders()).toHaveLength(0);
    const text = (name: string) => $(`.next-error-label[data-next-error-for="${name}"]`)?.textContent;
    expect([text('first_name'), text('number'), text('cvv'), text('month'), text('year')]).toEqual([
      'First name is required',
      'Enter a valid card number',
      'Enter a valid security code',
      'Select an expiry month',
      'Select an expiry year',
    ]);
    expect($('[data-next-component="credit-error-text"]').textContent).toBe(
      'Please check the following fields: City, State, ZIP Code',
    );
  });

  it('never offers the US territories as states, like 0.4.x', async () => {
    const { $ } = await mount('starter/olympus-checkout.html');
    const codes = [...$<HTMLSelectElement>('[data-next-checkout-field="province"]').options].map((o) => o.value);
    expect(codes).toEqual(['', 'CA', 'NY']);
  });

  it('rebuilds for a new country and keeps what the shopper typed', async () => {
    const { type, field, $ } = await mount('starter/olympus-checkout.html');
    type('address1', '10 Downing St');
    type('city', 'London');
    $<HTMLSelectElement>('[data-next-checkout-field="country"]').value = 'GB';
    field('country').dispatchEvent(new Event('change', { bubbles: true }));
    await flush();
    await flush();
    expect(rows('shipping')).toEqual([['country'], ['address1'], ['address2'], ['city', 'postal']]);
    expect(field('address1').value).toBe('10 Downing St');
    expect(field('city').value).toBe('London');
    expect(field('postal').placeholder).toBe('Postcode');
    type('postal', 'SW1A 2AA');
    expect(field('postal').classList).not.toContain('next-error-field');
  });

  it('places a card order from the built fields', async () => {
    const { fill, card, submit, orders } = await mount('starter/olympus-checkout.html');
    fill(SHIPPING);
    card();
    await submit();
    await flush();
    expect(orders()[0]!.body.shipping_address).toMatchObject({
      first_name: 'Jane',
      line1: '1 Main St',
      line4: 'Austin',
      state: 'CA',
      postcode: '90210',
      country: 'US',
    });
  });

  it('opens the billing block on the shipping country once billing differs, and sends that address', async () => {
    const { fill, card, submit, orders, $, field } = await mount('starter/olympus-checkout.html');
    $<HTMLSelectElement>('[data-next-checkout-field="country"]').value = 'GB';
    field('country').dispatchEvent(new Event('change', { bubbles: true }));
    await flush();
    expect($<HTMLSelectElement>('[data-next-checkout-field="billing-country"]').value).toBe('GB');
    await submit();
    $<HTMLSelectElement>('[data-next-checkout-field="country"]').value = 'US';
    field('country').dispatchEvent(new Event('change', { bubbles: true }));
    await flush();
    fill(SHIPPING);
    const same = $('input[name="use_shipping_address"]');
    same.checked = false;
    same.dispatchEvent(new Event('change', { bubbles: true }));
    await flush();
    expect($<HTMLSelectElement>('[data-next-checkout-field="billing-country"]').value).toBe('US');
    expect($<HTMLSelectElement>('[data-next-checkout-field="billing-province"]').options.length).toBe(3);
    fill({
      'billing-fname': 'John',
      'billing-lname': 'Roe',
      'billing-address1': '2 Side St',
      'billing-city': 'Dallas',
      'billing-province': 'NY',
      'billing-postal': '10001',
    });
    expect(field('billing-fname').classList).not.toContain('next-error-field');
    card();
    await submit();
    await flush();
    expect(orders()[0]!.body).toMatchObject({
      billing_same_as_shipping_address: false,
      billing_address: { first_name: 'John', line1: '2 Side St', line4: 'Dallas', state: 'NY', country: 'US' },
    });
  });

  it('falls back to a built-in layout when the address rules cannot be reached', async () => {
    const { field } = await mount('starter/olympus-checkout.html', { rulesDown: true });
    await flush();
    expect(rows('shipping')).toEqual([['country'], ['address1'], ['address2'], ['city', 'province', 'postal']]);
    expect(field('city').placeholder).toBe('City');
  });

  it('builds the step-one address block of a three-step checkout and moves on', async () => {
    history.replaceState(null, '', '/shop-three-step/information/');
    const { fill, submit, navigate } = await mount('starter/shop-three-step-information.html');
    expect(rows('shipping')).toEqual([
      ['country'],
      ['fname', 'lname'],
      ['address1'],
      ['address2'],
      ['city', 'province', 'postal'],
      ['phone'],
    ]);
    fill(SHIPPING);
    await submit();
    expect(navigate).toHaveBeenCalledWith(`${location.origin}/shop-three-step/shipping/`);
  });
});

describe('three-step checkout (shop-three-step)', () => {
  it('checks step one, records it for the page guard, and moves on', async () => {
    history.replaceState(null, '', '/shop-three-step/information/');
    const { engine, fill, submit, navigate, orders } = await mount('shop-three-step/information.html');
    const seen: string[] = [];
    engine.on('checkout.continued', (e) => seen.push(`continued ${e.data.id === engine.getState().checkout!.id}`));
    navigate.mockImplementation(() => seen.push(`navigate step ${engine.getState().checkout!.step}`));
    expect(engine.getState().checkout!.step).toBe(1);
    await submit();
    expect(seen).toEqual([]);
    fill(SHIPPING);
    await submit();
    expect(orders()).toHaveLength(0);
    expect(seen).toEqual(['continued true', 'navigate step 2']);
    expect(navigate).toHaveBeenCalledWith(`${location.origin}/shop-three-step/shipping/`);
    const guard = JSON.parse(sessionStorage.getItem('next-checkout-store')!);
    expect(guard.state.step).toBe(2);
    expect(guard.state.formData).toMatchObject({ email: 'jane@example.com', fname: 'Jane', postal: '90210' });
  });

  it('keeps one checkout across the steps, and still gives 0.4.x checkout:started listeners every page', async () => {
    const started: string[] = [];
    const legacy: Checkout[] = [];
    const step = async (path: string, file: string) => {
      history.replaceState(null, '', path);
      const page = await mount(file, { legacyCheckoutStarted: (c) => legacy.push(c) });
      page.engine.on('checkout.started', (e) => started.push(e.data.id));
      return page;
    };
    const one = await step('/shop-three-step/information/', 'shop-three-step/information.html');
    const id = one.engine.getState().checkout!.id;
    expect(id).toBeTruthy();
    one.fill(SHIPPING);
    await one.submit();
    const last = await step('/shop-three-step/billing/', 'shop-three-step/billing.html');
    expect(last.engine.getState().checkout).toMatchObject({ id, step: 2 });
    const back = await step('/shop-three-step/information/', 'shop-three-step/information.html');
    expect(back.engine.getState().checkout).toMatchObject({ id, step: 1 });
    const onePage = await step('/olympus/checkout/', 'olympus/checkout.html');
    expect(onePage.engine.getState().checkout).toMatchObject({ id, step: 0 });
    expect(started).toEqual([]);
    expect(legacy).toHaveLength(4);
    expect(legacy[1]).toMatchObject({ id, cart: { lines: [{ package_id: 2 }] } });
  });

  it('counts the steps of a funnel whose forms have no data-next-step-number from the step before', async () => {
    const unnumbered = (body: HTMLElement) => body.querySelector('form')!.removeAttribute('data-next-step-number');
    const steps: number[] = [];
    const visit = async (path: string, file: string) => {
      history.replaceState(null, '', path);
      const page = await mount(file, { markup: unnumbered });
      steps.push(page.engine.getState().checkout!.step);
      return page;
    };
    const one = await visit('/shop-three-step/information/', 'shop-three-step/information.html');
    one.fill(SHIPPING);
    await one.submit();
    const two = await visit('/shop-three-step/shipping/', 'starter/shop-three-step-shipping.html');
    await two.submit();
    expect(two.navigate).toHaveBeenCalledWith(`${location.origin}/shop-three-step/billing/`);
    await visit('/shop-three-step/billing/', 'shop-three-step/billing.html');
    expect(steps).toEqual([1, 2, 3]);
  });

  it('shows its own step on a page without data-next-step-number that the shopper goes back to', async () => {
    const unnumbered = (body: HTMLElement) => body.querySelector('form')!.removeAttribute('data-next-step-number');
    const steps: number[] = [];
    const visit = async (path: string, file: string) => {
      history.replaceState(null, '', path);
      const page = await mount(file, { markup: unnumbered });
      steps.push(page.engine.getState().checkout!.step);
      return page;
    };
    const one = await visit('/shop-three-step/information/', 'shop-three-step/information.html');
    one.fill(SHIPPING);
    await one.submit();
    const two = await visit('/shop-three-step/shipping/', 'starter/shop-three-step-shipping.html');
    await two.submit();
    await visit('/shop-three-step/billing/', 'shop-three-step/billing.html');
    await visit('/shop-three-step/shipping/', 'starter/shop-three-step-shipping.html');
    const back = await visit('/shop-three-step/information/', 'shop-three-step/information.html');
    await back.submit();
    await visit('/shop-three-step/shipping/', 'starter/shop-three-step-shipping.html');
    expect(steps).toEqual([1, 2, 3, 2, 1, 2]);
  });

  it('keeps the state chosen on step one when the last step’s hidden copy has no options', async () => {
    history.replaceState(null, '', '/shop-three-step/billing/');
    const { checkout, submit, orders, card } = await mount('shop-three-step/billing.html', { rulesDown: true });
    const step1 = {
      email: 'jane@example.com',
      first_name: 'Jane',
      last_name: 'Doe',
      line1: '1 Main St',
      city: 'Austin',
    };
    for (const [name, value] of Object.entries({ country: 'US', ...step1, state: 'CA', postcode: '90210' })) {
      checkout.setField(name, value);
    }
    card();
    await submit();
    await flush();
    expect(orders()[0]?.body.shipping_address).toMatchObject({ state: 'CA', postcode: '90210' });
  });

  it('shows what was entered earlier on the last step', async () => {
    history.replaceState(null, '', '/shop-three-step/billing/');
    const { checkout, $ } = await mount('shop-three-step/billing.html');
    checkout.setField('email', 'jane@example.com');
    checkout.setField('line1', '1 Main St');
    checkout.setField('city', 'Austin');
    await flush();
    expect($('[data-next-checkout-review="email"]').textContent).toBe('jane@example.com');
    expect($('[data-next-checkout-review="address"]').textContent).toContain('1 Main St, Austin');
    expect($('[data-next-checkout-review="phone"]').classList).toContain('next-review-empty');
  });

  it('reviews the address on one line: city, state and postcode one part, then the country by name', async () => {
    history.replaceState(null, '', '/shop-three-step/billing/');
    const { checkout, $ } = await mount('shop-three-step/billing.html');
    const review = () => $('[data-next-checkout-review="address"]').textContent;
    checkout.setField('country', 'US');
    checkout.setField('line1', ' 1 Main St ');
    checkout.setField('line2', 'Apt 2');
    checkout.setField('city', 'Austin');
    checkout.setField('state', 'TX');
    checkout.setField('postcode', '73301');
    await flush();
    expect(review()).toBe('1 Main St, Apt 2, Austin TX 73301, United States');
    checkout.setField('line2', '');
    checkout.setField('city', '');
    await flush();
    expect(review()).toBe('1 Main St, TX 73301, United States');
  });
});

describe('attributes v2 checkout (data-next-field, data-next-address, data-next-payment)', () => {
  const ADDRESS = `
    <input data-next-field="first_name" required><input data-next-field="last_name" required>
    <select data-next-field="country"></select>
    <input data-next-field="line1" required><input data-next-field="line2">
    <input data-next-field="city" required><select data-next-field="state"></select>
    <input data-next-field="postcode" required>`;
  const page = ({
    form = 'data-next-go="/upsell/"',
    billing = '<span class="spinner"></span>',
    payment = '',
    head = '',
    extra = '',
  } = {}) => `<html><head>${head}</head><body>
    <div data-next-express></div>
    <form data-next-checkout ${form}>
      <input data-next-field="email" type="email" required>
      <input data-next-field="phone" type="tel">
      <input data-next-field="accepts_marketing" type="checkbox">
      <div data-next-address="shipping"><div class="form-group">${ADDRESS}</div></div>
      <label><input type="checkbox" data-next-field="billing_same_as_shipping" checked> Same as shipping</label>
      <div data-next-address="billing">${billing}</div>
      <div data-next-payment>${payment}</div>
      ${extra}
      <button type="submit">Pay</button>
    </form></body></html>`;

  const v2 = (key: string, root: ParentNode = document) =>
    root.querySelector<HTMLInputElement>(`[data-next-field="${key}"]`)!;
  const type = (el: HTMLInputElement | HTMLSelectElement, value: string) => {
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const fillShipping = () => {
    const shipping = document.querySelector('[data-next-address="shipping"]')!;
    type(v2('email'), 'jane@example.com');
    for (const [key, value] of Object.entries({
      first_name: 'Jane',
      last_name: 'Doe',
      line1: '1 Main St',
      city: 'Austin',
      state: 'CA',
      postcode: '90210',
    }))
      type(v2(key, shipping), value);
  };
  const pick = (method: string) => {
    const radio = document.querySelector<HTMLInputElement>(`[data-next-field="payment_method"][value="${method}"]`)!;
    radio.checked = true;
    radio.dispatchEvent(new Event('change', { bubbles: true }));
  };

  it('draws a radio only for the methods nextConfig.paymentConfig.paymentMethods lists', async () => {
    (window as unknown as { nextConfig: unknown }).nextConfig = {
      paymentConfig: { paymentMethods: { card_token: {}, klarna: {} } },
    };
    await mount('', { html: page() });
    const drawn = [...document.querySelectorAll('[data-next-payment] [data-next-value]')];
    expect(drawn.map((el) => el.getAttribute('data-next-value'))).toEqual(['card_token', 'klarna']);
  });

  it('draws the card first, then the other methods in the campaign’s order', async () => {
    await mount('', {
      html: page(),
      campaign: {
        available_payment_methods: [
          { code: 'apple_pay', label: 'Apple Pay' },
          { code: 'bankcard', label: 'Bankcard' },
          { code: 'paypal', label: 'PayPal' },
        ],
      },
    });
    const drawn = [...document.querySelectorAll('[data-next-payment] [data-next-value]')];
    expect(drawn.map((el) => el.getAttribute('data-next-value'))).toEqual(['card_token', 'apple_pay', 'paypal']);
  });

  it('leaves Apple Pay out of the methods on an Android device', async () => {
    const agent = Object.getOwnPropertyDescriptor(navigator, 'userAgent');
    Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (Linux; Android 14)', configurable: true });
    try {
      await mount('', {
        html: page({
          extra: `<div data-next-payment-method="apple-pay"><input type="radio" name="payment_method" value="apple_pay"></div>`,
        }),
        campaign: {
          available_payment_methods: [
            { code: 'bankcard', label: 'Bankcard' },
            { code: 'apple_pay', label: 'Apple Pay' },
            { code: 'google_pay', label: 'Google Pay' },
          ],
        },
      });
      const drawn = [...document.querySelectorAll('[data-next-payment] [data-next-value]')];
      expect(drawn.map((el) => el.getAttribute('data-next-value'))).toEqual(['card_token', 'google_pay']);
      expect(document.querySelector('[data-next-payment-method="apple-pay"]')?.classList).toContain('next-hidden');
    } finally {
      if (agent) Object.defineProperty(navigator, 'userAgent', agent);
      else delete (navigator as { userAgent?: string }).userAgent;
    }
  });

  it('draws each other method with its icon and a note that opens while it is picked', async () => {
    (window as unknown as { nextConfig: unknown }).nextConfig = {
      paymentConfig: { paymentMethods: { card_token: {}, klarna: {} } },
    };
    await mount('', { html: page() });
    const method = (code: string) =>
      document.querySelector<HTMLElement>(`[data-next-payment] [data-next-value="${code}"]`)!;
    const note = method('klarna').querySelector<HTMLElement>('.next-payment-note')!;
    expect(method('klarna').querySelector('img')?.getAttribute('src')).toBe(
      'https://i18n-rules.nextcommerce.com/v1/payment-icons/klarna.svg',
    );
    expect(method('card_token').querySelector('.next-payment-note')).toBeNull();
    expect(note.textContent).toContain('Continue to Klarna to pay');
    expect(note.style.height).toBe('0px');
    const radio = method('klarna').querySelector<HTMLInputElement>('input')!;
    radio.checked = true;
    radio.dispatchEvent(new Event('change', { bubbles: true }));
    await flush();
    expect(note.style.height).toBe('');
    expect(note.querySelector('img')?.getAttribute('src')).toContain('/v1/payment-icons/klarna.svg');
    for (const img of method('klarna').querySelectorAll('img')) img.dispatchEvent(new Event('error'));
    expect(method('klarna').querySelector('.next-payment-icon')).toBeNull();
  });

  it('draws the card’s brands on its row, the page’s own when it lists them', async () => {
    const brands = () =>
      [...document.querySelectorAll('[data-next-value="card_token"] .next-payment-option [data-next-brand]')].map(
        (el) => [el.getAttribute('data-next-brand'), el.querySelector('img')?.getAttribute('src')],
      );
    await mount('', { html: page() });
    expect(brands()).toEqual(
      ['visa', 'mastercard', 'american_express', 'discover'].map((brand) => [
        brand,
        `https://i18n-rules.nextcommerce.com/v1/payment-icons/${brand}.svg`,
      ]),
    );

    document.body.innerHTML = '';
    (window as unknown as { nextConfig: unknown }).nextConfig = {
      paymentConfig: { paymentMethods: { card_token: { brands: ['visa', 'jcb'] } } },
    };
    await mount('', { html: page() });
    expect(brands().map(([brand]) => brand)).toEqual(['visa', 'jcb']);
  });

  it("marks the card number's container with the brand of the number being typed", async () => {
    await mount('', { html: page() });
    const icon = () => v2('card.number').style.getPropertyValue('--next-card-brand-icon');
    const typed = (cardType: string) =>
      FakeNextPayment.last.onFieldStateChange({ field: 'number', action: 'input', cardType });

    expect(v2('card.number').hasAttribute('data-next-card-brand')).toBe(false);
    typed('master');
    expect(v2('card.number').getAttribute('data-next-card-brand')).toBe('mastercard');
    expect(icon()).toBe('url("https://i18n-rules.nextcommerce.com/v1/payment-icons/mastercard.svg")');
    typed('jcb');
    expect(v2('card.number').getAttribute('data-next-card-brand')).toBe('jcb');
    FakeNextPayment.last.onFieldStateChange({ field: 'cvv', action: 'input', cardType: 'unknown' });
    expect(v2('card.number').getAttribute('data-next-card-brand')).toBe('jcb');
    typed('unknown');
    expect(v2('card.number').hasAttribute('data-next-card-brand')).toBe(false);
    expect(icon()).toBe('');
    expect(document.querySelector('[data-next-dimmed]')).toBeNull();
  });

  it('places a card order from v2 fields, with the card expiry typed as MM / YY, and goes to data-next-go', async () => {
    const { submit, orders, navigate, engine } = await mount('', {
      html: page({ head: '<meta name="next-success-url" content="/meta-success/">' }),
    });
    fillShipping();
    v2('accepts_marketing').checked = true;
    v2('accepts_marketing').dispatchEvent(new Event('change', { bubbles: true }));
    type(v2('card.expiry'), '12 / 30');
    expect(engine.getState().checkout!.paymentMethod).toBe('card_token');
    await submit();
    await flush();
    expect(FakeNextPayment.submitted[0]).toMatchObject({ full_name: 'Jane Doe', month: '12', year: '2030' });
    expect(orders()[0]!.body).toMatchObject({
      payment_detail: { payment_method: 'card_token', card_token: 'tok_1' },
      user: { email: 'jane@example.com', first_name: 'Jane', accepts_marketing: true },
      shipping_address: { first_name: 'Jane', line1: '1 Main St', line4: 'Austin', state: 'CA', country: 'US' },
      billing_same_as_shipping_address: true,
      success_url: `${location.origin}/upsell/`,
    });
    expect(navigate).toHaveBeenCalledWith(`${location.origin}/upsell/?ref_id=R1`);
  });

  it('masks the card expiry as it is typed: digits only, a leading zero and the slash', async () => {
    await mount('', { html: page() });
    const expiry = v2('card.expiry');
    const typed = (text: string, inputType = 'insertText') => {
      expiry.value = text;
      expiry.dispatchEvent(new InputEvent('input', { bubbles: true, inputType }));
      return expiry.value;
    };
    expect(['1', '12', '12 / 3', '12 / 30', '12 / 30x', '1230'].map((text) => typed(text))).toEqual([
      '1',
      '12 / ',
      '12 / 3',
      '12 / 30',
      '12 / 30',
      '12 / 30',
    ]);
    expect(['5', '1/', '12/2030', '12 / 20301'].map((text) => typed(text))).toEqual([
      '05 / ',
      '01 / ',
      '12 / 2030',
      '12 / 2030',
    ]);
    expect(['12 /', '12'].map((text) => typed(text, 'deleteContentBackward'))).toEqual(['12 /', '12']);
    expiry.value = '2 / 30';
    expiry.setSelectionRange(0, 0);
    expiry.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }));
    expect(expiry.value).toBe('2 / 30');
  });

  it('reads the expiry as MM/YY or MM/YYYY and refuses anything else before the card is sent', async () => {
    const { submit, $ } = await mount('', { html: page() });
    fillShipping();
    type(v2('card.expiry'), '13/30');
    await submit();
    expect(FakeNextPayment.submitted).toHaveLength(0);
    expect($('.next-error-label[data-next-error-for="expiry"]').textContent).toBe('Enter the expiry date as MM / YY');
    type(v2('card.expiry'), `01/${new Date().getFullYear() - 1}`);
    await submit();
    expect($('.next-error-label[data-next-error-for="expiry"]').textContent).toBe(
      'This card has expired. Check the expiry date',
    );
    type(v2('card.expiry'), '3/2031');
    await submit();
    await flush();
    expect(FakeNextPayment.submitted[0]).toMatchObject({ month: '03', year: '2031' });
  });

  it('reads an expiry pasted with a space before it', async () => {
    const { submit } = await mount('', { html: page() });
    fillShipping();
    type(v2('card.expiry'), ' 3/2031');
    expect(v2('card.expiry').value).toBe('03 / 2031');
    await submit();
    await flush();
    expect(FakeNextPayment.submitted[0]).toMatchObject({ month: '03', year: '2031' });
  });

  it('keeps the success meta tag working without data-next-go', async () => {
    const { submit, navigate } = await mount('', {
      html: page({ form: '', head: '<meta name="next-success-url" content="/meta-success/">' }),
    });
    fillShipping();
    pick('paypal');
    await submit();
    await flush();
    expect(navigate).toHaveBeenCalledWith(`${location.origin}/meta-success/?ref_id=R1`);
  });

  it('draws one radio per campaign method, in its order, with the card fields under the card', async () => {
    const { $, engine } = await mount('', { html: page() });
    const methods = [...document.querySelectorAll('[data-next-payment] > [data-next-value]')];
    expect(methods.map((m) => m.getAttribute('data-next-value'))).toEqual(['card_token', 'paypal', 'klarna']);
    expect(methods.map((m) => m.querySelector('.next-payment-label')!.textContent)).toEqual([
      'Card',
      'PayPal',
      'Klarna',
    ]);
    const card = $('[data-next-value="card_token"]');
    expect(card.hasAttribute('data-next-selected')).toBe(true);
    expect([...card.querySelectorAll('[data-next-field]')].map((f) => f.getAttribute('data-next-field'))).toEqual([
      'payment_method',
      'card.number',
      'card.cvv',
      'card.expiry',
    ]);
    expect($('[data-next-field="card.number"]').id).toBe('spreedly-number');
    pick('paypal');
    await flush();
    expect(engine.getState().checkout!.paymentMethod).toBe('paypal');
    expect($('[data-next-value="paypal"]').hasAttribute('data-next-selected')).toBe(true);
    expect(card.hasAttribute('data-next-selected')).toBe(false);
    expect($('.next-payment-fields').style.height).toBe('0px');
  });

  it("hides the page's own radios, and their labels, for methods the campaign does not offer", async () => {
    const { submit, orders } = await mount('', {
      html: page({
        payment: `
          <label data-next-value="card_token"><input type="radio" data-next-field="payment_method" value="card_token"> Card</label>
          <div data-next-field="card.number"></div><div data-next-field="card.cvv"></div>
          <input data-next-field="card.expiry">
          <input type="radio" id="pay-venmo" data-next-field="payment_method" value="venmo"><label for="pay-venmo">Venmo</label>
          <label><input type="radio" data-next-field="payment_method" value="paypal"> PayPal</label>`,
      }),
    });
    const venmo = document.querySelector<HTMLInputElement>('[value="venmo"]')!;
    expect(venmo.hidden).toBe(true);
    expect(document.querySelector<HTMLLabelElement>('label[for="pay-venmo"]')!.hidden).toBe(true);
    expect(document.querySelector<HTMLInputElement>('[value="paypal"]')!.hidden).toBe(false);
    expect(document.querySelector('[data-next-value="card_token"]')!.hasAttribute('data-next-selected')).toBe(true);
    pick('paypal');
    await flush();
    expect(document.querySelector('[value="paypal"]')!.closest('label')!.hasAttribute('data-next-selected')).toBe(true);
    fillShipping();
    await submit();
    await flush();
    expect(orders()[0]!.body.payment_detail).toEqual({ payment_method: 'paypal' });
  });

  it('draws a billing address that holds no field, hidden while billing is the shipping address', async () => {
    const { submit, orders, $ } = await mount('', { html: page() });
    const billing = $<HTMLElement>('[data-next-address="billing"]');
    expect(billing.getAttribute('data-next-address-state')).toBe('ready');
    expect(billing.querySelector('.spinner')).toBeNull();
    expect(billing.hidden).toBe(true);
    const same = v2('billing_same_as_shipping');
    same.checked = false;
    same.dispatchEvent(new Event('change', { bubbles: true }));
    await flush();
    expect(billing.hidden).toBe(false);
    fillShipping();
    const drawn = (name: string) => billing.querySelector<HTMLInputElement>(`[data-next-checkout-field="${name}"]`)!;
    for (const [name, value] of Object.entries({
      'billing-fname': 'Ann',
      'billing-lname': 'Lee',
      'billing-address1': '2 Side St',
      'billing-city': 'Reno',
      'billing-province': 'NY',
      'billing-postal': '10001',
    }))
      type(drawn(name), value);
    pick('paypal');
    await submit();
    await flush();
    expect(orders()[0]!.body).toMatchObject({
      billing_same_as_shipping_address: false,
      billing_address: { first_name: 'Ann', line1: '2 Side St', line4: 'Reno', state: 'NY', country: 'US' },
    });
  });

  it("lays out the page's own billing fields inside data-next-address and sends them as the billing address", async () => {
    const { submit, orders, $ } = await mount('', { html: page({ billing: ADDRESS }) });
    const billing = $<HTMLElement>('[data-next-address="billing"]');
    const shipping = $<HTMLElement>('[data-next-address="shipping"]');
    expect(billing.hasAttribute('data-next-address-state')).toBe(false);
    expect(shipping.querySelector('.next-address-row')).toBeNull();
    expect((v2('country', billing) as unknown as HTMLSelectElement).options.length).toBeGreaterThan(1);
    const same = v2('billing_same_as_shipping');
    same.checked = false;
    same.dispatchEvent(new Event('change', { bubbles: true }));
    await flush();
    fillShipping();
    for (const [key, value] of Object.entries({
      first_name: 'Ann',
      last_name: 'Lee',
      line1: '2 Side St',
      city: 'Reno',
      state: 'NY',
      postcode: '10001',
    }))
      type(v2(key, billing), value);
    pick('paypal');
    await submit();
    await flush();
    expect(orders()[0]!.body).toMatchObject({
      shipping_address: { first_name: 'Jane', line1: '1 Main St' },
      billing_address: { first_name: 'Ann', line1: '2 Side St', line4: 'Reno', state: 'NY', postcode: '10001' },
    });
  });

  it('makes a data-next-step form a middle step that goes to its data-next-go', async () => {
    history.replaceState(null, '', '/v2/information/');
    const { submit, navigate, orders, engine } = await mount('', {
      html: page({ form: 'data-next-step data-next-go="/v2/payment/"' }),
    });
    expect(engine.getState().checkout!.step).toBe(1);
    fillShipping();
    await submit();
    expect(orders()).toHaveLength(0);
    expect(navigate).toHaveBeenCalledWith(`${location.origin}/v2/payment/`);
  });

  it('draws the express buttons in data-next-express, and hides it when the campaign offers none', async () => {
    await mount('', { html: page() });
    const express = document.querySelector<HTMLElement>('[data-next-express]')!;
    expect(
      [...express.querySelectorAll('[data-next-express-checkout]')].map((b) =>
        b.getAttribute('data-next-express-checkout'),
      ),
    ).toEqual(['paypal', 'apple_pay']);
    await mount('', { html: page(), campaign: { available_express_payment_methods: [] } });
    expect(document.querySelector<HTMLElement>('[data-next-express]')!.style.display).toBe('none');
  });

  it('gives checkout.errors.payment the error box text, and leaves a field message to the place the page made for it', async () => {
    const { submit, query, $ } = await mount('', {
      html: page({ extra: '<p data-next-query="checkout.errors.email"></p>' }),
      order: () => json({ payment_response_code: '51', payment_details: 'Insufficient funds' }, 400),
    });
    await submit();
    expect(query.get('checkout.errors.email')).toBe('Email is required');
    expect(query.get('checkout.errors.first_name')).toBe('First name is required');
    expect(document.querySelector('.next-error-label[data-next-error-for="email"]')).toBeNull();
    expect(v2('email').hasAttribute('data-next-invalid')).toBe(true);
    expect($('.next-error-label[data-next-error-for="first_name"]').textContent).toBe('First name is required');
    fillShipping();
    pick('paypal');
    await submit();
    await flush();
    expect(query.get('checkout.errors.payment')).toBe('Your card couldn’t be processed. Try again.');
    expect(query.get('checkout.errors.email')).toBeUndefined();
  });
});
