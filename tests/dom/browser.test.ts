import { afterEach, describe, expect, it } from 'vitest';
import { browserOptions } from '../../src/dom/browser';

describe('browser', () => {
  afterEach(() => {
    for (const name of ['_axeid', '_fbc']) document.cookie = `${name}=; max-age=0`;
  });

  it('reads a cookie URL-decoded, and as it is when it is not valid encoding', () => {
    const { get } = browserOptions().cookies!;
    document.cookie = '_axeid=click%3A9';
    document.cookie = '_fbc=fb.1.%E0%A4%A';

    expect(get('_axeid')).toBe('click:9');
    expect(get('_fbc')).toBe('fb.1.%E0%A4%A');
    expect(get('_axart')).toBeUndefined();
  });
});
