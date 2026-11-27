import type { EventName } from '../engine/events/bus';
import type { Order, OrderItem } from '../engine/events/orders';
import { appliedCodes, paidLineId, publicOrder, purchaseId, upsellId } from '../engine/order/order';
import type { ApiOrder, ApiOrderLine } from '../engine/types';
import type { Handlers, Report } from './report';

export function orderReports({ engine, emit, skip, once }: Report): Handlers {
  const rawOrder = (refId: string): ApiOrder | undefined => {
    const order = engine.getState().order?.order;
    return order?.ref_id === refId ? order : undefined;
  };

  const orderOf = (raw: ApiOrder): Order => publicOrder(raw, appliedCodes(raw, engine.getState().order?.coupon));

  /** True the first time for this order in this browser. */
  const firstPurchase = (raw: ApiOrder) => once('browser', `purchase:${purchaseId(raw)}`);

  /** The line was in the order when it was paid: `order.paid` keeps its `is_upsell` lines of then in the ledger. */
  const paidWith = (raw: ApiOrder, line: ApiOrderLine) =>
    !line.is_upsell || !once.sent('browser', purchaseId(raw)) || once.sent('browser', paidLineId(raw, line));

  const sendPurchase = (raw: ApiOrder, why: { trigger: EventName; reason: string }) => {
    const paid = { ...raw, lines: (raw.lines ?? []).filter((l) => paidWith(raw, l)) };
    emit('checkout_completed', orderOf(paid), { ...why, id: purchaseId(raw) });
  };

  /** order.paid came on an earlier page, such as the checkout, that was left before checkout_completed was sent. */
  const purchaseOwed = (raw: ApiOrder) => {
    const onThisPage =
      !once.sent('browser', purchaseId(raw)) || engine.getState().order?.paidOrder?.ref_id === raw.ref_id;
    if (raw.payment_complete_url || onThisPage || !firstPurchase(raw)) return;
    sendPurchase(raw, {
      trigger: 'order.loaded',
      reason: 'order.paid came on an earlier page that was left before checkout_completed was sent',
    });
  };

  /**
   * The lines added after the order was paid, one group per accepted upsell, in the order's line order. Lines
   * no accept of this tab recorded form one group of those already sent and one of the new.
   */
  const upsellsOf = (raw: ApiOrder, order: Order) => {
    const recorded = engine.getState().order?.upsells ?? [];
    const groups = new Map<string, { ids: string[]; lines: OrderItem[] }>();
    (raw.lines ?? []).forEach((line, i) => {
      if (paidWith(raw, line)) return;
      const id = upsellId(raw, line);
      const accept = recorded.findIndex((ids) => ids.includes(id));
      const key = accept >= 0 ? `accept:${accept}` : once.sent('browser', id) ? 'sent' : 'new';
      const group = groups.get(key) ?? { ids: [], lines: [] };
      group.ids.push(id);
      group.lines.push(order.lines[i]!);
      groups.set(key, group);
    });
    return [...groups.values()].map((group, i) => ({ ...group, number: i + 1 }));
  };

  return {
    'order.paid': ({ ref_id }) => {
      const raw = engine.getState().order?.paidOrder;
      if (raw?.ref_id !== ref_id) return skip('order.paid', 'checkout_completed', 'The order is not in the state');
      if (!firstPurchase(raw))
        return skip('order.paid', 'checkout_completed', 'Already sent for this order in this browser');
      sendPurchase(raw, { trigger: 'order.paid', reason: 'Once per order, when it is paid' });
    },
    'order.loaded': ({ ref_id }) => {
      const raw = rawOrder(ref_id);
      if (!raw) return skip('order.loaded', 'upsell_completed', 'The order is not in the state');
      purchaseOwed(raw);
      const order = orderOf(raw);
      const upsells = upsellsOf(raw, order).filter((u) => u.ids.map((id) => once('browser', id)).some(Boolean));
      if (!upsells.length) return skip('order.loaded', 'upsell_completed', 'No new accepted upsell');
      for (const { number, lines } of upsells)
        emit(
          'upsell_completed',
          { ...order, upsell: { number, lines, line: lines[0]! } },
          { trigger: 'order.loaded', reason: `Accepted upsell ${number}`, id: `${raw.ref_id}-US${number}` },
        );
    },
    'upsell.viewed': (upsell, name) => {
      if (!once('page', `upsell_viewed:${upsell.page}`))
        return skip(name, 'upsell_viewed', 'Already sent for this upsell page');
      emit('upsell_viewed', upsell, { trigger: name, reason: 'Once per upsell page, when an offer is shown' });
    },
    'upsell.skipped': (upsell, name) =>
      emit('upsell_skipped', upsell, { trigger: name, reason: 'Every time an upsell is skipped' }),
  };
}
