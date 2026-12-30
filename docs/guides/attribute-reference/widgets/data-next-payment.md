---
title: 'data-next-payment'
group: 'Attribute Reference/Widgets'
order: 602
---

# data-next-payment

Shows the payment methods of your campaign. Turn a method on in the campaign and it appears. Turn
it off and it is gone.

There are two ways to use it:

| You write                  | The SDK does                                |
| -------------------------- | ------------------------------------------- |
| An empty `<div>`           | Draws every method for you                  |
| Your own radios and fields | Hides the radios the campaign does not have |

To show only some methods on a page, list them in `paymentConfig.paymentMethods`:
[Settings](../../building-pages/payments.md#settings).

## Let the SDK draw it

Leave the `<div>` empty:

```html
<div data-next-payment></div>
<p data-next-query="checkout.errors.payment"></p>
```

The SDK draws one row per method: the card first, then the others in the order of the campaign.

![The payment methods the SDK draws: Credit Card picked on a tinted row with its brands, and under it the card number with a lock, the expiry and the CVV with a card picture, then Apple Pay and PayPal](data-next-payment-card.svg)

- **Card**: a radio, a name and the card brands. The card fields open under it when it is picked. Once
  the typed number's brand is known, the number field shows it in place of its lock.
- **Every other method**: a radio, a name and an icon. A short note opens under it when it is
  picked.

![PayPal picked: under it a picture of a page leading to PayPal, Continue to PayPal to pay, and a line saying the shopper comes back after](data-next-payment-note.svg)

This is the HTML it draws, so you can style it:

```html
<div data-next-payment>
  <div class="next-payment-method" data-next-value="card_token" data-next-selected>
    <label class="next-payment-option">
      <input type="radio" class="next-payment-radio" />
      <span class="next-payment-label">Credit Card</span>
      <span class="next-payment-icon" data-next-brand="visa"><img /></span>
      <span class="next-payment-icon" data-next-brand="mastercard"><img /></span>
      <!-- one per brand -->
    </label>
    <div class="next-payment-fields">
      <div class="next-payment-field" data-next-field="card.number"></div>
      <div class="next-payment-field" data-next-field="card.cvv"></div>
      <input class="next-payment-field" data-next-field="card.expiry" />
    </div>
  </div>

  <div class="next-payment-method" data-next-value="paypal">
    <label class="next-payment-option">
      <input type="radio" class="next-payment-radio" />
      <span class="next-payment-label">PayPal</span>
      <span class="next-payment-icon"><img /></span>
    </label>
    <div class="next-payment-note">
      <span class="next-payment-icon"><img /></span>
      <p class="next-payment-note-title">Continue to PayPal to pay</p>
      <p class="next-payment-note-text">You approve the payment at PayPal, then come back here.</p>
    </div>
  </div>
</div>
```

| Class                  | What it is                                         |
| ---------------------- | -------------------------------------------------- |
| `.next-payment-method` | One method                                         |
| `.next-payment-option` | Its row: the radio, the name and the icon          |
| `.next-payment-icon`   | The icon. A method without an icon has no such tag |
| `[data-next-brand]`    | A card brand's icon, on the card's row             |
| `.next-payment-fields` | The card fields                                    |
| `.next-payment-field`  | One card field                                     |
| `.next-payment-note`   | The note under a method that is not the card       |

The picked method has `data-next-selected`. Once the typed number's brand is known, the number's
container has `data-next-card-brand="visa"` and the brand's picture in `--next-card-brand-icon`. A
field's state and message: [Style it](../../building-pages/payments.md#style-it).

The brands are Visa, Mastercard, American Express and Discover. To show others, list them:

```html
<script>
  window.nextConfig = {
    paymentConfig: { paymentMethods: { card_token: { brands: ['visa', 'mastercard', 'jcb'] } } },
  };
</script>
```

The brands with an icon: `visa`, `mastercard`, `american_express`, `discover`, `diners_club`, `jcb`,
`maestro`, `dankort`.

The look above is the SDK's default. Your own CSS on these classes replaces it. An icon's height takes a
longer selector, such as `[data-next-payment] .next-payment-icon img`: 24px, and 40px in the note. Three
variables recolour the look, set on `:root` so the express buttons' focus ring follows too:

| Variable                  | What it sets                                                                  | Default     |
| ------------------------- | ----------------------------------------------------------------------------- | ----------- |
| `--next-payment-accent`   | The picked radio and its row, a field in focus, focus rings, the note's arrow | `#1a73e8`   |
| `--next-payment-border`   | The list's border, the lines between methods, the field borders               | `#8080804d` |
| `--next-payment-selected` | The background of the picked method, its fields or note included              | `#8080801a` |

### Change the note's text

Set these two keys in [`translations`](../setup/language.md). The SDK puts the method's name where you write `{method}`:

| Key                      | Default                                                   |
| ------------------------ | --------------------------------------------------------- |
| `payment.redirect.title` | Continue to {method} to pay                               |
| `payment.redirect.note`  | You approve the payment at {method}, then come back here. |

## Write your own layout

Put your radios and fields inside the `<div>`. The SDK then draws nothing. It only hides a radio,
with its label, when the campaign does not have that method:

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

The label of the picked radio has `data-next-selected`.

## The card fields

| Field         | What you write     | Who draws the input  |
| ------------- | ------------------ | -------------------- |
| `card.number` | An empty `<div>`   | The payment provider |
| `card.cvv`    | An empty `<div>`   | The payment provider |
| `card.expiry` | Your own `<input>` | You                  |

- **Number and CVV**: set the text colour, size and font with the `--next-card-*` variables on the
  `<div>`. See [Payments](../../building-pages/payments.md#style-it).
- **Expiry**: the SDK formats it as the shopper types. It keeps digits only, `5` becomes `05`, and
  `1230` becomes `12 / 30`. A four-digit year works too.
