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

| Buttons | Rows      |
| ------- | --------- |
| 1       | 1         |
| 2       | 2         |
| 3       | 3         |
| 4       | 2, then 2 |
| 5       | 3, then 2 |

![One to five express buttons: one fills the row, two share it, three sit side by side, four make two rows of two, five make a row of three over a row of two](data-next-express.svg)

Where there is no room for three, a row holds two and the last button fills its own row. This is the SDK's
default look, each button on the colour its logo is made for. Your own CSS on `[data-next-express]` and
`.payment-btn` replaces it ([Style it](../../building-pages/payments.md#style-it)).

The buttons come in the campaign's order. `paymentConfig.expressPaymentMethods` in `window.nextConfig`
lists the buttons the page supports: [Settings](../../building-pages/payments.md#settings).

## Apple Pay on the page

Apple Pay pays in one of two ways:

| Flow       | What the shopper sees                                               | When                                        |
| ---------- | ------------------------------------------------------------------- | ------------------------------------------- |
| `redirect` | The button sends the shopper to the store's payment page            | The default, until the domain is verified   |
| `native`   | The Apple Pay sheet opens on your page, and the order is paid there | The page's domain is verified for Apple Pay |

To get `native`, verify the page's domain once, in the Campaigns app under **Domains**:

1. Add the domain as a production domain. A development domain cannot be verified.
2. Open **Requires Setup** on the domain and download the file `apple-developer-merchantid-domain-association`.
3. Serve the file at `https://<your domain>/.well-known/apple-developer-merchantid-domain-association`: over
   HTTPS, without a redirect or a login, and with nothing added to its content.
4. Press **Verify Apple Pay**. The domain shows **Active**.

From then on Apple Pay is `native` on that domain, with nothing to change on the page. The button on the page
has `data-next-express-native="apple_pay"` and takes the height of the button it replaces.

- A device that has no Apple Pay sheet uses `redirect`, on a verified domain too.
- `flow: 'redirect'` keeps `redirect` on a verified domain: [Settings](../../building-pages/payments.md#settings).
- `flow: 'native'` cannot turn `native` on for a domain that is not verified.
