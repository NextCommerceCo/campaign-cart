---
title: 'data-next-payment'
group: 'Attribute Reference/Widgets'
order: 602
---

# data-next-payment

The payment methods the campaign offers. A method turned on in the campaign appears; one turned
off disappears. `paymentConfig.paymentMethods` in `window.nextConfig` lists the methods the page supports and sets
what a wallet checks: [Settings](../../building-pages/payments.md#settings).

```html
<div data-next-payment></div>
<p data-next-query="checkout.errors.payment"></p>
```

Empty, the SDK draws one radio per method, in the campaign's order, with the card fields under the
card. Every other method has its logo, and a short note that opens while it is picked. For your own layout, put the fields inside; a radio for a method the campaign does not offer
is hidden with its label:

```html
<div data-next-payment>
  <label><input type="radio" data-next-field="payment_method" value="card_token" /> Card</label>
  <div data-next-show="checkout.payment_method == card_token">
    <div data-next-field="card.number"></div>
    <div data-next-field="card.cvv"></div>
    <input data-next-field="card.expiry" placeholder="MM / YY" />
  </div>
  <label><input type="radio" data-next-field="payment_method" value="paypal" /> PayPal</label>
</div>
```

`card.number` and `card.cvv` are empty containers: the payment provider draws its fields inside.
Their text takes its colour, size and font from `--next-card-*` variables on the container; see
[Payments](../../building-pages/payments.md#style-it).

`card.expiry` is the page's own input. The SDK masks it as the shopper types: digits only, `5`
becomes `05`, and `/` follows the month, so `1230` reads `12 / 30`. A four-digit year is taken
too.

## Set by the SDK

`data-next-value="<method>"` on each drawn method, and `data-next-selected` on the picked one.

## What the SDK draws

| Class                      | What it is                                                                 |
| -------------------------- | -------------------------------------------------------------------------- |
| `.next-payment-method`     | One method: its row, and its fields or note                                |
| `.next-payment-option`     | The row: the radio, the name and the logo                                  |
| `.next-payment-logo`       | The logo, in the row and in the note. Removed when the SDK has none for it |
| `.next-payment-fields`     | The card fields                                                            |
| `.next-payment-note`       | The note of a method the shopper pays at elsewhere                         |
| `.next-payment-note-title` | Its first line                                                             |
| `.next-payment-note-text`  | Its second line                                                            |

The note's text comes from two keys in `translations`. `{method}` is the method's name:

| Key                      | Default                                                   |
| ------------------------ | --------------------------------------------------------- |
| `payment.redirect.title` | Continue to {method} to pay                               |
| `payment.redirect.note`  | You approve the payment at {method}, then come back here. |
