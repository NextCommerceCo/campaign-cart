import { showField } from '../form/errors';
import { fieldControl, option } from '../form/fields';
import { cardText } from '../form/texts';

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
export function parseExpiry(text: string): { month: string; year: string } | undefined {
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

export interface Expiry {
  month(): string;
  year(): string;
  /** Adds the expiry's problems to `errors` under `month` / `year`. */
  check(errors: Map<string, string>): void;
  render(errors: Map<string, string>): void;
  /** Calls `fn` with the error keys a change clears. */
  onChange(fn: (cleared: string[]) => void): void;
}

/** The card's expiry: the `exp-month` + `exp-year` selects, or one `card.expiry` text input. */
export function bindExpiry(form: HTMLFormElement, locale = 'en'): Expiry {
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
        if (text.selectionStart === text.value.length && (e as InputEvent).inputType?.[0] !== 'd')
          text.value = maskExpiry(text.value);
        fn(['month', 'year']);
      });
    },
  };
}
