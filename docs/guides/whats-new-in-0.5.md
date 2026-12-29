---
title: 'Start Here/What 0.5 improves'
group: 'Start Here'
category: 'Start Here'
order: 2
---

# What 0.5 improves

0.5 is a new SDK. Your attributes stay the same, and a page made for 0.4.x still works
(see [Migrating from 0.4.x](migrating-from-0.4.md)).

| Better                                                          | In short                                                 |
| --------------------------------------------------------------- | -------------------------------------------------------- |
| [Less JavaScript](#less-javascript)                             | A landing page downloads 45 KB, not 215 KB               |
| [Prices sooner](#prices-sooner)                                 | The SDK asks for the campaign first, and remembers it    |
| [One set of names](#one-set-of-names)                           | Attributes, `next.query()` and events use the same names |
| [Events you can build on](#events-you-can-build-on)             | One event for each change, and a late script misses none |
| [Errors that say what happened](#errors-that-say-what-happened) | You see which step failed, and why                       |
| [Fewer things to learn](#fewer-things-to-learn)                 | One way to do each thing, and a page for each            |

## Less JavaScript

![JavaScript a page downloads, gzip on one scale: a 0.4.x landing page 215 KB, a 0.5 landing page 45 KB, a 0.5 checkout page 71 KB](javascript-size.svg)

A landing page downloads almost **5× less** JavaScript (gzip):

|                                         | 0.4.x      | 0.5                         |
| --------------------------------------- | ---------- | --------------------------- |
| Before the page shows prices            | 77 KB      | 37 KB                       |
| Tracking                                | 32 KB      | 8 KB, once the page is idle |
| Checkout and upsell code, on every page | 106 KB     | none                        |
| **Total**                               | **215 KB** | **45 KB**                   |

- The 37 KB is the loader (2 KB), the core (27 KB) and your page's attributes (8 KB).
- 0.5 uses no other libraries. 0.4.x carried zustand, decimal.js, highlight.js and FontAwesome.

The other code loads only on the page that needs it:

| Code     | Loads when                                      | gzip  |
| -------- | ----------------------------------------------- | ----- |
| checkout | the page has `form[data-next-checkout]`         | 25 KB |
| order    | an upsell or receipt page (`ref_id`, `order.*`) | 6 KB  |
| slots    | a bundle selector with variant slots            | 3 KB  |
| debug    | `?debug=1`                                      | 70 KB |

A checkout page downloads about 71 KB. That is a third of a 0.4.x landing page.

Each file has a size limit. `npm run build` fails when a file is over its limit.

## Prices sooner

- **The campaign is the first request.** The small loader asks for it while the rest of the SDK
  is still downloading.
  - **Before:** 0.4.x asked a geo service first, and waited up to 3 seconds for it.
  - **Now:** 0.5 looks up the country only on the checkout.
- **The page's code comes together.** The loader gets the checkout, the cart summary and the
  other code your page needs at the same time as the core, not one after another. On a slow
  connection every request waits about half a second, so this saves time.
- **The campaign is remembered for 10 minutes.** The next page, a reload or a new tab shows
  prices at once. They update when the new campaign arrives.
- **A price is remembered for 10 minutes too.** A quantity the shopper picked before shows its
  price at once.
- **The page knows when the values are in.** `html[data-next-ready]` is set at that moment, so
  you can hide a price until it is real. `html[data-next-error]` is set when loading failed
  (`config`, `load` or `campaign`), so the page can show its own message.

```css
html:not([data-next-ready]) .price {
  visibility: hidden;
}
```

## One set of names

Attributes, `next.query()`, `next.actions` and events all read the same objects. The fields have
the same snake_case names everywhere:

```html
<span data-next-query="cart.total"></span>
```

```js
await next.query('cart.total'); // 39
next.on('cart.calculated', (cart) => cart.total); // the same Cart
```

- There are five kinds of attribute: objects, display, actions, inputs and widgets
  (see [Attributes](attributes.md)).
- Any other attribute is a setting, named after a field: `data-next-shipping-id="3"` means
  `shipping_id: 3`.
- A page that uses only these names does not download the code for the 0.4.x names.

## Events you can build on

- **One event for each change.** The names look like Next Commerce webhooks: `cart.added`,
  `checkout.started`, `order.paid`. Each event comes once, in order, in the same shape
  (`event_id`, `event_type`, `data`, `created_at`, `session_id`). See [Events](events.md).
- **A script that loads late misses nothing.** `next.on` first gives it the events the page
  already sent.
- **`order.paid` comes once for each order.** It does not matter where the shopper paid: on the
  checkout, or on the page after the payment gateway.
- **Every event has its own page** in the Event Reference. The page is made from the SDK's code,
  with an example recorded from a real checkout, so the fields are always right.
- **Tracking events have their own listener**: `next.analytics.on('product_added_to_cart', fn)`.
  They carry the same objects as `next.on`, with a `context`.
- **Each [destination](analytics-reference/destinations/overview.md) gets its own format.** GTM
  gets the 0.4.x `dl_*` pushes as before. GA4, the Meta pixel and RudderStack are built in, and
  are off until you turn them on.

## Errors that say what happened

`sdk.error` tells you three things:

| What            | Example                          |
| --------------- | -------------------------------- |
| The step        | `cart.calculate`, `order.create` |
| The reason      | `network`, `timeout`, `declined` |
| The HTTP status | `400`                            |

The Event Reference lists the errors of each step, and what the SDK does next.

- **The console is quiet for shoppers.** It shows only warnings and errors. `?debug=1` shows
  everything.
- **`next.log.entries()` keeps the last 200 entries**, at every level.
- **The debug panel** shows the cart, checkout, journey and tracking of the tab.

## Fewer things to learn

- **One way to do each thing.** A bundle selector to pick one of many, a toggle for an order
  bump, an offer for an upsell. All three are selectors and share the `selector.*` events.
- **Page UI is the page's own code.** Countdowns, accordions, tooltips and popups are yours to
  write. The 0.4.x ones still work, and are deprecated (see
  [Deprecated](migrating-from-0.4.md#deprecated)).
- **A page for each thing.** Every attribute has a page in the Attribute Reference. Every step
  of a funnel has a guide in [Building Pages](building-pages/landing-and-presell.md). Every
  common task has a [recipe](recipes/bundle-tiers.md), and its example is tested against the SDK.
