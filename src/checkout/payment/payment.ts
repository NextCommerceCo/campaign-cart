import type { CheckoutActions } from '../state/checkout';
import type { Scope } from '../state/rules';
import type { Engine } from '../../engine/engine';
import { PAYMENT_METHODS, paymentCode, paymentLabel, type OfferedMethod } from '../../engine/order/payment';
import { FIELD_ATTR, FIELDS, rawName } from '../form/fields';
import { applePay, NativeWallet } from './express/apple-pay';
import { googlePay } from './express/google-pay';
import { link } from './express/link';
import { expressButton, otherExpress, type ExpressMethod, type ExpressOrder } from './express/other';
import { paypal } from './express/paypal';
import { shopPay } from './express/shop-pay';
import { cardFields } from './methods/card';
import { brandIcons, formMethod, methodIcon, redirectNote } from './methods/other';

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
  brands?: string[];
}

/** The methods a page supports, by code; `undefined` when the page lists none, which is every method. */
type Supported = Record<string, MethodSettings> | undefined;

function supported(list: unknown): Supported {
  if (!list || typeof list !== 'object' || Array.isArray(list)) return undefined;

  return Object.fromEntries(
    Object.entries(list).map(([code, settings]) => [paymentCode(code), (settings ?? {}) as MethodSettings]),
  );
}

function paymentConfig(): { form: Supported; express: Supported } {
  const config = (window as { nextConfig?: { paymentConfig?: Record<string, unknown> } }).nextConfig?.paymentConfig;

  return { form: supported(config?.paymentMethods), express: supported(config?.expressPaymentMethods) };
}

const supports = (list: Supported, method: string): boolean => !list || paymentCode(method) in list;

/** `false` for a wallet this device cannot pay with. */
const onDevice = (method: string): boolean => EXPRESS[paymentCode(method)]?.available?.() !== false;

const offers = (offered: OfferedMethod[], method: string): boolean =>
  offered.some((m) => paymentCode(m.code) === paymentCode(method));

const opensHere = (offered: OfferedMethod[], method: string): boolean =>
  offered.some((m) => m.native === true && paymentCode(m.code) === paymentCode(method));

const isCard = (m: OfferedMethod) => paymentCode(m.code) === 'card_token';
const cardFirst = (a: OfferedMethod, b: OfferedMethod) => Number(isCard(b)) - Number(isCard(a));

const FORM_METHODS = Object.keys(PAYMENT_METHODS).filter((code) => code !== 'saved_card' && code !== 'external');

/** Debug mode draws every payment method on this tab; `shownOnly` keeps the added ones from an order. */
export const showsAll = (engine: Engine, checkout: CheckoutActions): boolean => engine.debug && checkout.allPayments;

/** A method the debug panel drew and the campaign does not offer: logged, and never paid with. */
export function shownOnly(engine: Engine, checkout: CheckoutActions, method = '', express = false): boolean {
  const campaign = engine.getState().campaign;
  const offered = express ? campaign?.available_express_payment_methods : campaign?.available_payment_methods;
  if (!method || !showsAll(engine, checkout) || offers(offered ?? [], method)) return false;

  engine.log.warn(`${method} is drawn by the debug panel and not offered by the campaign: no order sent`);
  return true;
}

/** What a wallet picked in the form checks: its `validate`, else what `legacy` says; `null` checks nothing. */
export function walletChecks(method: string | undefined, legacy?: () => Scope | null | undefined) {
  const validate = paymentConfig().form?.[method ?? '']?.validate;
  return validate === undefined ? legacy?.() : validate === 'none' ? null : validate;
}

interface PaymentChoice {
  /** The page supports the method. */
  supports(value: string): boolean;
  /** The campaign offers the method, and the page supports it. */
  offers(value: string): boolean;
  picked(value: string): boolean;
}

function paymentChoice(engine: Engine, all: boolean): PaymentChoice {
  const offered = engine.getState().campaign?.available_payment_methods?.map((m) => paymentCode(m.code)) ?? [];
  const { form } = paymentConfig();

  return {
    supports: (value) => all || (onDevice(value) && supports(form, value)),
    offers: (value) =>
      all || (onDevice(value) && supports(form, value) && (!offered.length || offered.includes(paymentCode(value)))),
    picked: (value) => paymentCode(value) === engine.getState().checkout?.paymentMethod,
  };
}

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
  const choice = paymentChoice(engine, showsAll(engine, checkout));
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

  for (const radio of radios) {
    radio.addEventListener('change', () => radio.checked && checkout.setPaymentMethod(radio.value));
  }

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
export function bindPaymentWidget(engine: Engine, form: HTMLFormElement, all = false): () => void {
  const widgets = [...form.querySelectorAll<HTMLElement>('[data-next-payment]')];
  if (!widgets.length) return () => {};

  const offered = engine.getState().campaign?.available_payment_methods ?? [];
  const methods = all ? FORM_METHODS.map((code) => ({ code, label: paymentLabel(code, offered) })) : offered;
  const choice = paymentChoice(engine, all);

  const draw = (code: string, text: string) =>
    code === 'card_token'
      ? formMethod(code, text, brandIcons(paymentConfig().form?.card_token?.brands), cardFields())
      : formMethod(code, text, [methodIcon(code)], redirectNote(text, methodIcon(code)));

  for (const widget of widgets) {
    if (!widget.querySelector(`[${FIELD_ATTR}]`)) {
      const drawn = methods.filter((m) => choice.supports(m.code)).sort(cardFirst);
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
    const card = choice.picked('card_token');

    for (const widget of widgets) {
      for (const el of widget.querySelectorAll<HTMLElement>('[data-next-value]')) {
        el.toggleAttribute('data-next-selected', choice.picked(el.getAttribute('data-next-value') ?? ''));
      }

      for (const radio of radiosIn(widget)) {
        labelOf(radio)?.toggleAttribute('data-next-selected', choice.picked(radio.value));
      }

      for (const fields of widget.querySelectorAll<HTMLElement>('.next-payment-fields')) {
        collapse(fields, card);
      }

      for (const note of widget.querySelectorAll<HTMLElement>('.next-payment-note')) {
        collapse(note, note.parentElement!.hasAttribute('data-next-selected'));
      }
    }
  };
}

/** In `methodOrder` when the page gives one. */
function expressMethods(engine: Engine, express: Supported, methodOrder?: string[], all = false): string[] {
  if (all) return Object.keys(EXPRESS);

  const offered = (engine.getState().campaign?.available_express_payment_methods ?? []).map((m) => paymentCode(m.code));
  const ordered = methodOrder ? methodOrder.filter((m) => offered.includes(m)) : offered;

  return ordered.filter((m) => supports(express, m) && onDevice(m));
}

export function bindExpress(
  engine: Engine,
  order: ExpressOrder,
  methodOrder: string[] | undefined,
  all = false,
): () => void {
  const containers = [
    ...document.querySelectorAll<HTMLElement>('[data-next-express-checkout="container"], [data-next-express]'),
  ];
  if (!containers.length) return () => {};

  const { express } = paymentConfig();
  const campaign = engine.getState().campaign;
  const offered = campaign?.available_express_payment_methods ?? [];
  const envKey = campaign?.payment_env_key;
  const methods = expressMethods(engine, express, methodOrder, all);

  const buttons: HTMLButtonElement[] = [];
  const natives: NativeWallet[] = [];

  const add = (host: Element, method: string): void => {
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
    if (!envKey || !look.native || settings?.flow === 'redirect' || !opensHere(offered, method)) return;

    natives.push(
      new NativeWallet({
        method,
        name: look.native,
        envKey,
        fallback: el,
        order,
        button: settings?.button,
        log: engine.log,
      }),
    );
  };

  for (const container of containers) {
    if (!methods.length) {
      container.style.display = 'none';
      continue;
    }

    const host = container.querySelector('[data-next-express-checkout="buttons"]') ?? container;
    for (const method of methods) add(host, method);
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
