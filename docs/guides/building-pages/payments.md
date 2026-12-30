---
title: 'Building Pages/Payments'
group: 'Building Pages'
category: 'Building Pages'
---

# Payments

How a checkout page takes payment: how to add it, style it, check the form and show what went wrong.

![The payment methods the SDK draws: Credit Card picked on a tinted row with its brands, and under it the card number with a lock, the expiry and the CVV with a card picture, then Apple Pay and PayPal](../attribute-reference/widgets/data-next-payment-card.svg)

## Use it

```html
<form data-next-checkout data-next-go="upsell.html">
  …
  <div data-next-express></div>
  <div data-next-payment></div>
  <p data-next-query="checkout.errors.payment"></p>
  <button>Complete order</button>
</form>
```

| You write                                                                | The SDK draws                                            |
| ------------------------------------------------------------------------ | -------------------------------------------------------- |
| [data-next-payment](../attribute-reference/widgets/data-next-payment.md) | A radio per method, with the card fields under the card  |
| [data-next-express](../attribute-reference/widgets/data-next-express.md) | A button per express method; hidden when there are none  |
| `data-next-query="checkout.errors.payment"`                              | Why a payment did not go through                         |
| `data-next-go` on the form                                               | Nothing: it names the page the shopper goes to once paid |

The campaign decides which methods show, and in what order. One it adds later shows without an SDK
update, unless the page lists the methods it supports: [Settings](#settings).

![Five express buttons: PayPal, Apple Pay and Google Pay in a row, Shop Pay and Link sharing the row under it](../attribute-reference/widgets/data-next-express.svg)

An express button pays without the form, at the provider. Apple Pay opens its payment sheet on the page
instead once the page's domain is verified for Apple Pay:
[Apple Pay on the page](../attribute-reference/widgets/data-next-express.md#apple-pay-on-the-page).

## Methods

| Method            | Code         | Express button | Form checked before paying in the form |
| ----------------- | ------------ | -------------- | -------------------------------------- |
| Card              | `card_token` |                | Every field                            |
| PayPal            | `paypal`     | ✓              | What `validate` asks                   |
| Apple Pay         | `apple_pay`  | ✓              | What `validate` asks                   |
| Google Pay        | `google_pay` | ✓              | What `validate` asks                   |
| Shop Pay          | `shop_pay`   | ✓              | What `validate` asks                   |
| Link              | `link`       | ✓              | Every field                            |
| Klarna            | `klarna`     |                | Every field                            |
| Afterpay          | `afterpay`   |                | Every field                            |
| Affirm            | `affirm`     |                | Every field                            |
| iDEAL             | `ideal`      |                | Every field                            |
| Bancontact        | `bancontact` |                | Every field                            |
| SEPA Direct Debit | `sepa_debit` |                | Every field                            |
| Twint             | `twint`      |                | Every field                            |
| Swish             | `swish`      |                | Every field                            |

Apple Pay is not shown on an Android device, in the form or as a button.

Which also take upsells:
[Payment methods](https://developers.nextcommerce.com/docs/admin-api/guides/payment-methods).

## Settings

Optional: `paymentConfig` lists the methods the page supports, and how each one pays. Set it in the
`<head>`, before the [loader script](../attribute-reference/setup/loader-script.md):

```html
<script>
  window.nextConfig = {
    paymentConfig: {
      paymentMethods: {
        card_token: {},
        paypal: { validate: ['email', 'first_name', 'last_name'] },
        klarna: {},
      },
      expressPaymentMethods: {
        paypal: {},
        apple_pay: { flow: 'redirect' },
      },
    },
  };
</script>
```

`paymentMethods` is the methods in the form, `expressPaymentMethods` the express buttons. Each key is the
[code](#methods) of a method the page supports, with its settings, or `{}` for none.

| The page sets | Shows                                      |
| ------------- | ------------------------------------------ |
| Neither list  | Every method the campaign offers           |
| A list        | The methods in it that the campaign offers |
| An empty list | No method                                  |

The order is the campaign's, with the card first in the form.

| Setting    | In                                | For                                     | Values                                                                | Default                                            |
| ---------- | --------------------------------- | --------------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------- |
| `validate` | `paymentMethods`                  | PayPal, Apple Pay, Google Pay, Shop Pay | `'all'`, `'none'`, or the fields to check                             | `'all'`                                            |
| `flow`     | `expressPaymentMethods`           | Apple Pay                               | `'native'`: its payment sheet on the page. `'redirect'`: at the store | `'native'` on a verified domain, else `'redirect'` |
| `button`   | `expressPaymentMethods`           | Apple Pay, when `native`                | The options of the Apple Pay button                                   | `{ buttonType: 'plain', buttonColor: 'black' }`    |
| `brands`   | `paymentMethods`, on `card_token` | Card                                    | The card brands on the card's row                                     | Visa, Mastercard, American Express, Discover       |

`native` needs the page's domain verified for Apple Pay. Until then, and on a device with no payment sheet,
Apple Pay uses `redirect`:
[Apple Pay on the page](../attribute-reference/widgets/data-next-express.md#apple-pay-on-the-page).

## Style it

`data-next-payment` and `data-next-express` come with a default look. `--next-payment-accent` sets its colour
(the picked radio and its row, the field in focus, the focus rings), and your own CSS replaces the look: the SDK
sets attributes and classes, so style those:

| To style                                   | Select                                                                      |
| ------------------------------------------ | --------------------------------------------------------------------------- |
| A method, and the picked one               | `[data-next-value="paypal"]`, `[data-next-selected]`                        |
| A field the checkout refused               | `[data-next-invalid]`, and its message `.next-error-label`                  |
| The card number or CVV in focus            | `.next-focused` on its container                                            |
| A card brand on the card's row             | `[data-next-brand="visa"]`                                                  |
| The card number's container, a brand typed | `[data-next-card-brand="visa"]`                                             |
| An express button                          | `.payment-btn`, `.cc-paypal`, `.cc-apple-pay`, …                            |
| An express button while it pays            | `.next-loading`; `:disabled` while the cart is empty or the order is placed |
| The button while the order is placed       | `button[aria-busy="true"]`                                                  |

```css
:root {
  --next-payment-accent: #0a7c53;
}
[data-next-invalid] {
  border-color: #c5221f;
}
```

Each express button has the background its logo is made for; `.payment-btn.cc-paypal { background-color: … }`
sets your own.

| Button                | Default   |
| --------------------- | --------- |
| PayPal                | `#ffc439` |
| Apple Pay, Google Pay | `#000000` |
| Shop Pay              | `#5433eb` |
| Link                  | `#00d66f` |

The other variables of the look, and your own layout, with the radios and fields written inside
`data-next-payment`: [data-next-payment](../attribute-reference/widgets/data-next-payment.md).

The card number and CVV are drawn by the payment provider inside your container. Style the container
(border, height, padding) as any other element. The text inside, the space around it and the field's
background are set with CSS variables on the container, read when the fields are drawn:

| Variable                        | Sets                      | Default                                                  |
| ------------------------------- | ------------------------- | -------------------------------------------------------- |
| `--next-card-color`             | The text colour           | `#212529`                                                |
| `--next-card-font-size`         | The text size             | `.925rem`                                                |
| `--next-card-font-weight`       | The text weight           | `400`                                                    |
| `--next-card-font-family`       | The font                  | The system font                                          |
| `--next-card-placeholder-color` | The placeholder's colour  | The provider's                                           |
| `--next-card-background`        | The field's background    | The provider's                                           |
| `--next-card-padding`           | The space around the text | `1px 40px 1px 2px` for the number, `1px 2px` for the CVV |

```css
[data-next-field='card.number'],
[data-next-field='card.cvv'] {
  --next-card-color: #f4f1ea;
  --next-card-font-size: 16px;
  --next-card-placeholder-color: #8a857c;
}
```

The fields are in the provider's frame, so a font the page loads itself is not there: name fonts the
shopper's device has. A size in `px` is the same inside the frame as on the page.

## Validation

![The card form after Complete order with no expiry date or security code: the number 4111 1111 1111 1111 has the Visa brand in its field, and the expiry and the CVV have a red border, each with its message under it](payments/validation.svg)

Nothing to set up: the SDK checks the form when the shopper pays, marks each field and shows its message.

| The shopper pays with                        | Checked first                                   |
| -------------------------------------------- | ----------------------------------------------- |
| A card, or a method with `Every field` above | The whole form, then the card fields            |
| A wallet picked in the form                  | What its `validate` asks; unset, the whole form |
| An express button                            | Nothing: the wallet gives the shopper's details |

`validate` is set per method in `paymentConfig.paymentMethods` ([Settings](#settings)). To change a
message, set its key in `nextConfig.translations` ([Language](../attribute-reference/setup/language.md)).

## Errors

![A declined card: the card fields keep what was typed, and "Your card couldn’t be processed. Try again." shows under the payment methods](payments/declined.svg)

The shopper stays on the checkout, the cart is kept, and the reason shows in `checkout.errors.payment`.

| What happened                         | The shopper sees                                                 |
| ------------------------------------- | ---------------------------------------------------------------- |
| The card is declined                  | The reason, by the gateway's code (`payment.errors.<code>`)      |
| Not paid at the provider              | The checkout again with `?payment_failed=true` and the same cart |
| Back from the provider without paying | The checkout as it was; paying again places a new order          |

To do more than show the text, listen:

```js
next.on('payment.failed', (data) => {
  console.log(data.method, data.error.code, data.error.decline_code);
});
```

Every event of a payment: [Payment lifecycle](../event-reference/payments/lifecycle.md).

## Test a payment

Pay on your own page with a test card: any future expiry date, any CVV. The order is a test order, and no
money moves.

| Card number           | What it tests                      |
| --------------------- | ---------------------------------- |
| `6011 1111 1111 1117` | A payment that goes through        |
| `6011 0009 9013 9424` | A payment that asks for 3-D Secure |

Add `?ignore=true` to the page URL so the test order sends no tracking
([URL parameters](../attribute-reference/setup/url-parameters.md)). A declined card needs the store's test
gateway: [Testing](https://developers.nextcommerce.com/docs/testing).

## When the shopper pays

1. The form is checked, as [Validation](#validation) says.
2. The SDK waits for the cart's latest price, so the order matches what the page shows.
3. A card is turned into a token by the payment provider.
4. The order is created. Paid at once, the shopper goes to the page `data-next-go` names. Otherwise
   the shopper goes to the provider to finish (PayPal, Klarna, a wallet, 3-D Secure) and comes back
   to that page once paid.

The button cannot be pressed twice: it is disabled, and the cart is frozen, until the order answers.

## Card details

The card number and security code are typed into fields the payment provider hosts, so they never
reach the page or the SDK, as PCI DSS asks. Those fields also forget what was typed:

| What                | Forgotten                      | The shopper sees                                                |
| ------------------- | ------------------------------ | --------------------------------------------------------------- |
| Security code (CVV) | 3 minutes after its last digit | Its field asks for it again (`payment.card.cvv.errors.cleared`) |

## Nothing shows?

| The page shows            | Check                                                                                                                                           |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| No method, or one missing | The campaign's payment methods, and `paymentMethods` when the page sets it                                                                      |
| No card fields            | The campaign has a payment environment key, and the page has `card.number` and `card.cvv`                                                       |
| No express buttons        | The campaign's express methods, and `expressPaymentMethods` when the page sets it; Apple Pay never shows on Android, in the form or as a button |
| Apple Pay leaves the page | Its `flow`, whether the page's domain is verified for Apple Pay, and whether the device has its payment sheet                                   |

`?debug=1` on the page URL logs what the SDK does and adds the debug panel
([Debugging](../javascript-api.md#debugging-with-debug1)).
