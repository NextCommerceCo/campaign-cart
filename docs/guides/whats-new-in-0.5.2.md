---
title: "Start Here/What's new in 0.5.2"
group: 'Start Here'
category: 'Start Here'
order: 3
---

# What's new in 0.5.2

One new setting for the GA4 destination and one checkout fix. Your page works without changes.

## New

- **Keep an event off GA4.** `blockedEvents` now works for the GA4 destination too, by tracking
  event name:

  ```js
  window.nextConfig = {
    analytics: {
      destinations: { ga4: { enabled: true, blockedEvents: ['upsell_completed'] } },
    },
  };
  ```

  [Destinations](analytics-reference/destinations/overview.md#config)

## Fixed

- Address suggestions stay closed once the shopper has left the address field. A lookup that
  answers later shows when the shopper returns to the field.
