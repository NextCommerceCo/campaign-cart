---
title: 'data-next-express'
group: 'Attribute Reference/Widgets'
order: 603
---

# data-next-express

Where the express buttons go: the ones the campaign offers and the browser supports, such as PayPal,
Apple Pay, Google Pay, Shop Pay and Link ([Payments](../../building-pages/payments.md#methods)). Hidden when there are none. A button places the order with the
wallet's details, without checking the form, as in 0.4.x; `validate` applies only to a
wallet picked in the form ([Settings](../../building-pages/payments.md#settings)).

```html
<div data-next-express></div>
```

The buttons always fill their rows, three to a row at most:

| Buttons | In each row |
| ------- | ----------- |
| 1       | 1           |
| 2       | 2           |
| 3       | 3           |
| 4       | 2, then 2   |
| 5       | 3, then 2   |

![Five express buttons: PayPal, Apple Pay and Google Pay in a row, Shop Pay and Link sharing the row under it](data-next-express.svg)

Where there is no room for three, a row holds two, and a button left over fills its own row. This is the SDK's
default look: each button 48px high, on the colour its logo is made for, dimmed on hover, on press and while
disabled, with a ring in `--next-payment-accent` (`#1a73e8` unset) on keyboard focus. Your own CSS on
`[data-next-express]` and `.payment-btn` replaces it ([Style it](../../building-pages/payments.md#style-it)).

The buttons come in the campaign's order. `paymentConfig.expressPaymentMethods` in `window.nextConfig`
lists the buttons the page supports: [Settings](../../building-pages/payments.md#settings).

## Apple Pay on the page

Apple Pay pays in one of two ways:

| Flow       | What the shopper sees                                               | When                                        |
| ---------- | ------------------------------------------------------------------- | ------------------------------------------- |
| `redirect` | The button sends the shopper to the store's payment page            | The default, until the domain is verified   |
| `native`   | The Apple Pay sheet opens on your page, and the order is paid there | The page's domain is verified for Apple Pay |

To get `native`, verify the page's domain once, in the Campaigns app under **Domains**:

1. Add the domain as a production domain. It shows **Requires Setup**; a development domain shows
   **Unavailable** and cannot be verified.
2. Download the file `apple-developer-merchantid-domain-association`.
3. Serve the file at `https://<your domain>/.well-known/apple-developer-merchantid-domain-association`: over
   HTTPS, without a redirect or a login, and with nothing added to its content.
4. Press **Verify Apple Pay**. The domain shows **Active**.

From then on the campaign lists Apple Pay with `native: true` on that domain, and Apple Pay is `native` there
with nothing to change on the page. The button on the page has `data-next-express-native="apple_pay"` and takes
the height of the button it replaces. While its sheet is priced, and from a press until the sheet closes, fails
or pays, it has `.next-loading` (a spinner in the default look) and takes no press.

- A device that has no Apple Pay sheet uses `redirect`, on a verified domain too.
- `flow: 'redirect'` keeps `redirect` on a verified domain: [Settings](../../building-pages/payments.md#settings).
- `flow: 'native'` cannot turn `native` on for a domain that is not verified: a campaign that lists Apple Pay
  without `native: true` uses `redirect`.
