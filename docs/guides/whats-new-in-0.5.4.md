---
title: "Start Here/What's new in 0.5.4"
group: 'Start Here'
category: 'Start Here'
order: 3
---

# What's new in 0.5.4

Three new things for payments, payment improvements, and one new guide.

| New                            | Do you need to change your page? |
| ------------------------------ | -------------------------------- |
| Apple Pay on the page          | No                               |
| Choose the payment methods     | Only if you want to              |
| Style the card fields          | Only if you want to              |
| The card expiry formats itself | No                               |
| List the shipping methods      | Only if you want to              |
| Payment improvements           | No                               |

## Apple Pay on the page

The shopper pays with Apple Pay without leaving your checkout page.

- **Before:** the Apple Pay button sent the shopper to the store's payment page.
- **Now:** the button opens Apple Pay on your page, once your domain is verified for Apple Pay. The order
  is paid there.
- Verify the domain in the Campaigns app: host the file it gives you under `/.well-known/` and press verify.
- You do not change the page. A 0.4.x page works too.
- Until the domain is verified, or on a device that cannot do this, the button works as before.

Because the order is paid on your page, `order.paid` and `checkout.completed` now fire on the checkout
page. [Apple Pay on the page](attribute-reference/widgets/data-next-express.md#apple-pay-on-the-page)

## Choose the payment methods

You can now say which payment methods your page shows.

```js
window.nextConfig = {
  paymentConfig: {
    paymentMethods: { card_token: {}, paypal: {} },
    expressPaymentMethods: { paypal: {}, apple_pay: {} },
  },
};
```

- `paymentMethods` is the list for the form.
- `expressPaymentMethods` is the list for the express buttons.
- Each name is a method's code. `{}` means "show it, with no extra settings".

| Your page has | The shopper sees                                        |
| ------------- | ------------------------------------------------------- |
| No list       | Every method the campaign has. Same as before.          |
| A list        | Only the methods in your list that the campaign has too |

A method can have settings:

| Setting    | What it does                                                        | Default                         |
| ---------- | ------------------------------------------------------------------- | ------------------------------- |
| `validate` | What the form checks when the shopper picks a wallet such as PayPal | `'all'`                         |
| `flow`     | `'redirect'` sends Apple Pay to the store's payment page, as before | `'native'` on a verified domain |
| `button`   | How the Apple Pay button looks on your page                         | Black                           |

The 0.4.x `expressCheckout` options still work. [Settings](building-pages/payments.md#settings)

## List the shipping methods

Your page no longer needs to write each shipping method by hand. It can list the ones the campaign
has:

```html
<div data-next-each="campaign.shipping_methods">
  <template>
    <button data-next-action="setShipping">
      <span data-next-query="code"></span>
      <span data-next-query="price"></span>
    </button>
  </template>
</div>
```

Buttons with `data-next-shipping-id` work as before. More:
[Shipping methods](attribute-reference/objects/campaign.md#shipping-methods).

## Style the card fields

You can now set the text style of the card number and CVV fields. Set these CSS variables on the
fields' containers:

```css
[data-next-field='card.number'],
[data-next-field='card.cvv'] {
  --next-card-color: #f4f1ea;
  --next-card-font-size: 16px;
  --next-card-padding: 0 12px;
}
```

All the variables: `--next-card-color`, `--next-card-font-size`, `--next-card-font-weight`,
`--next-card-font-family`, `--next-card-placeholder-color`, `--next-card-background` and
`--next-card-padding`. [Style it](building-pages/payments.md#style-it)

## The card expiry formats itself

In a `card.expiry` input, the shopper types only numbers. The SDK adds the slash.

| The shopper types | The field shows |
| ----------------- | --------------- |
| `1230`            | `12 / 30`       |
| `5`               | `05 / `         |

[data-next-payment](attribute-reference/widgets/data-next-payment.md)

## Payment improvements

The SDK's payment code is improved: the express buttons and the card fields load and work better.

## New guide: Payments

One page for everything about payments: add them, style them, check the form, show errors and test a
payment. [Payments](building-pages/payments.md)
