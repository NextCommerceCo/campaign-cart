---
title: 'Attribution'
group: 'Attribution'
order: 0
---

# Attribution

The SDK sends an `attribution` object with the cart and the order: where the shopper came from,
so the store and its apps (Everflow, the Meta Conversions API, AXON) can credit the sale. A page
needs no code for it. The params of the first page of the tab are kept for the rest of the tab, and
same-site links carry them on.

```json
{
  "affiliate": "123",
  "utm_source": "facebook",
  "subaffiliate1": "adset-9",
  "funnel": "summer",
  "metadata": {
    "landing_page": "https://shop.test/?utm_source=facebook&affid=123",
    "fb_fbp": "fb.1.1733212345.987",
    "ax_aleid": "",
    "fbclid": "IwAR0x",
    "quiz_result": "dry-skin"
  }
}
```

## Fields

| Field                                   | From                                                               |
| --------------------------------------- | ------------------------------------------------------------------ |
| `utm_source`, `_medium`, `_campaign`, … | `?utm_source`, `?utm_medium`, …                                    |
| `gclid`                                 | `?gclid`                                                           |
| `affiliate`                             | `?affid`, else `?aff`                                              |
| `subaffiliate1`–`5`                     | `?subaffiliate1`, else `?sub1`; 225 characters at most             |
| `funnel`                                | `?funnel`, else the loader's `data-funnel`, else the campaign name |
| `everflow_transaction_id`               | `setMetadata`, else `?evclid`, else `localStorage.evclid`          |

## `metadata`

| Key                                                          | From                                                              | Cart | Order |
| ------------------------------------------------------------ | ----------------------------------------------------------------- | ---- | ----- |
| `landing_page`, `referrer`                                   | The tab's first page and its referrer                             | ✓    | ✓     |
| `domain`                                                     | The page's host name                                              | ✓    | ✓     |
| `device`, `device_type`                                      | The user agent; `mobile` on a touch screen, else `desktop`        | ✓    | ✓     |
| `fb_fbp`, `fb_fbc`                                           | The `_fbp` and `_fbc` cookies                                     | ✓    | ✓     |
| `fb_pixel_id`                                                | The page's `fbq('init', …)`                                       | ✓    | ✓     |
| `ax_aleid`, `ax_alart`, `ax_axwrt`                           | AppLovin's `_axeid`, `_axart` and `_axwrt` cookies                | ✓    | ✓     |
| `fbclid`, `ttclid`, `msclkid`, `gbraid`, `wbraid`, `clickid` | The URL param of the same name, when there is one                 | ✓    | ✓     |
| `user_ip`                                                    | The shopper's IP, once the SDK has looked up where the shopper is | ✓    | ✓     |
| `sdk_version`, `conversion_timestamp`                        | The SDK; the time it was sent, in milliseconds                    | ✓    | ✓     |
| `ax_event_source_url`                                        | The checkout page, without its query                              |      | ✓     |
| Any other key                                                | [`next.actions.setMetadata`](./javascript-api.md)                 | ✓    | ✓     |

Cookies are read, URL-decoded, when the cart or order is sent, so a pixel that sets one after the
page loads is still in time; a cookie that is not set sends `''`. Each value is cut to 2000
characters. A key the page sets with `setMetadata` takes the place of the SDK's own.

The cart is the Open Cart, saved when the shopper gives an email or phone at checkout. Tracking
events carry a smaller copy, `attribution` in the [event envelope](/sdkevent).
