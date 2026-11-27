import type { Scenario } from '../harness';

const ADDRESS = '[data-next-checkout-field="address1"]';

const open = () =>
  [...document.querySelectorAll<HTMLElement>('.pac-container-nextcommerce')].filter(
    (box) => box.style.display === 'block',
  ).length;

/** Suggestions that arrive after the shopper left the address field stay closed (#168). */
export const scenario: Scenario = async (t) => {
  await t.open('/olympus/checkout/');
  await t.page.click(ADDRESS);
  await t.page.keyboard.type('1 Main');
  await t.page.keyboard.press('Tab');
  await t.page.waitForTimeout(1500);
  t.check(
    (await t.page.evaluate(open)) === 0,
    '#168 no suggestions open after the field is left',
    await t.page.evaluate(open),
  );

  await t.page.click(ADDRESS);
  await t.page.waitForSelector('.pac-item-nextcommerce', { timeout: 5000 });
  t.check((await t.page.evaluate(open)) === 1, '#168 they open when the shopper returns to the field');
};
