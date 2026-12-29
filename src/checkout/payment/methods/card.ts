import type { CheckoutActions } from '../../state/checkout';
import { localeOf } from '../../../engine/display/format';
import type { Engine } from '../../../engine/engine';
import { showField } from '../../form/errors';
import { fieldControl, option } from '../../form/fields';
import { cardText, formText, refusedText, textOf } from '../../form/texts';
import { type FieldChange, loadPaymentJs, type NextPaymentInstance, type Validation } from '../script';
import { element } from './other';

declare const __VERSION__: string;

const CREDENTIALS_TTL = 60 * 60 * 1000;
const TOKENIZE_TIMEOUT = 30_000;
const FIELD_STYLE = {
  color: '#212529',
  fontSize: '.925rem',
  fontWeight: '400',
  width: '100%',
  height: '100%',
  fontFamily: 'system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif',
};

const PAGE_STYLE = {
  color: 'color',
  fontSize: 'font-size',
  fontWeight: 'font-weight',
  fontFamily: 'font-family',
  backgroundColor: 'background',
  padding: 'padding',
};

function pageStyle(host: HTMLElement, name: string): string {
  return getComputedStyle(host).getPropertyValue(`--next-card-${name}`).trim();
}

function fieldStyle(host: HTMLElement): Record<string, string> {
  const style: Record<string, string> = { ...FIELD_STYLE };
  for (const [key, name] of Object.entries(PAGE_STYLE)) {
    const value = pageStyle(host, name);
    if (value) style[key] = value;
  }
  return style;
}

function monthNames(locale: string): string[] {
  const names = (tag: string) => {
    const format = new Intl.DateTimeFormat(tag, { month: 'long', timeZone: 'UTC' });
    return Array.from({ length: 12 }, (_, i) => format.format(new Date(Date.UTC(2000, i, 1))));
  };
  try {
    return names(locale);
  } catch {
    return names('en');
  }
}

/** The digits of a typed expiry, the month with its leading zero: "5", "1/" and "12 / 30" → "05", "01", "1230". */
const expiryDigits = (text: string) => (/^\s*(\d\s*\/|[2-9])/.test(text) ? '0' : '') + text.replace(/\D/g, '');

/** `card.expiry` as typed: "MM/YY", "MM / YY" or "MM/YYYY". */
function parseExpiry(text: string): { month: string; year: string } | undefined {
  const match = /^(0[1-9]|1[012])(\d\d|\d{4})$/.exec(expiryDigits(text));
  return match ? { month: match[1]!, year: match[2]!.padStart(4, '20') } : undefined;
}

/** `card.expiry` while it is typed: digits only, and " / " after the month. */
const maskExpiry = (text: string) => expiryDigits(text).slice(0, 6).replace(/../, '$& / ');

function fillSelects(month: HTMLSelectElement | null, year: HTMLSelectElement | null, locale: string): void {
  if (month && month.options.length <= 1) {
    month.append(
      ...monthNames(locale).map((m, i) =>
        option(`(${String(i + 1).padStart(2, '0')}) ${m}`, String(i + 1).padStart(2, '0')),
      ),
    );
  }
  if (year && year.options.length <= 1) {
    const now = new Date().getFullYear();
    year.append(...Array.from({ length: 20 }, (_, i) => option(String(now + i), String(now + i))));
  }
}

interface Expiry {
  month(): string;
  year(): string;
  /** Adds the expiry's problems to `errors` under `month` / `year`. */
  check(errors: Map<string, string>): void;
  render(errors: Map<string, string>): void;
  /** Calls `fn` with the error keys a change clears. */
  onChange(fn: (cleared: string[]) => void): void;
}

/** The card's expiry: the `exp-month` + `exp-year` selects, or one `card.expiry` text input. */
function bindExpiry(form: HTMLFormElement, locale = 'en'): Expiry {
  const text = fieldControl<HTMLInputElement>(form, 'cc-expiry');
  const month = text ? null : fieldControl<HTMLSelectElement>(form, 'exp-month', 'cc-month');
  const year = text ? null : fieldControl<HTMLSelectElement>(form, 'exp-year', 'cc-year');
  fillSelects(month, year, locale);
  const typed = () => (text ? parseExpiry(text.value) : undefined);
  const monthOf = () => (text ? (typed()?.month ?? '') : (month?.value ?? ''));
  const yearOf = () => (text ? (typed()?.year ?? '') : (year?.value ?? ''));

  return {
    month: monthOf,
    year: yearOf,
    check(errors) {
      const now = new Date();
      if (text && !typed()) errors.set('month', cardText('expiry'));
      if (!text && !monthOf()) errors.set('month', cardText('month'));
      if (!text && !yearOf()) errors.set('year', cardText('year'));
      const [m, y] = [Number(monthOf()), Number(yearOf())];
      const past = y === now.getFullYear() ? m < now.getMonth() + 1 : !!text && y < now.getFullYear();
      if (monthOf() && yearOf() && past) errors.set('month', cardText('expired'));
    },
    render(errors) {
      if (text) {
        const problems = [errors.get('month'), errors.get('year')].filter(Boolean);
        showField(text, 'expiry', problems.length ? 'error' : 'neutral', problems.join('. '));
        return;
      }
      for (const [el, field] of [
        [month, 'month'],
        [year, 'year'],
      ] as const) {
        if (el) showField(el, field, errors.has(field) ? 'error' : 'neutral', errors.get(field));
      }
    },
    onChange(fn) {
      month?.addEventListener('change', () => fn(['month']));
      year?.addEventListener('change', () => fn(['year']));
      text?.addEventListener('input', (e) => {
        const deleting = (e as InputEvent).inputType?.startsWith('delete');
        if (text.selectionStart === text.value.length && !deleting) text.value = maskExpiry(text.value);
        fn(['month', 'year']);
      });
    },
  };
}

/** The card's fields in `[data-next-payment]`: the number and security code's containers, and the expiry input. */
export function cardFields(): HTMLElement {
  const expiry = Object.assign(element('input', 'next-payment-field', 'card.expiry'), {
    type: 'text',
    inputMode: 'numeric',
    autocomplete: 'cc-exp',
    placeholder: 'MM / YY',
    maxLength: 9,
    required: true,
  });
  const fields = element('div', 'next-payment-fields');
  fields.append(
    element('div', 'next-payment-field', 'card.number'),
    element('div', 'next-payment-field', 'card.cvv'),
    expiry,
  );
  return fields;
}

type HostedField = 'number' | 'cvv';
type HostedFields = ReadonlyArray<readonly [HTMLElement, HostedField]>;
type Pending = { resolve: (token: string) => void; reject: (err: Error) => void; timer: ReturnType<typeof setTimeout> };

/** What payment.js draws the two fields with: the page's texts, and the style their containers ask for. */
function hostedFieldOptions(hosts: HostedFields): object {
  const placeholder = pageStyle(hosts[0]![0], 'placeholder-color');
  return {
    numberEl: 'spreedly-number',
    cvvEl: 'spreedly-cvv',
    numberFormat: 'prettyFormat',
    labels: {
      number: textOf('payment.card.number.label', 'Card Number'),
      cvv: textOf('payment.card.cvv.label', 'Security Code'),
    },
    placeholder: {
      number: textOf('payment.card.number.placeholder', 'Card Number'),
      cvv: textOf('payment.card.cvv.placeholder', 'CVV *'),
    },
    titles: {
      number: textOf('payment.card.number.title', 'Enter your card number'),
      cvv: textOf('payment.card.cvv.title', 'Enter your Security Code'),
    },
    styling: {
      ...Object.fromEntries(hosts.map(([el, field]) => [field, fieldStyle(el)])),
      ...(placeholder && { placeholder: { color: placeholder } }),
    },
  };
}

/**
 * The card: payment.js's number and security code fields in the page's containers, and the expiry beside them.
 * `render`, `focus`, `check` and `tokenize` keep their `this`, so the checkout can hand them on.
 */
export class Card {
  private errors = new Map<string, string>();
  private valid = { number: false, cvv: false };
  private focused = { number: false, cvv: false };
  /** The hosted field emptied the security code (after three minutes), or refused one it reported typed, until it is typed again. */
  private cvvCleared = false;
  private expiry: Expiry;
  private instance?: NextPaymentInstance;
  private loadedAt = 0;
  private pending?: Pending;

  constructor(
    private engine: Engine,
    private checkout: CheckoutActions,
    private form: HTMLFormElement,
    private hosts: HostedFields,
    private envKey: string,
  ) {
    for (const [el, field] of hosts) {
      el.id = `spreedly-${field}`;
      el.setAttribute('data-spreedly', field);
      el.classList.add('spreedly-field-transition');
    }
    this.expiry = bindExpiry(form, localeOf(engine.getState()));
    this.expiry.onChange((cleared) => {
      cleared.forEach((key) => this.errors.delete(key));
      this.changed();
    });
    form.classList.add('next-loading-spreedly');
    void this.load(false).catch(() => form.classList.remove('next-loading-spreedly'));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && this.loadedAt && this.stale()) this.reload();
    });
  }

  readonly render = (): void => {
    for (const [el, field] of this.hosts) {
      const text = this.errors.get(field);
      showField(el, field, text ? 'error' : this.valid[field] ? 'valid' : 'neutral', text);
      el.classList.toggle('next-focused', this.focused[field]);
      el.classList.toggle('has-focus', this.focused[field]);
    }
    this.expiry.render(this.errors);
  };

  /** Brings the first hosted field with an error into view; `false` when none has one. */
  readonly focus = (): boolean => {
    const host = this.hosts.find(([, field]) => this.errors.has(field))?.[0];
    host?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    host?.querySelector('iframe')?.focus();
    return !!host;
  };

  readonly check = (): void => {
    this.errors.clear();
    if (!this.valid.number) this.errors.set('number', cardText('number'));
    if (!this.valid.cvv) this.errors.set('cvv', cardText(this.cvvCleared ? 'cvv_cleared' : 'cvv'));
    this.expiry.check(this.errors);
    this.render();
  };

  /** The card's token from payment.js; rejects with what to show when the card is not ready or is refused. */
  readonly tokenize = (): Promise<string> => {
    const { errors, expiry } = this;
    errors.clear();
    expiry.check(errors);
    if (this.cvvCleared) errors.set('cvv', cardText('cvv_cleared'));
    this.render();
    if (errors.size) return Promise.reject(new Error([...errors.values()].join('. ')));
    if (!this.instance || this.stale()) {
      this.reload();
      return Promise.reject(new Error(formText({ code: 'card_expired' })));
    }
    const { fields } = this.engine.getState().checkout!;
    const names = { first_name: fields.first_name ?? '', last_name: fields.last_name ?? '' };
    const card = {
      full_name: `${names.first_name} ${names.last_name}`.trim(),
      ...names,
      month: expiry.month(),
      year: expiry.year(),
    };
    const metadata = {
      source: 'next-campaign-cart',
      sdk_version: __VERSION__,
      campaign_id: String(this.engine.getState().campaign!.id),
      page: location.origin + location.pathname,
    };
    return new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => this.settle(undefined, 'Credit card tokenization timed out'), TOKENIZE_TIMEOUT);
      this.pending = { resolve, reject, timer };
      this.instance!.submit(card, { metadata });
    });
  };

  private changed(): void {
    const { valid, expiry } = this;
    if (valid.number && valid.cvv && expiry.month() && expiry.year()) this.checkout.paymentReady();
    this.render();
  }

  private clearCvv(): void {
    this.cvvCleared = true;
    this.valid.cvv = false;
    this.errors.set('cvv', cardText('cvv_cleared'));
  }

  /** A field of payment.js was typed in, focused or left. */
  private fieldChanged(state?: FieldChange): void {
    const { errors, valid, focused } = this;
    const field = state?.field;
    if (field !== 'number' && field !== 'cvv') return;
    const emptied = valid.cvv && state?.cvvLength === 0 && !focused.cvv;
    if (typeof state?.validNumber === 'boolean') valid.number = state.validNumber;
    if (typeof state?.validCvv === 'boolean') valid.cvv = state.validCvv;
    if (state?.action === 'input' && !(field === 'cvv' && this.cvvCleared && state.cvvLength === 0)) {
      errors.delete(field);
      if (field === 'cvv') this.cvvCleared = false;
    }
    if (emptied) this.clearCvv();
    if (state?.action === 'focus' || state?.action === 'blur') focused[field] = state.action === 'focus';
    this.changed();
  }

  /** payment.js checked the card and refused some of it. */
  private refused(payload?: Validation): void {
    for (const e of payload?.errors ?? []) {
      const field = e.attribute === 'month' || e.attribute === 'year' || e.attribute === 'cvv' ? e.attribute : 'number';
      if (field === 'cvv' && (this.valid.cvv || this.cvvCleared)) this.clearCvv();
      else this.errors.set(field, e.message ?? refusedText(field));
    }
    if (this.errors.size) this.settle(undefined, [...this.errors.values()].join('. '));
  }

  private failed(error: unknown): void {
    const { message, reason } = (error ?? {}) as { message?: unknown; reason?: unknown };
    if (reason !== undefined && /cvv/i.test(`${String(message)} ${String(reason)}`)) {
      this.clearCvv();
      this.render();
      return this.settle(undefined, cardText('cvv_cleared'));
    }
    this.settle(undefined, typeof message === 'string' ? message : undefined);
  }

  private tokenized(result: unknown): void {
    const token = (result as { tokenResponse?: { payment_method?: { token?: unknown } } } | undefined)?.tokenResponse
      ?.payment_method?.token;
    this.settle(typeof token === 'string' && token ? token : undefined);
  }

  /** Ends the token request that is waiting, with the token or with what to show. */
  private settle(token?: string, error?: string): void {
    const { pending } = this;
    if (!pending) return;
    clearTimeout(pending.timer);
    if (token) pending.resolve(token);
    else pending.reject(new Error(error ?? formText({ code: 'card' })));
    this.pending = undefined;
    this.render();
  }

  /** payment.js's credentials last an hour: a card left open longer is loaded again. */
  private stale(): boolean {
    return Date.now() - this.loadedAt > CREDENTIALS_TTL;
  }

  private reload(): void {
    void this.load(true).catch(() => {});
  }

  private async load(fresh: boolean): Promise<void> {
    await loadPaymentJs(this.envKey, fresh);
    this.loadedAt = Date.now();
    const NextPayment = window.NextPayment;
    if (!NextPayment) return;
    this.instance?.destroy();
    const instance = new NextPayment(hostedFieldOptions(this.hosts));
    instance.onReady = () => this.form.classList.remove('next-loading-spreedly');
    instance.onFieldStateChange = (state) => this.fieldChanged(state);
    instance.onValidation = (payload) => this.refused(payload);
    instance.onError = (error) => this.failed(error);
    instance.onTokenized = (result) => this.tokenized(result);
    this.instance = instance;
  }
}

export function bindCard(engine: Engine, checkout: CheckoutActions, form: HTMLFormElement): Card | undefined {
  const number = fieldControl(form, 'cc-number');
  const cvv = fieldControl(form, 'cvv');
  const campaign = engine.getState().campaign;
  if (!number || !cvv || !campaign?.payment_env_key) return undefined;
  const hosts = [
    [number, 'number'],
    [cvv, 'cvv'],
  ] as const;
  return new Card(engine, checkout, form, hosts, campaign.payment_env_key);
}
