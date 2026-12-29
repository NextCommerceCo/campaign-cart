import { I18N_RULES } from '../../../engine/display/texts';
import { FIELD_ATTR } from '../../form/fields';

export const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, key?: string) => {
  const el = Object.assign(document.createElement(tag), { className });
  if (key) el.setAttribute(FIELD_ATTR, key);
  return el;
};

type ImageFolder = 'payment-express' | 'payment-logos';

/** A method's picture from i18n-rules, `height` pixels high. */
export function paymentImage(folder: ImageFolder, code: string, height: number, alt = ''): HTMLImageElement {
  const image = document.createElement('img');
  image.src = `${I18N_RULES}/v1/${folder}/${code}.svg`;
  image.alt = alt;
  image.height = height;
  return image;
}

/** A method in `[data-next-payment]`: its radio and name, with a logo and its own fields when it has them. */
export function formMethod(code: string, text: string, logo?: HTMLElement, fields?: HTMLElement): HTMLElement {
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

  if (logo) {
    const span = element('span', 'next-payment-logo');
    logo.onerror = () => span.remove();
    span.append(logo);
    label.append(span);
  }

  el.append(label);
  if (fields) el.append(fields);
  return el;
}
