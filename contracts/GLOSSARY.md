# Storefront glossary

| API term | Plain-language meaning |
|-----------|------------------------|
| Partner | The store/seller whose catalog and basket this storefront serves. |
| Partner ID / code | The store identifier supplied for the integration; send it as `X-Partner-Id` on every shop call, and as `?partner={PARTNER_ID}` on catalogue/shipping/payment-method/checkout calls (the header alone does not filter `/products/`). |
| `Session-Id` | A persistent cart-session identifier. It is not a login token. |
| `start-session` | Attaches a signed-in shopper to the existing anonymous cart and merges eligible baskets. |
| Product group / range | An optional curated collection of products. |
| Stockrecord | A store-specific product offer: price, stock and availability. |
| Modifier group | A set of configurable add-ons/options for a product (for example, toppings). |
| Voucher | A promo/discount code applied to a basket. |
| Shipping method | A delivery, pickup or other fulfilment choice returned by a shipping quote. |
| Fulfilment address | The store/warehouse selected to prepare or dispatch the order. |
| `method_type` | The key for the payment block in the checkout request (for example, `cash` or `online-payments`). |
| Payment `variant` / `code` | The specific payment method selected (for example, `mpesa`). |
| `input_fields` | Provider-specific payment details described by the available payment-method response. |
| `display_*` | Converted amounts for presentation in the shopper's chosen currency. Base money fields remain the values used for charging. |
| Guest order token | The `guest_access_token` returned by guest checkout; send it as `X-Order-Token` to retrieve that order without signing in. |
| Hosted checkout session | A partner-server-created checkout record (`fcs_…`) wrapping the shopper's open partner basket; created with `X-Partner-Checkout-Key` and the shopper's `Session-Id`. |
| Hosted checkout capability | A signed, expiring session token carried in `session.url` as `?token=…` and sent by the hosted page as `X-Hosted-Checkout-Token`. Treat as a secret. |
| Partner checkout key | Server-side credential (`sk_fika_{test\|live}_…`) sent as `X-Partner-Checkout-Key`; issued once via FikaShop Admin/Mobile or CLI and restricted to allowlisted HTTPS return origins. |

Use the literal API field and endpoint names in requests. These definitions are only to make the concepts easier to understand.
