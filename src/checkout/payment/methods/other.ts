import { I18N_RULES } from '../../../engine/display/texts';
import { FIELD_ATTR } from '../../form/fields';

export const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, key?: string) => {
  const el = Object.assign(document.createElement(tag), { className });
  if (key) el.setAttribute(FIELD_ATTR, key);
  return el;
};

/** A method's picture from i18n-rules, drawn `height` pixels high. */
export const paymentImage = (folder: 'payment-express' | 'payment-logos', code: string, height: number, alt = '') =>
  Object.assign(document.createElement('img'), { src: `${I18N_RULES}/v1/${folder}/${code}.svg`, alt, height });

/** A method in `[data-next-payment]`: its radio and name, with a logo and its own fields when it has them. */
export function formMethod(code: string, text: string, logo?: HTMLElement, fields?: HTMLElement): HTMLElement {
  const el = element('div', 'next-payment-method');
  el.setAttribute('data-next-value', code);
  const radio = Object.assign(element('input', 'next-payment-radio', 'payment_method'), {
    type: 'radio',
    name: 'payment_method',
    value: code,
  });
  const label = element('label', 'next-payment-option');
  label.append(radio, Object.assign(element('span', 'next-payment-label'), { textContent: text }));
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
