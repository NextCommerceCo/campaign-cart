import type { Scenario } from '../harness';

type Item = { item_name: string; price: number; quantity: number };

const accept = (items: Array<{ packageId: number; quantity: number }>) =>
  (window as unknown as { next: { addUpsell(o: object): Promise<unknown> } }).next.addUpsell({ items });

/** One accepted upsell is one `dl_upsell_purchase`, whatever it added, numbered by accept (#172). */
export const scenario: Scenario = async (t) => {
  await t.open('/olympus/checkout/');
  await t.fillCheckout();
  await t.pay();
  await t.arrive(/upsell-bundle-stepper\/\?ref_id=DEV/);

  await t.page.evaluate(accept, [
    { packageId: 3, quantity: 1 },
    { packageId: 7, quantity: 1 },
  ]);
  await t.page.click('[data-next-upsell-action="skip"]', { force: true });
  await t.arrive(/tier-pills\/\?ref_id=DEV/);
  const first = await t.event('dl_upsell_purchase');
  const items: Item[] = first?.ecommerce?.items ?? [];
  t.check(
    items.length === 2,
    '#172 the upsell that added two products is one dl_upsell_purchase with both',
    items.map((item) => item.item_name),
  );
  const total = Math.round(items.reduce((sum, item) => sum + item.price * item.quantity, 0) * 100) / 100;
  t.check(first?.ecommerce?.value === total, '#172 its value is the total of both', first?.ecommerce?.value, total);
  t.check(
    /-US1$/.test(first?.ecommerce?.transaction_id ?? ''),
    '#172 it is upsell 1',
    first?.ecommerce?.transaction_id,
  );

  await t.page.evaluate(accept, [{ packageId: 3, quantity: 1 }]);
  await t.page.click('[data-next-upsell-action="skip"]', { force: true });
  await t.arrive(/tier-cards\/\?ref_id=DEV/);
  await t.page.waitForTimeout(1500);
  const all = (await t.events()).filter((e) => e.event === 'dl_upsell_purchase');
  t.check(
    all.length === 2 && /-US2$/.test(all[1]?.ecommerce?.transaction_id ?? ''),
    '#172 the second accepted upsell is upsell 2, one push per accept',
    all.map((e) => [e.ecommerce?.transaction_id, e.ecommerce?.items?.length]),
  );
};
