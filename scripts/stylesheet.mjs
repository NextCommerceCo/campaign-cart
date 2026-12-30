import { readFileSync } from 'node:fs';
import { transformWithEsbuild } from 'vite';

const LEGACY = 'src/compat/campaign-cart.css';
const LOOK = 'src/checkout/payment/payment.css';

/** `campaign-cart.css` as served: the 0.4.x stylesheet, then the default look of what the SDK draws. */
export async function stylesheet({ minify = true } = {}) {
  const look = readFileSync(LOOK, 'utf8');
  const built = minify ? (await transformWithEsbuild(look, LOOK, { loader: 'css', minify: true })).code : look;
  return readFileSync(LEGACY, 'utf8') + built;
}
