---
title: "Start Here/What's new in 0.5.4"
group: 'Start Here'
category: 'Start Here'
order: 3
---

# What's new in 0.5.4

New for payments, a list of the shipping methods, and one new guide.

| New                            | Do you need to change your page? |
| ------------------------------ | -------------------------------- |
| Apple Pay on the page          | No                               |
| Choose the payment methods     | Only if you want to              |
| A default look for payments    | Only if you want to              |
| List the shipping methods      | Only if you want to              |
| Style the card fields          | Only if you want to              |
| The card expiry formats itself | No                               |
| Payment improvements           | No                               |

## Apple Pay on the page

The shopper pays with Apple Pay without leaving your checkout page.

- **Before:** the Apple Pay button sent the shopper to the store's payment page.
- **Now:** the button opens Apple Pay on your page, once your domain is verified for Apple Pay. The order
  is paid there.
- Verify the domain in the Campaigns app: host the file it gives you under `/.well-known/` and press verify.
- You do not change the page. A 0.4.x page works too.
- Until the domain is verified, or on a device that cannot do this, the button works as before.
- The button shows a spinner while it loads and from the press until Apple Pay closes. It takes one press
  at a time.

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

| Setting    | What it does                                                        | Default                                      |
| ---------- | ------------------------------------------------------------------- | -------------------------------------------- |
| `validate` | What the form checks when the shopper picks a wallet such as PayPal | `'all'`                                      |
| `flow`     | `'redirect'` sends Apple Pay to the store's payment page, as before | `'native'` on a verified domain              |
| `button`   | How the Apple Pay button looks on your page                         | Black                                        |
| `brands`   | The card brands on the card's row, on `card_token`                  | Visa, Mastercard, American Express, Discover |

The 0.4.x `expressCheckout` options still work. [Settings](building-pages/payments.md#settings)

## A default look for payments

`data-next-payment` and `data-next-express` now come styled.

![The payment methods the SDK draws: Credit Card picked on a tinted row with its brands, and under it the card number with a lock, the expiry and the CVV with a card picture, then Apple Pay and PayPal](attribute-reference/widgets/data-next-payment-card.svg)

- **Methods:** a list with the card first. The card's row shows its brands, every other row the method's
  icon. A method paid elsewhere opens a short note when it is picked.
- **Card fields:** each message shows under its field. The number field shows the brand of the card
  being typed.
- **Express buttons:** they fill their rows, three to a row at most, each on the colour of its logo.

Your own CSS still wins. To keep the look and change its colours, set these:

```css
:root {
  --next-payment-accent: #0a7f5a;
}
```

| Variable                  | What it sets                                            | Default     |
| ------------------------- | ------------------------------------------------------- | ----------- |
| `--next-payment-accent`   | The picked method, the field in focus, the note's arrow | `#1a73e8`   |
| `--next-payment-border`   | The lines and the field borders                         | `#8080804d` |
| `--next-payment-selected` | The background of the picked method                     | `#8080801a` |

More: [data-next-payment](attribute-reference/widgets/data-next-payment.md),
[data-next-express](attribute-reference/widgets/data-next-express.md) and
[Style it](building-pages/payments.md#style-it).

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

- The card fields keep what the shopper typed on a page left open for hours.
- An express button that is placing its order takes no second press.
- The express buttons' logos load as pictures. A logo that does not load shows the method's name.

## New guide: Payments

One page for everything about payments: add them, style them, check the form, show errors and test a
payment. [Payments](building-pages/payments.md)
