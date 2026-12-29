import type { CheckoutActions } from '../state/checkout';
import type { Scope } from '../state/rules';
import type { Engine } from '../../engine/engine';
import { paymentCode } from '../../engine/order/payment';
import { FIELD_ATTR, FIELDS, rawName } from '../form/fields';
import { applePay, NativeWallet } from './express/apple-pay';
import { googlePay } from './express/google-pay';
import { link } from './express/link';
import { expressButton, otherExpress, type ExpressMethod, type ExpressOrder } from './express/other';
import { paypal } from './express/paypal';
import { shopPay } from './express/shop-pay';
import { cardFields } from './methods/card';
import { formMethod, paymentImage } from './methods/other';

/** The express methods with a file of their own; any other shows its name and pays at the gateway. */
const EXPRESS: Record<string, ExpressMethod> = {
  apple_pay: applePay,
  google_pay: googlePay,
  link,
  paypal,
  shop_pay: shopPay,
};

interface MethodSettings {
  validate?: 'all' | 'none' | string[];
  flow?: 'native' | 'redirect';
  button?: Record<string, unknown>;
}

/** The methods a page supports, by code; `undefined` when the page lists none, which is every method. */
type Supported = Record<string, MethodSettings> | undefined;

function supported(list: unknown): Supported {
  if (!list || typeof list !== 'object' || Array.isArray(list)) return undefined;
  return Object.fromEntries(
    Object.entries(list).map(([code, settings]) => [paymentCode(code), (settings ?? {}) as MethodSettings]),
  );
}

/** `nextConfig.paymentConfig`: `paymentMethods` for the form, `expressPaymentMethods` for the express buttons. */
function paymentConfig(): { form: Supported; express: Supported } {
  const config = (window as { nextConfig?: { paymentConfig?: Record<string, unknown> } }).nextConfig?.paymentConfig;
  return { form: supported(config?.paymentMethods), express: supported(config?.expressPaymentMethods) };
}

const supports = (list: Supported, method: string): boolean => !list || paymentCode(method) in list;

/** What a wallet picked in the form checks: its `validate`, else what `legacy` says; `null` checks nothing. */
export function walletChecks(method: string | undefined, legacy?: () => Scope | null | undefined) {
  const validate = paymentConfig().form?.[method ?? '']?.validate;
  return validate === undefined ? legacy?.() : validate === 'none' ? null : validate;
}

/** The campaign's payment methods, the page's and the checkout's pick, for the payment radios and panels. */
interface PaymentChoice {
  /** Whether the page supports the method `value` names; every method when it lists none. */
  supports(value: string): boolean;
  /** Whether the campaign offers it and the page supports it; the campaign offers every method when it lists none. */
  offers(value: string): boolean;
  /** Whether `value` names the picked method. */
  picked(value: string): boolean;
}

function paymentChoice(engine: Engine): PaymentChoice {
  const offered = engine.getState().campaign?.available_payment_methods?.map((m) => paymentCode(m.code)) ?? [];
  const { form } = paymentConfig();
  return {
    supports: (value) => supports(form, value),
    offers: (value) => supports(form, value) && (!offered.length || offered.includes(paymentCode(value))),
    picked: (value) => paymentCode(value) === engine.getState().checkout?.paymentMethod,
  };
}

/** Folds a method's form away while another method is picked. */
function collapse(el: HTMLElement, open: boolean): void {
  el.style.height = open ? '' : '0px';
  el.style.overflow = open ? '' : 'hidden';
}

const paymentRadios = (form: HTMLFormElement) =>
  [...form.querySelectorAll<HTMLInputElement>(`input[name="payment_method"], ${FIELDS}`)].filter(
    (r) => r.type === 'radio' && (r.name === 'payment_method' || rawName(r) === 'payment-method'),
  );

/** The page's payment radios and `[data-next-payment-method]` panels, minus the panels the campaign does not offer. */
export function bindPayment(engine: Engine, checkout: CheckoutActions, form: HTMLFormElement): () => void {
  const radios = paymentRadios(form);
  const panels = [...form.querySelectorAll<HTMLElement>('[data-next-payment-method]')];
  const choice = paymentChoice(engine);
  const methodOf = (panel: HTMLElement) => panel.getAttribute('data-next-payment-method') ?? '';

  for (const panel of panels) {
    const card = paymentCode(methodOf(panel)) === 'card_token';
    if (card ? choice.supports(methodOf(panel)) : choice.offers(methodOf(panel))) continue;
    panel.classList.add('next-hidden');
    panel.style.display = 'none';
  }

  const usable = (radio: HTMLInputElement) =>
    !radio.hidden && !radio.closest<HTMLElement>('[data-next-payment-method].next-hidden');
  const initial =
    radios.find((r) => usable(r) && choice.picked(r.value)) ??
    radios.find((r) => usable(r) && r.checked) ??
    radios.find(usable);
  if (initial) checkout.setPaymentMethod(initial.value);
  for (const radio of radios)
    radio.addEventListener('change', () => radio.checked && checkout.setPaymentMethod(radio.value));

  return () => {
    for (const radio of radios) radio.checked = choice.picked(radio.value);
    for (const panel of panels) {
      const on = choice.picked(methodOf(panel));
      panel.classList.toggle('next-selected', on);
      const body = panel.querySelector<HTMLElement>('[data-next-payment-form]');
      if (!body) continue;
      body.setAttribute('data-next-payment-state', on ? 'expanded' : 'collapsed');
      body.classList.toggle('payment-method__form--expanded', on);
      body.classList.toggle('payment-method__form--collapsed', !on);
      collapse(body, on);
    }
  };
}

const radiosIn = (root: ParentNode) =>
  [...root.querySelectorAll<HTMLInputElement>(FIELDS)].filter(
    (r) => r.type === 'radio' && rawName(r) === 'payment-method',
  );

const labelOf = (radio: HTMLInputElement) =>
  radio.closest('label') ?? (radio.id ? document.querySelector<HTMLLabelElement>(`label[for="${radio.id}"]`) : null);

/**
 * `[data-next-payment]`: left empty, one radio per method the campaign offers, with the card fields under the card;
 * holding `[data-next-field]`, the page's own radios, minus those the campaign does not offer.
 */
export function bindPaymentWidget(engine: Engine, form: HTMLFormElement): () => void {
  const widgets = [...form.querySelectorAll<HTMLElement>('[data-next-payment]')];
  if (!widgets.length) return () => {};
  const methods = engine.getState().campaign?.available_payment_methods ?? [];
  const choice = paymentChoice(engine);
  const draw = (code: string, text: string) =>
    formMethod(
      code,
      text,
      code === 'paypal' ? paymentImage('payment-logos', code, 22) : undefined,
      code === 'card_token' ? cardFields() : undefined,
    );
  for (const widget of widgets) {
    if (!widget.querySelector(`[${FIELD_ATTR}]`)) {
      const drawn = methods.filter((m) => choice.supports(m.code));
      widget.replaceChildren(...drawn.map((m) => draw(paymentCode(m.code), m.label || m.code)));
      continue;
    }
    for (const radio of radiosIn(widget)) {
      if (choice.offers(radio.value)) continue;
      radio.hidden = true;
      const label = labelOf(radio);
      if (label) label.hidden = true;
    }
  }

  return () => {
    for (const widget of widgets) {
      for (const el of widget.querySelectorAll<HTMLElement>('[data-next-value]'))
        el.toggleAttribute('data-next-selected', choice.picked(el.getAttribute('data-next-value') ?? ''));
      for (const radio of radiosIn(widget))
        labelOf(radio)?.toggleAttribute('data-next-selected', choice.picked(radio.value));
      for (const fields of widget.querySelectorAll<HTMLElement>('.next-payment-fields'))
        collapse(fields, choice.picked('card_token'));
    }
  };
}

/** The campaign's express methods this page and this device can show, in `methodOrder` when the page gives one. */
function expressMethods(engine: Engine, express: Supported, methodOrder?: string[]): string[] {
  const offered = (engine.getState().campaign?.available_express_payment_methods ?? []).map((m) => paymentCode(m.code));
  return (methodOrder ? methodOrder.filter((m) => offered.includes(m)) : offered)
    .filter((m) => supports(express, m))
    .filter((m) => EXPRESS[m]?.available?.() !== false);
}

/** The express buttons, each with its own button from payment.js beside it when the method has one. */
export function bindExpress(engine: Engine, order: ExpressOrder, methodOrder: string[] | undefined): () => void {
  const containers = [
    ...document.querySelectorAll<HTMLElement>('[data-next-express-checkout="container"], [data-next-express]'),
  ];
  if (!containers.length) return () => {};
  const { express } = paymentConfig();
  const methods = expressMethods(engine, express, methodOrder);
  const campaign = engine.getState().campaign;
  const offered = campaign?.available_express_payment_methods ?? [];
  const envKey = campaign?.payment_env_key;
  const buttons: HTMLButtonElement[] = [];
  const natives: NativeWallet[] = [];

  for (const container of containers) {
    const host = container.querySelector('[data-next-express-checkout="buttons"]') ?? container;
    if (!methods.length) {
      container.style.display = 'none';
      continue;
    }
    for (const method of methods) {
      const look = EXPRESS[method] ?? otherExpress(method);
      const el = expressButton(method, look, offered);
      el.addEventListener('click', (e) => {
        e.preventDefault();
        if (el.disabled || el.classList.contains('next-loading')) return;
        el.classList.add('next-loading');
        void order.pay(method).finally(() => el.classList.remove('next-loading'));
      });
      host.append(el);
      buttons.push(el);
      const settings = express?.[method];
      if (!envKey || !look.native || settings?.flow === 'redirect') continue;
      const { button } = settings ?? {};
      natives.push(
        new NativeWallet({ method, name: look.native, envKey, fallback: el, order, button, log: engine.log }),
      );
    }
  }

  return () => {
    const { cart, checkout: state } = engine.getState();
    const empty = !Object.values(cart.groups).some((g) => g.lines.length);
    const busy = state?.status !== 'idle';
    for (const el of buttons) {
      el.disabled = empty || busy;
      el.classList.toggle('next-cart-empty', empty);
    }
    for (const native of natives) native.render(empty, busy);
  };
}
