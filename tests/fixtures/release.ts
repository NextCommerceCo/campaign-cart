import { afterEach } from 'vitest';

/** After each test, takes back what it left on the window all of a file's tests share: document listeners, observers and timers. */
export function releasePageAfterEach(): void {
  const undo: Array<() => void> = [];
  const listen = document.addEventListener.bind(document);
  document.addEventListener = (...args: Parameters<typeof listen>) => {
    undo.push(() => document.removeEventListener(...args));
    listen(...args);
  };
  const Observer = MutationObserver;
  window.MutationObserver = globalThis.MutationObserver = class extends Observer {
    constructor(callback: MutationCallback) {
      super(callback);
      undo.push(() => this.disconnect());
    }
  };
  for (const set of ['setTimeout', 'setInterval'] as const) {
    const real = globalThis[set] as (fn: () => void, ms?: number) => unknown;
    const tracked = (fn: () => void, ms?: number) => {
      const id = real(fn, ms);
      undo.push(() => clearTimeout(id as number));
      return id;
    };
    Object.assign(window, { [set]: tracked });
    Object.assign(globalThis, { [set]: tracked });
  }
  afterEach(() => undo.splice(0).forEach((fn) => fn()));
}
