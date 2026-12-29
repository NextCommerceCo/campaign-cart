---
title: 'Campaign and params'
group: 'Attribute Reference/Objects'
order: 207
---

# Campaign and params

`campaign.*` is the campaign the loader names: `campaign.name`, `campaign.currency`,
`campaign.language`, and `campaign.available_currencies`, the currencies it sells in, each a
`code` and a `label`. `param.<name>` is a URL parameter of this visit, kept for the rest of the tab
(see [URL parameters](../setup/url-parameters.md)).

```html
<p data-next-show="param.banner != off">Summer sale</p>
<span data-next-query="param.price" data-next-format="currency"></span>
```

## Shipping methods

`campaign.shipping_methods` is the campaign's shipping methods. A `setShipping` button in a row
picks that row's method.

```html
<div data-next-each="campaign.shipping_methods">
  <template>
    <button data-next-action="setShipping">
      <span data-next-query="code"></span>
      <span data-next-query="price"></span>
      <span data-next-show="selected">Selected</span>
    </button>
  </template>
</div>
```

| Field         | What it is                                |
| ------------- | ----------------------------------------- |
| `shipping_id` | The method's id                           |
| `code`        | Its name in the campaign, like `standard` |
| `price`       | Its price in the campaign                 |
| `selected`    | `true` on the method the cart ships with  |
