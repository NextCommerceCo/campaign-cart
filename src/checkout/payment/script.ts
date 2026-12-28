export type FieldChange = {
  field?: string;
  action?: string;
  validNumber?: boolean;
  validCvv?: boolean;
  cvvLength?: number;
};
export type Validation = { errors?: Array<{ attribute?: string; message?: string }> };

export interface NextPaymentInstance {
  onReady: () => void;
  onFieldStateChange: (state?: FieldChange) => void;
  onValidation: (payload?: Validation) => void;
  onError: (error: unknown) => void;
  onTokenized: (result: unknown) => void;
  submit(card: Record<string, string>, params: { metadata: Record<string, string> }): void;
  destroy(): void;
}

declare global {
  interface Window {
    NextPayment?: new (options: object) => NextPaymentInstance;
  }
}

const SCRIPT = 'https://payments.29next.com/js/v1/payment.js';

let script: Promise<void> | undefined;

/** payment.js of the campaign's store: the card fields and the wallet buttons. */
export function loadPaymentJs(envKey: string, fresh: boolean): Promise<void> {
  if (fresh) {
    delete window.NextPayment;
    script = undefined;
  } else if (window.NextPayment) return Promise.resolve();
  script ??= new Promise<void>((resolve, reject) => {
    const el = document.createElement('script');
    el.src = `${SCRIPT}?env_key=${encodeURIComponent(envKey)}${fresh ? `&reload=${Date.now()}` : ''}`;
    el.async = true;
    el.onload = () => (window.NextPayment ? resolve() : reject(new Error('payment.js loaded without NextPayment')));
    el.onerror = () => reject(new Error('payment.js failed to load'));
    document.head.append(el);
  }).catch((err: unknown) => {
    script = undefined;
    throw err;
  });
  return script;
}
