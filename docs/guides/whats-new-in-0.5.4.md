---
title: "Start Here/What's new in 0.5.4"
group: 'Start Here'
category: 'Start Here'
order: 3
---

# What's new in 0.5.4

Apple Pay pays on the checkout page, a page lists the payment methods it supports, and the card fields
take the page's colours. Read Before you upgrade if your tags read `window.dataLayer`.

## Before you upgrade

- **GTM is off until the page turns it on.** The `dl_*` pushes reach `window.dataLayer` only when the
  page asks; 0.5.3 sent them by default. A 0.4.x page with `analytics.providers.gtm.enabled: true`
  already asks. `window.NextDataLayer` gets them either way.

  ```js
  window.nextConfig = {
    analytics: { destinations: { gtm: { enabled: true } } },
  };
  ```

  [Destinations](analytics-reference/destinations/overview.md#config)

- **NEXT's own analytics is always on.** `analytics.enabled: false` still stops the tracking events and
  every destination, and `analytics.providers.nextCampaign.enabled` is no longer read.

## New

- **Apple Pay pays on the checkout page.** Its button opens the payment sheet on the page where the
  device and the store support it, and the order is paid there: `order.paid` and `checkout.completed`
  come on the checkout page. Anywhere else the button sends the shopper to the store's payment page, as
  before. Nothing to change on the page, 0.4.x express containers included.
  [data-next-express](attribute-reference/widgets/data-next-express.md)

- **A page lists the payment methods it supports.** `paymentConfig.paymentMethods` for the form and
  `expressPaymentMethods` for the express buttons, each key a method's code with its settings. A method
  the campaign offers shows only when the page lists it; a page that lists none shows them all, as
  before.

  ```js
  window.nextConfig = {
    paymentConfig: {
      paymentMethods: { card_token: {}, paypal: { validate: 'none' } },
      expressPaymentMethods: { paypal: {}, apple_pay: { flow: 'redirect' } },
    },
  };
  ```

  `validate` is what a wallet picked in the form checks, `flow: 'redirect'` keeps Apple Pay at the
  store's payment page, and `button` sets the options of its button on the page. The 0.4.x
  `expressCheckout` options still work. [Settings](building-pages/payments.md#settings)

- **The card number and CVV take the page's text style.** Set `--next-card-color`,
  `--next-card-font-size`, `--next-card-font-weight`, `--next-card-font-family`,
  `--next-card-placeholder-color`, `--next-card-background` and `--next-card-padding` on their
  containers.
  [Style it](building-pages/payments.md#style-it)

- **The card expiry is masked as it is typed.** In a `card.expiry` input, `1230` reads `12 / 30`.
  [data-next-payment](attribute-reference/widgets/data-next-payment.md)

- **A guide to payments**: how to add them, style them, check the form, show what went wrong and test
  a payment. [Payments](building-pages/payments.md)
