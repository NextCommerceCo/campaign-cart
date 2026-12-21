---
title: 'Building Pages/Testing and Verifying Orders'
group: 'Building Pages'
category: 'Building Pages'
---

# Testing and Verifying Orders

Place a real test order through the browser and read the persisted order back with your public campaign key before shipping a funnel or changing offer markup.

## Test cards

Test cards work on live Next Commerce stores without moving real money or changing payment gateway settings. Confirm you have permission to place test orders and never submit against a demo campaign: a test card still creates an order flagged `is_test: true` that can trigger downstream integrations and may need cleanup afterwards.

| Flow                 | Card number           | Expiry and CVV                    |
| -------------------- | --------------------- | --------------------------------- |
| Standard success     | `6011 1111 1111 1117` | Any future expiry and 3-digit CVV |
| 3-D Secure challenge | `6011 0009 9013 9424` | Any future expiry and 3-digit CVV |

See [Testing on Next Commerce](https://developers.nextcommerce.com/docs/testing) and the [Testing Guide](https://developers.nextcommerce.com/docs/admin-api/guides/testing-guide) for decline cards, subscriptions, and the Test Gateway.

Inside `[data-next-payment]`, the card number and CVV fields render inside payment-provider `<iframe>` elements ([Payments](payments.md)). Keep `[data-next-payment]` intact rather than replacing it with plain `<input>` tags; in automated browser scripts, type digits into those hosted frames sequentially.

## Development domains

Authorized domains control where a campaign's public API key is accepted and whether visits count in campaign analytics. NEXT allows `localhost` and `127.0.0.1` on any port without registration and excludes those visits from NEXT campaign analytics. For hosted staging or preview hosts, configure them in Campaigns under **Domains** ([Domains](https://developers.nextcommerce.com/docs/campaigns#domains)):

- Register hosted staging and preview hosts as **Development** domains so NEXT campaign analytics ignores test sessions.
- Vendor pixels and the SDK event stream still run on development domains; append `?ignore=true` ([URL parameters](../attribute-reference/setup/url-parameters.md)) when you want analytics suppressed during a test run, and use `?ignore=false` (SDK 0.5.2+) or a fresh private session to turn tracking back on.

## Reading an order back

You do not need an Admin API token to inspect a campaign's packages or verify a test order. The same unprefixed public key in `data-campaign` authenticates both read endpoints in the [Campaign Cart API](https://developers.nextcommerce.com/docs/campaigns/api) via the `Authorization` header:

1. **Read the live campaign (`GET https://campaigns.apps.29next.com/api/v1/campaigns/`):** returns `currency`, `language`, `shipping_methods`, and `packages` (`ref_id`, `name`, `qty`, `price`, `price_total`, `is_recurring`).
2. **Read the placed order (`GET https://campaigns.apps.29next.com/api/v1/orders/<ref_id>/`):** when checkout redirects to an upsell or receipt URL with `?ref_id=<order>`, fetch `GET https://campaigns.apps.29next.com/api/v1/orders/<ref_id>/` with `Authorization: <campaign_api_key>` to read the persisted order record (`number`, `is_test`, `currency`, `total_incl_tax`, `shipping_incl_tax`, `total_tax`, `total_discounts`, and `lines`).

### Comparing API and page fields

- In the raw order API response (`GET https://campaigns.apps.29next.com/api/v1/orders/<ref_id>/`), each line's `price_incl_tax` (and `price_excl_tax`) is the **whole-line total** for `quantity` units, and `is_upsell: true` marks lines added after checkout.
- On the page, `order.lines[].price` is **one unit** and `order.lines[].total` is the **whole-line total** ([Receipt Page](receipt-page.md)).
- Check `is_test: true`, `currency`, each line's SKU/quantity/`price_incl_tax`/`is_upsell`, `shipping_incl_tax`, and `total_incl_tax` against the approved offer and what each page displayed.
- Repeated orders with the same customer email, items, and total within 30 minutes can be rejected as duplicates; use a distinct email tag (such as `jane+test2@example.com`) for each test order.

## Journeys to verify

Walk these four browser paths before launch:

1. **Checkout + skip upsells:** Select an option on landing or checkout, pay with the test card, click `skipUpsell` through every post-purchase page to the receipt, and confirm only the checkout lines appear on `GET https://campaigns.apps.29next.com/api/v1/orders/<ref_id>/`.
2. **Checkout + accept upsells:** Place a second test order with a fresh test email, click `acceptUpsell` on each upsell page, and read `GET https://campaigns.apps.29next.com/api/v1/orders/<ref_id>/` back on the receipt to confirm every accepted upsell line (`is_upsell: true`) and voucher-discounted price landed on the order.
3. **Non-default tier, order bump, and coupon:** Exercise at least one multi-unit option, standalone `[data-next-option]` order bump, and coupon code if the funnel offers them.
4. **Upsell opened before checkout (no `ref_id`):** In a fresh browser session, open each upsell and downsell page directly _without_ `?ref_id=`, then open the checkout page and confirm the cart does not include the upsell item. Any cart leak means a post-purchase `data-next-selector` is missing `data-next-defer` or action buttons sit inside a standalone `data-next-option` ([Upsell Page](upsell-page.md)).
