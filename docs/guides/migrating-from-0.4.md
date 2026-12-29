---
title: 'Start Here/Migrating from 0.4.x'
group: 'Start Here'
category: 'Start Here'
order: 1
---

# Migrating from 0.4.x

**A 0.4.x page keeps working.** The SDK still reads the old attributes, `nextConfig` keys,
`window.next` methods and event names.

Check your page in this order:

| Section                                 | What to do                             |
| --------------------------------------- | -------------------------------------- |
| [Removed](#removed)                     | Fix these if your page uses them       |
| [Works differently](#works-differently) | Nothing, but know what changed         |
| [Deprecated](#deprecated)               | Nothing. Use the new name on new pages |
| [Unchanged](#unchanged)                 | Nothing                                |

The new names on this page are the ones in the [Attribute Reference](attributes.md). Names from
the first 0.5 releases work too: see
[Legacy attributes](attribute-reference/legacy/legacy-attributes.md). Every 0.4.43 attribute,
method, event and config key is listed in [parity-0.4.md](../architecture/parity-0.4.md).

## Removed

These no longer work. Fix them if your page uses them.

| 0.4.x                                                                                                                 | What to do                                                                                                                                                                                                 |
| --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `data-prospect-config`, `data-min-phone-digits`, `data-email-field`, `data-phone-field` (logs a warning)              | Set [`data-next-lead`](attribute-reference/objects/checkout.md) on the form, and mark inputs with [`data-next-field`](attribute-reference/inputs/data-next-field.md). The address service checks the phone |
| `data-next-action="accept-upsell"`, `data-next-upsell-option`, `data-next-upsell-select`, `data-next-upsell-quantity` | Put a [selector](attribute-reference/objects/selector.md) on the upsell page, with a `data-next-action="acceptUpsell"` button                                                                              |
| Duplicate-upsell modal ("Already Added!")                                                                             | Nothing. An offer already accepted on that page moves on and does not charge again                                                                                                                         |
| `nextConfig.googleMaps` (Google address autocomplete)                                                                 | Nothing. No campaign had an API key set                                                                                                                                                                    |
| Events `cart:package-swapped`, `order:redirect-missing`, `address:messages-loaded` (`next.on` warns)                  | Remove the listener                                                                                                                                                                                        |
| Event `upsell:accepted`                                                                                               | Listen for `upsell:added`                                                                                                                                                                                  |
| `dl_package_swapped`                                                                                                  | Nothing. A bundle change now sends `dl_remove_from_cart` and `dl_add_to_cart`                                                                                                                              |
| `token` and `pmData` on `payment:tokenized`                                                                           | Nothing. The event still fires without them, and a warning says so once                                                                                                                                    |

## Works differently

You do not need to change anything here. These work in a new way.

### Checkout

- **Express buttons** place the order without checking the form, as in 0.4.x.
- **A wallet picked in the form** (PayPal, Apple Pay, Google Pay, Shop Pay) checks what
  `nextConfig.paymentConfig.expressCheckout.requireValidation` asks:

  | `requireValidation`         | The form checks             |
  | --------------------------- | --------------------------- |
  | Not set                     | The whole form              |
  | `requiredFields` has a list | Only the fields in the list |
  | `false`                     | Nothing                     |

  The new way is `validate` on each method in `paymentConfig.paymentMethods`. It is read first
  ([Settings](building-pages/payments.md#settings)).

- **Klarna and the other redirect methods** picked in the form check the whole form.
- **A coupon on an empty cart** is checked when the cart first gets a price. `next.applyCoupon`
  still answers `true` at once.
- **Phone placeholder:** your page's own placeholder is kept. 0.4.43 replaced it with `Phone*`.
- **Card expiry selects:** an empty `exp-month` select is filled with month names in the page's
  language. 0.4.43 wrote them in English. A list your page wrote is kept.
- **`data-next-address`:** `-lang` and `-api` are not read.
- **`addressConfig.countries` / `dontShowStates`:** only the countries that are in your list and
  also in the campaign's shipping countries are offered.
- **`expressCheckout.methodOrder`:** only the campaign's express methods in your list show, in
  your order. Without it, the campaign's order is used. `paymentConfig.expressPaymentMethods`
  lists the buttons your page supports.
- **`data-next-include-shipping`** is ignored. 0.4.x never sent it to the API either.
- **A declined card** shows `payment.errors.<code>`, or `payment.errors.generic` when the code
  has no sentence of its own ([Language](attribute-reference/setup/language.md)). 0.4.43 showed
  the gateway's English text (`payment_details`). That text is no longer shown.

### Events

- `checkout:started` still comes on every checkout page. The new `checkout.started` comes once
  for each checkout.
- `next.exitIntent()` also takes `id` and `name`. They reach `promotion_viewed` and
  `promotion_selected`.

### dataLayer

- `dl_begin_checkout`, `dl_add_shipping_info`, `dl_add_payment_info`: once per checkout. A later
  step, a reload or a return from the payment gateway does not send them again.
  `dl_begin_checkout` waits for the cart's price and its `dl_add_to_cart`, so it always comes after it.
  `dl_add_shipping_info` is sent when the shipping address is valid, after `dl_begin_checkout`; a
  shipping method priced before that (a bundle card with `data-next-shipping-id`) does not send it.
- `dl_add_to_cart` is now sent for a cart filled before the page loaded (default bundle,
  `forcePackageId`, `forceBundleId`), at the cart price. An add-to-cart button with `data-next-url`
  sends it on its own page before it leaves (0.4.x lost it).
  Filter on `first_in_session` to send one AddToCart per tab. The Meta destination does this itself.
- The Meta destination sends `PageView` itself, as 0.4.x did: a page whose pixel base code keeps
  `fbq('track', 'PageView')` sends it twice, so remove that line.
- The Meta destination sends one `Purchase` per order, as 0.4.x did. An accepted upsell sends none:
  the store's server-side `Purchase` counts it in the order.
- GA4 has a built-in destination, off by default: `destinations.ga4.enabled` sends tracking events
  to the page's `gtag` under GA4's own event names, which differ from the `dl_*` names a GTM tag
  reads. A property tagged through GTM needs no change; with both on it gets each event twice. See
  [GA4](analytics-reference/destinations/ga4.md).
- `dl_upsell_purchase` is sent on the next page from the order's own lines; nothing is queued in
  sessionStorage. As in 0.4.x, a line the order was paid with (an order bump with
  `data-next-is-upsell="true"`) is in `dl_purchase`, not a `dl_upsell_purchase`.
- `user_properties` carries:

  | Event                               | Besides `visitor_type`                                                                  |
  | ----------------------------------- | --------------------------------------------------------------------------------------- |
  | `dl_purchase`, `dl_upsell_purchase` | The order's email, name, phone and billing address                                      |
  | `dl_user_data`                      | Email, name and E.164 phone (the order's on an upsell or receipt page), billing country |
  | Every other `dl_*` event            | `customer_email` and `customer_country` (billing) from the checkout form, once typed    |

  The billing name, phone and street address are not sent before the order.

- `dl_purchase`:
  - No URL query strings in `page_referrer` / `attribution.metadata`.
  - Same `transaction_id`, value, tax basis (picked per order, as 0.4.x did), `item_sku`, per-item
    `discount`, `item_brand` and `coupon`.

### Widgets

- `data-next-tooltip` looks the same. It is placed above, or below when there is no room.
  `-placement` is ignored.

## Deprecated

These still work. Use the new name on new pages.

### Checkout

| 0.4.x                                                       | Use instead                                                                                                                                                              |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `data-next-checkout-field="fname"`, `address1`, `postal`, … | [`data-next-field`](attribute-reference/inputs/data-next-field.md): `first_name`, `last_name`, `line1`, `line2`, `city`, `state`, `postcode`, `phone`                    |
| `os-checkout-field`                                         | `data-next-field`                                                                                                                                                        |
| `os-checkout-step`                                          | `data-next-step` ([Checkout](attribute-reference/objects/checkout.md))                                                                                                   |
| `os-checkout-element`                                       | The attribute for that part, such as `data-next-query="checkout.errors.payment"` for an error box ([Legacy attributes](attribute-reference/legacy/legacy-attributes.md)) |
| `data-trigger-on`, `data-auto-create="false"` on the form   | [`data-next-lead`](attribute-reference/objects/checkout.md): `email`, `phone`, `email+phone`, `off`                                                                      |
| `next:prospect-cart-created` on the form                    | `next.on('user.created')`                                                                                                                                                |

### Upsells

| 0.4.x                                                                            | Use instead                                                                                                                 |
| -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `data-next-upsell-quantity-toggle` on the offer                                  | `data-next-items="12x2"` on the `acceptUpsell` button, or a [selector](attribute-reference/objects/selector.md) on the page |
| `data-next-bundle-selector-id` on the offer                                      | `data-next-action="acceptUpsell"` with `data-next-selector-id`                                                              |
| `next.addUpsell`, `canAddUpsells`, `getCompletedUpsells`, `isUpsellAlreadyAdded` | `data-next-action="acceptUpsell"` on a button, or `next.actions.acceptUpsell({ items: '12x2' })`                            |
| `next.getAvailableVariantAttributes`, `getPackageByVariantSelection`             | A selector with variant slots                                                                                               |

### JavaScript

| 0.4.x                                                                     | Use instead                                                                                                   |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `next.getShippingMethods / setShippingMethod / getSelectedShippingMethod` | Read `next.snapshot().cart.shipping_method`. Set with `next.actions.setShipping({ shipping_id })`             |
| `next.setMetadata`, `addMetadata`, `getMetadata`, `clearMetadata`         | `next.actions.setMetadata({ key: value })`. Read `next.context().attribution`                                 |
| `next.on('cart:updated')` and the other 0.4.x event names                 | The names in the [Event Reference](events.md). The old ones still fire, with their 0.4.43 data                |
| `<meta name="data-next-tracking-tag">`, `os-tracking-tag`                 | `next.actions.setMetadata({ fb_test_code: 'TEST30399' })` from a script ([JavaScript API](javascript-api.md)) |

### Analytics

| 0.4.x                                                                      | Use instead                                                                                                                                                                                     |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dl_*` in `window.dataLayer` / `NextDataLayer`, `NextDataLayerTransformFn` | `next.analytics.on(name, fn)` with the [tracking names](/analytics): `dl_add_to_cart` is `product_added_to_cart`, `dl_purchase` is `checkout_completed`, `dl_user_data` is `page_viewed`, …     |
| `analytics.providers.gtm.enabled`                                          | `analytics.destinations.gtm.enabled` ([Destinations](analytics-reference/destinations/overview.md#config))                                                                                      |
| `analytics.providers.facebook.enabled`, `nextConfig.storeName`             | `analytics.destinations.meta.enabled`, `destinations.meta.storeName`                                                                                                                            |
| `analytics.providers.rudderstack.enabled`                                  | `analytics.destinations.rudderstack.enabled` ([RudderStack](analytics-reference/destinations/rudderstack.md)). Same calls, event names and properties as 0.4.x                                  |
| `analytics.providers.<gtm\|facebook\|rudderstack>.blockedEvents`           | `analytics.destinations.<name>.blockedEvents`, by tracking event name. It works for GA4 too                                                                                                     |
| `analytics.providers.custom`                                               | A listener: `next.analytics.on('*', (event) => fetch(url, { method: 'POST', keepalive: true, body: JSON.stringify(event) }))` ([By hand](analytics-reference/destinations/overview.md#by-hand)) |
| `analytics.providers.nextCampaign.enabled`                                 | Remove it. NEXT's own analytics is always on                                                                                                                                                    |

All the keys are under `nextConfig`. The old `blockedEvents` keeps each `dl_*` name you list off
that one destination (`window.dataLayer`, Meta or RudderStack). `window.NextDataLayer` still gets
it.

### Settings and widgets

| 0.4.x                                                                                              | Use instead                                                                                            |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `nextConfig.currencyBehavior: 'auto'`                                                              | `data-currency="auto"` on the script tag ([Loader script](attribute-reference/setup/loader-script.md)) |
| `data-next-timer`, `data-next-accordion`, `data-next-tooltip`, `data-next-component="scroll-hint"` | Your own script or CSS: `<details>` for an accordion, `title` or CSS for a tooltip                     |

The page widgets (timer, accordion, tooltip, scroll hint) load only on pages that use them. They
keep their 0.4.x attributes and events (`timer:expired`, `accordion:*`, `scroll-hint:updated`).

### Language and currency

`data-next-i18n`, `nextConfig.locale` and `nextConfig.translations` work as in 0.4.x, with the
same keys ([Language](attribute-reference/setup/language.md)). Two things changed:

| What                           | 0.4.x                                                 | Now                                                                      |
| ------------------------------ | ----------------------------------------------------- | ------------------------------------------------------------------------ |
| No `locale` set                | Prices in the browser's language, checkout in English | Prices and checkout in the campaign's language                           |
| CAD, AUD, NZD, HKD, MXN prices | A bare `$` everywhere                                 | A prefix (`CA$49.90`), unless the page is in their own market's language |

`formats.currency.<code>` in `translations` sets the prefix
([Language and currency](recipes/language-and-currency.md)).

## Unchanged

- **Address form** (`data-next-address="shipping|billing"`): the country's fields and order,
  rebuilt on a country change.
- **Phone field**: flag (`img.next-phone-flag`), typing mask, E.164 in `data-next-phone-e164`.
- **US territories** (AS, GU, MP, PR, VI, UM): never offered in the state list.
- **NextCommerce autocomplete** (`addressConfig.enableAutocomplete`): same dropdown and `pac-*`
  classes, and the same setting ([Suggestions](attribute-reference/widgets/data-next-address.md#suggestions)).
- **Coupons**: a code that takes nothing off is not kept, and `coupon:validation-failed` fires.
- **Step guard**: `sessionStorage['next-checkout-store']` is written in the old shape on
  multi-step pages.
- **Upsells**: `data-next-upsell="offer"`, `data-next-upsell-action="add|skip"`
  (`accept`/`decline`), the `next-upsell-accept-url` / `-decline-url` metas, and the classes
  `next-available`, `next-hidden`, `next-processing`, `next-success`, `next-error`,
  `next-skipped`.
- **Receipt**: `order.*` display paths and `[data-next-order-items]` `{item.*}` tokens.
- **Timer**: counts down from where the tab left it, then shows `[data-next-timer-expired]`.
- **Visitor id**: `localStorage['visitor_id__<scope>']`, same key. Its value is now the campaign
  session id, the `session_id` of every event (32 hex digits), not `visitor_…`.
