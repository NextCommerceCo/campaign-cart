# NEXT Campaign SDK v1 — design

Status: proposal, October 2026. A rewrite, not a port of `campaign-cart`.

## Principles

1. **One script, one URL, one setting.** Installing the SDK is one line.
2. **The page is the source of truth.** HTML says what to show and where to go next,
   the same way a normal link or form does.
3. **One API.** The SDK talks to Campaign App directly. The only other services are the
   two fixed ones: `payment.js` for cards and i18n-rules for addresses.
4. **Loud for the author, calm for the shopper.** Setup mistakes always print in the
   console; shoppers see a clear message and can retry.
5. **Fewer concepts.** If something needs its own diagram to be understood, cut it.

## 1. Install

```html
<script type="module" src="https://sdk.nextcommerce.com/v1/loader.js" data-campaign="pk_live_xxxxxxxx"></script>
```

That is the whole setup. A `pk_test_` key runs against the sandbox. `?debug=1` opens the
debug panel.

## 2. Versioning

- **One URL per major version:** `/v1/loader.js`. Merchants never pin a minor or patch.
- **Fixes reach every page at once.** Breaking changes go to `/v2/`, which should be rare.
- **Under the hood:**
  - Every build is uploaded to R2 under its own folder (`/v1/b/<build>/…`) and kept.
  - `loader.js` points to the current build and is cached for 5 minutes. A tab that is
    already open keeps working because old builds are never deleted.
- **Release** moves the pointer to the new build. **Rollback** moves it back. Nothing is
  rebuilt.
- **Two environments:**
  - `sdk-staging.nextcommerce.com` updates automatically on merge.
  - `sdk.nextcommerce.com` updates when a build is promoted after QA.
- `next.version` shows the build a page is running.

Not in v1: canary channels, per-campaign versions, pinned URLs, a UMD build.

## 3. What happens on each page

Every page starts the same way:

1. Load `loader.js`.
2. Read `data-campaign`.
3. Fetch the campaign from Campaign App and restore the cart from storage. With the core, the
   loader fetches the feature chunks the page's markup calls for (`<link rel="modulepreload">`), so
   they arrive together, not one after another.
4. Bind the HTML.
5. Mark the page ready (`html[data-next-ready]`).

If loading fails, `html[data-next-error]` is set so the page can show its own fallback.

| Page      | What the SDK does                                                                    | Where it goes next                                    |
| --------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------- |
| Landing   | Shows offers and prices, adds to cart, saves UTM and click IDs                       | The checkout link on the page                         |
| Checkout  | Validates the form (i18n-rules), gets a card token (`payment.js`), creates the order | 3-D Secure if the bank asks, then `data-next-success` |
| Upsell    | Accept adds the offer to the order; decline skips it                                 | The accept or decline link on the page                |
| Thank-you | Shows the order from `ref_id` in the URL                                             | —                                                     |

**On error** (decline, network, server): show the message on the page, keep what the
shopper typed, and let them retry. The SDK never moves to the next page after a failure.

## 4. HTML API

Attributes only, so it works in Webflow and plain HTML. The attribute names live
campaigns already use are kept, so templates need no edits.

| Need                            | Attribute                                                                                                   | Status |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------ |
| Show a value                    | `data-next-display="cart.total"`                                                                            | built  |
| Show or hide                    | `data-next-show="cart.hasItems"` · `data-next-hide="param.banner=='n'"`                                     | built  |
| Pick one bundle                 | `data-next-bundle-selector` with `data-next-bundle-card` · `data-next-bundle-display`                       | built  |
| Order bump                      | `data-next-toggle-card` · `data-next-toggle-display` · `data-next-package-sync`                             | built  |
| Add to cart                     | `data-next-action="add-to-cart"` · `data-next-url`                                                          | built  |
| Start a cart from a link        | `?forcePackageId=2:1`                                                                                       | built  |
| Cart summary and lines          | `data-next-cart-summary` with `{subtotal}` `{item.*}` tokens · `data-summary-lines` · `data-next-discounts` | built  |
| Coupon, quantity                | `data-next-coupon` · `data-next-quantity="increase\|decrease"` · `data-next-remove-item`                    | built  |
| Checkout form, payment, address | `data-next-checkout` · `data-next-checkout-field` · `data-next-payment-method`                              | next   |
| Upsell, receipt                 | `data-next-upsell` · `data-next-upsell-action` · `order.*`                                                  | next   |

- Values have types. Money is formatted as money in the campaign's currency and
  language: by the page's `formats.currency.<code>` text, else `Intl` with the prefixed symbol
  for CAD, AUD, NZD, HKD and MXN and the narrow one for the rest. Booleans show or hide the element. `data-next-display` paths carry their type;
  `data-next-query` reads plain objects, so a number's format follows its field's name
  (`price`, `*_total`, `*percentage`, as its guide lists) unless `data-next-format` says otherwise.
- Values are written as text, never as HTML.
- Old JavaScript entry points (`nextConfig.apiKey`, `next.addItem`, `next.clearCart`,
  `next.swapCart`, `next.getCartData`, `next.exitIntent`, `next.on('bundle:selection-changed')`,
  `next:initialized`, `window.nextReady`, …) still work and are marked `@deprecated` in the
  code. `next.exitIntent` loads its own 1 KB chunk on first use. `next.fomo` was already
  removed in 0.4.x and is not coming back.

## 5. Inside the SDK

```
loader.js (tiny)  →  core  →  features, loaded only when the page uses them
                                cart · checkout · offers · display · countdown
                       core  →  tracking
                       debug panel, loaded only with ?debug=1
```

- **Core** holds one state store, the API client, storage, and an event list.
- **Features** read and change state through core. They never call each other, the
  network or storage directly.
- **Rules:** no code runs when a file is imported, and every listener is removed when its
  element goes away.

## 6. Data and storage

- **Keys:** `next:<scope>:<name>`, where scope = hash(campaign key + funnel). The funnel
  comes from `data-funnel`, else `<meta name="next-funnel">`, else the top folder when the
  path has one (`/helloweenA/landing` → `helloweena`). Two funnels on one domain never
  share a cart; every page of one funnel does.
- **sessionStorage:** the cart and URL params. A cart lives as long as its tab, so tabs
  never overwrite each other and a finished order is not restored next week.
- **localStorage:** the campaign snapshot, for 10 minutes. It paints prices before the
  campaign request returns.
- **Never stored:** totals (they come from the server on each page), personal data in
  cookies, anything about the card. The old SDK's `next_user_data` cookie is deleted.
- **Storage blocked** (private mode, in-app webviews): everything keeps working in memory
  and `sdk.error` is emitted with `action: 'storage.write'`.
- **Back button:** a page restored from the back-forward cache reloads, so it never acts
  on a stale cart.
- **Reset:** `?reset=1` clears this funnel's keys once and is removed from the URL.

## 7. Tracking

Analytics is a subscriber in its own chunk. It loads when the browser is idle after
`sdk.ready` and replays the events it missed, so it never delays prices.

- **Tracking events are the SDK's own contract** (`product_added_to_cart`, `checkout_started`,
  `checkout_completed`, …), storefront-style names carrying the same objects as the engine's
  events (`TrackingMap` in `src/engine/events/analytics.ts`), for page scripts through
  `next.analytics.on`; each destination remaps them. `checkout_started`, the two
  shipping events and `checkout_payment_info_submitted` go once per checkout, `checkout_completed`
  once per order and only when paid, `upsell_completed` once per accepted upsell;
  `product_added_to_cart` and `product_removed_from_cart` compare the priced cart with what the
  tab already reported, one event per line, so a cart filled before the page loaded is reported
  once. The list is the Analytics Reference, generated from `TrackingMap`.
- **Each also as its `dl_*` event in the 0.4.x shape** (`event`, `event_id`, `event_time`,
  `user_properties`, `ecommerce {currency, value, items}`, `attribution`, `campaign_*`).
  Each one goes through `window.NextDataLayerTransformFn` first (a falsy return drops it),
  then into `window.NextDataLayer`, then into `dataLayer` after a `{ecommerce: null}` reset.
  Page forwarders and GTM keep working unchanged.
- **Customer details** in the `dl_*` pushes are the `user_properties` 0.4.43 sent: the checkout
  form's email and billing country once typed, on `dl_user_data` the name and E.164 phone too, and
  on `dl_purchase` and `dl_upsell_purchase` the order's customer (email, name, phone and billing
  address, with `visitor_type: 'logged_in'`; 0.4.43 sent none on `dl_upsell_purchase`).
  `page_location` has no query string. The RudderStack destination's `identify()` sends the
  shopper's email, name, phone and address. The destination trace in the log keeps `visitor_type`
  only.
- **NEXT page view:** the `nextCampaign` script loads on idle and sends its own page view.
- **Destinations:** GTM (the `dl_*` pushes, off until the page turns it on), GA4 (`gtag`), the Meta pixel
  (`fbq`) and RudderStack (`rudderanalytics`, the 0.4.x calls and properties) are built in, GA4
  and Meta each a ~2 KB chunk and RudderStack a ~3 KB one, loaded only when
  `nextConfig.analytics.destinations` (or the 0.4.x `providers.*` key) turns it on. The SDK never
  loads a vendor's tag. Other vendors (TikTok, …) go through GTM or a `next.analytics.on`
  listener; `providers.custom` is not rebuilt, and enabling it in `nextConfig` prints a warning.
- **Attribution:** UTM, gclid, gbraid, wbraid, fbclid, ttclid, msclkid, affiliate, sub1–5, clickid,
  evclid, `_fbp`/`_fbc`, AppLovin's `_axeid`/`_axart`/`_axwrt` (as `ax_aleid`/`ax_alart`/`ax_axwrt`)
  and the funnel are kept for the tab session, with the first landing page and the metadata a page
  sets with `next.actions.setMetadata`. The same object goes on every event and on the order, with
  `ax_event_source_url`, the page it is sent from without its query. The `_fb*` and `_ax*` cookies
  are read, URL-decoded, when it is built, so a cookie a pixel writes after boot is in it, and each
  `metadata` value is cut to 2000 code points, the most the platform takes.
- **Links:** same-site links carry the session's params (this replaces `utmTransfer`). A page
  whose visit has no attribution params takes them from a same-origin referrer: a link followed
  before the SDK loaded.

## 8. Errors and debugging

- `?debug=1` shows the panel and full logs on every page of the tab until `?debug=0`. It never
  changes which code loads or where it loads from.
- Setup mistakes always print in the console: missing key, unknown attribute, unknown
  field.
- SDK errors go out as the `sdk.error` event (debug panel, page scripts), and a failed order,
  payment or upsell also as its `*.failed` event; a collector endpoint is a backend ask (B3).

## 9. Release

PR → checks → merge → staging (automatic) → QA → promote to production.
Rollback moves the pointer back.

**Checks:** lint, type check, unit tests, browser tests in Chrome and Safari, and a size
limit.

## 10. What we need from the backend

| #   | Need                                                    | Why                               |
| --- | ------------------------------------------------------- | --------------------------------- |
| B1  | `Idempotency-Key` accepted on order and upsell requests | A retry can never charge twice    |
| B2  | Campaign GET cacheable (`Cache-Control`)                | Fast first page load              |
| B3  | Paid-order webhook from Prime to the collector          | Correct revenue                   |
| B4  | Publishable key with an allowed-domains list            | A copied key is useless elsewhere |
