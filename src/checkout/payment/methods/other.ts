import { I18N_RULES } from '../../../engine/display/texts';
import { FIELD_ATTR } from '../../form/fields';
import { textOf } from '../../form/texts';

export const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, key?: string) => {
  const el = Object.assign(document.createElement(tag), { className });
  if (key) el.setAttribute(FIELD_ATTR, key);
  return el;
};

type ImageFolder = 'payment-express' | 'payment-icons';

/** A method's picture from i18n-rules, `height` pixels high. */
export function paymentImage(folder: ImageFolder, code: string, height: number, alt = ''): HTMLImageElement {
  const image = document.createElement('img');
  image.src = `${I18N_RULES}/v1/${folder}/${code}.svg`;
  image.alt = alt;
  image.height = height;
  return image;
}

function iconOf(image: HTMLElement): HTMLElement {
  const span = element('span', 'next-payment-icon');
  image.onerror = () => span.remove();
  span.append(image);
  return span;
}

/** What a method paid at its own page shows under its name while it is picked: its icon and two lines. */
export function redirectNote(name: string, icon: HTMLElement): HTMLElement {
  const line = (className: string, key: string, english: string) => {
    const p = element('p', className);
    p.textContent = textOf(key, english).replace('{method}', name);
    return p;
  };

  const note = element('div', 'next-payment-note');
  note.append(
    iconOf(icon),
    line('next-payment-note-title', 'payment.redirect.title', 'Continue to {method} to pay'),
    line(
      'next-payment-note-text',
      'payment.redirect.note',
      'You approve the payment at {method}, then come back here.',
    ),
  );
  return note;
}

/** A method in `[data-next-payment]`: its radio and name, with an icon, and its fields or note under them. */
export function formMethod(code: string, text: string, icon?: HTMLElement, body?: HTMLElement): HTMLElement {
  const el = element('div', 'next-payment-method');
  el.setAttribute('data-next-value', code);

  const radio = element('input', 'next-payment-radio', 'payment_method');
  radio.type = 'radio';
  radio.name = 'payment_method';
  radio.value = code;

  const name = element('span', 'next-payment-label');
  name.textContent = text;

  const label = element('label', 'next-payment-option');
  label.append(radio, name);

  if (icon) label.append(iconOf(icon));

  el.append(label);
  if (body) el.append(body);
  return el;
}
