import { FIELD_ATTR } from '../../form/fields';

export const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, key?: string) => {
  const el = Object.assign(document.createElement(tag), { className });
  if (key) el.setAttribute(FIELD_ATTR, key);
  return el;
};

/** A method in `[data-next-payment]`: its radio and name, with a logo and its own fields when it has them. */
export function formMethod(code: string, text: string, logo?: string, fields?: HTMLElement): HTMLElement {
  const el = element('div', 'next-payment-method');
  el.setAttribute('data-next-value', code);
  const radio = Object.assign(element('input', 'next-payment-radio', 'payment_method'), {
    type: 'radio',
    name: 'payment_method',
    value: code,
  });
  const label = element('label', 'next-payment-option');
  label.append(radio, Object.assign(element('span', 'next-payment-label'), { textContent: text }));
  if (logo) label.append(Object.assign(element('span', 'next-payment-logo'), { innerHTML: logo }));
  el.append(label);
  if (fields) el.append(fields);
  return el;
}
