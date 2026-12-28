import type { Engine } from '../../engine/engine';
import { paymentCode, paymentLabel, type OfferedMethod } from '../../engine/order/payment';
import { EXPRESS_BUTTONS } from './logos';
import { paymentConfig, supports, type MethodSettings } from './config';
import { mountNative, type NativeOrder } from './native';

/** The payment.js class of each method whose payment sheet opens on the page. */
const NATIVE: Record<string, string> = { apple_pay: 'NextApplePay' };

/** A method's button: its logo, or its name for a method the SDK has no logo for. */
function button(method: string, offered: OfferedMethod[]): HTMLButtonElement {
  const look = EXPRESS_BUTTONS[method];
  const el = document.createElement('button');
  el.type = 'button';
  el.className = `payment-btn ${look?.className ?? `cc-${method.replace(/_/g, '-')}`}`;
  el.setAttribute('data-next-express-checkout', method);
  el.setAttribute('data-action', 'submit');
  const logo = Object.assign(
    document.createElement('div'),
    look
      ? { className: look.logoClass, innerHTML: look.svg }
      : { className: 'payment-btn__label', textContent: paymentLabel(method, offered) },
  );
  const spinner = Object.assign(document.createElement('div'), {
    className: 'payment-btn-spinner',
    innerHTML: '<div class="spinner"></div>',
  });
  spinner.setAttribute('next-slot', 'spinner');
  el.append(logo, spinner);
  return el;
}

export function expressMethods(engine: Engine, order?: string[]): string[] {
  const offered = (engine.getState().campaign?.available_express_payment_methods ?? []).map((m) => paymentCode(m.code));
  const { express } = paymentConfig();
  const methods = (order ? order.filter((m) => offered.includes(m)) : offered).filter((m) => supports(express, m));
  const android = /android/i.test(navigator.userAgent);
  return methods.filter((m) => !(m === 'apple_pay' && android));
}

/** The method's own button beside `fallback`, which it replaces once it can pay, at the size the page gave `fallback`. */
function nativeButton(
  method: string,
  envKey: string,
  fallback: HTMLButtonElement,
  order: NativeOrder,
  settings: MethodSettings = {},
): HTMLElement {
  const host = document.createElement('div');
  host.className = `next-native-pay cc-${method.replace(/_/g, '-')}-native`;
  host.setAttribute('data-next-express-native', method);
  host.style.display = 'none';
  const ready = () => {
    const { flex } = getComputedStyle(fallback);
    Object.assign(host.style, { display: '', width: '100%', flex, height: `${fallback.offsetHeight || 48}px` });
    fallback.style.display = 'none';
  };
  mountNative(method, NATIVE[method]!, envKey, host, order, ready, settings.button);
  return host;
}

export interface ExpressOrder extends NativeOrder {
  pay(method: string): Promise<void>;
}

export function bindExpress(engine: Engine, pay: ExpressOrder, order: string[] | undefined): () => void {
  const containers = [
    ...document.querySelectorAll<HTMLElement>('[data-next-express-checkout="container"], [data-next-express]'),
  ];
  if (!containers.length) return () => {};
  const methods = expressMethods(engine, order);
  const campaign = engine.getState().campaign;
  const offered = campaign?.available_express_payment_methods ?? [];
  const envKey = campaign?.payment_env_key;
  const { express } = paymentConfig();
  const buttons: HTMLButtonElement[] = [];
  const natives: HTMLElement[] = [];

  for (const container of containers) {
    const host = container.querySelector('[data-next-express-checkout="buttons"]') ?? container;
    if (!methods.length) {
      container.style.display = 'none';
      continue;
    }
    for (const method of methods) {
      const el = button(method, offered);
      el.addEventListener('click', (e) => {
        e.preventDefault();
        if (el.disabled) return;
        el.classList.add('next-loading');
        void pay.pay(method).finally(() => el.classList.remove('next-loading'));
      });
      host.append(el);
      buttons.push(el);
      if (envKey && NATIVE[method] && express?.[method]?.flow !== 'redirect') {
        natives.push(nativeButton(method, envKey, el, pay, express?.[method]));
        el.after(natives.at(-1)!);
      }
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
    for (const el of natives) {
      el.style.pointerEvents = empty || busy ? 'none' : '';
      el.classList.toggle('next-cart-empty', empty);
    }
  };
}
