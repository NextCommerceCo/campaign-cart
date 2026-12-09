# Campaign Cart SDK

The Campaign Cart SDK turns a plain HTML landing page into a working cart and checkout. You add `data-next-*` attributes to the markup you already have, and the SDK finds them, fetches the campaign's packages and prices, keeps a cart, and takes the visitor through checkout to an order, without you writing any JavaScript.

The shortest page that works:

```html
<head>
  <script
    type="module"
    src="https://cdn.jsdelivr.net/gh/NextCommerceCo/campaign-cart@v{{SDK_VERSION}}/dist/loader.js"
    data-campaign="{YOUR_CAMPAIGN_API_KEY}"
  ></script>
</head>

<body>
  <button data-next-action="addItem" data-next-package-id="42">
    Add to cart <span data-next-query="package.42.price"></span>
  </button>

  <span data-next-query="cart.quantity"></span> items, total <span data-next-query="cart.total"></span>
</body>
```

That page adds package 42 to a cart, shows its price in the campaign's currency, and keeps the two totals in sync as the visitor clicks. Everything else on this site is a variation on those three steps: mark an element, name a value, react to a change.

## Where to go next

### Start

| You are                  | Read                                                                                                                                                         |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Building a new page      | [Quickstart](./guides/quickstart.md): a whole landing page to copy                                                                                           |
| Setting up a campaign    | [Campaigns Getting Started](https://developers.nextcommerce.com/docs/campaigns), [Campaign Cart API](https://developers.nextcommerce.com/docs/campaigns/api) |
| Moving a page from 0.4.x | [Migrating from 0.4.x](./guides/migrating-from-0.4.md): what changes for a page builder                                                                      |
| Upgrading within 0.5     | [What's new in 0.5.2](./guides/whats-new-in-0.5.2.md), [0.5.1](./guides/whats-new-in-0.5.1.md)                                                               |
| Deciding on 0.5          | [What 0.5 improves](./guides/whats-new-in-0.5.md): less JavaScript, prices sooner                                                                            |

### Build a page

| Step               | Page                                                                                                  |
| ------------------ | ----------------------------------------------------------------------------------------------------- |
| Landing or presell | [Landing and Presell](./guides/building-pages/landing-and-presell.md)                                 |
| Checkout           | [Checkout](./guides/building-pages/checkout-page.md), [Payments](./guides/building-pages/payments.md) |
| Upsell             | [Upsell](./guides/building-pages/upsell-page.md)                                                      |
| Receipt            | [Receipt](./guides/building-pages/receipt-page.md)                                                    |
| Test and verify    | [Testing and Verifying Orders](./guides/building-pages/testing-and-verifying-orders.md)               |
| One common task    | [Recipes](./guides/recipes/bundle-tiers.md): bundle tiers, order bumps, variants, coupons             |

### Look something up

| You have                | Read                                                                                                             |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------- |
| An attribute in markup  | [Attributes](./guides/attributes.md)                                                                             |
| A `window.next` method  | [JavaScript API](./guides/javascript-api.md), [`window.next`](/nextapi)                                          |
| An event from `next.on` | [Events](./guides/events.md), [Event Reference](./guides/events.md#event-reference), [event envelope](/sdkevent) |
| A key on the order      | [Attribution](./guides/attribution.md): UTMs, click ids, cookies and `setMetadata` keys                          |

The switcher above the sidebar moves between Guides, Attributes, Events, Analytics, Attribution and
JavaScript API. The version selector at the top switches between released SDK versions; a page
pinned to an older version documents that version.
