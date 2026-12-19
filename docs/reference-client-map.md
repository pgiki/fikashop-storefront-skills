# Storefront screen-to-API map

This is a framework-neutral implementation map for a branded single-store storefront. It describes the API tasks each screen usually needs.

| Screen / task | Calls | Notes |
|---------------|-------|-------|
| App bootstrap | Create/persist `Session-Id`; configure API host and partner ID | Keep one UUID for the shopper and retain it across login |
| Store home | `GET /shop/api/partners/{partner_id}/` + `GET /shop/api/partners/{partner_id}/categories/` | Profile/gating fields (`is_open`, `opening_hours`, `min_order_amount`, `storefront.allow_anonymous_checkout`) come from the partner detail call; categories endpoint returns the menu only |
| Product browse | `GET /shop/api/products/?partner={partner_id}`, follow `next`; `GET /shop/api/products/{id}/` | `?partner=` is required to scope the list to the store (header alone returns all stores); render `display_*` prices when present |
| Cart | `GET /shop/api/basket/`; `POST /shop/api/basket/add-product/`; patch/delete returned line URLs | Send the same `Session-Id` and partner scope |
| Promo code | `POST /shop/api/basket/add-voucher/`; `DELETE /shop/api/basket/vouchers/{code}/` | Refresh or use the returned basket to show totals |
| Address and delivery | `POST /shop/api/basket/shipping-methods/`; optional `GET/POST /shop/api/user-addresses/` | Saved addresses need Bearer auth; coordinates use `[longitude, latitude]` |
| Checkout | `GET /shop/api/checkout/payment-methods/available/`; optional `/currencies/`; `POST /shop/api/checkout/` | Require a stable idempotency key and keep it for retries of that attempt |
| Payment | `GET /shop/api/orders/{id}/`; `POST /payments/process/{payment_reference}/` | Redirect responses must be HTTPS; do not assume capture retries are idempotent |
| Hosted checkout (optional) | Partner server `POST /shop/api/checkout/sessions/` → browser redirect to `session.url` → capability endpoints on hosted page → verify `GET /shop/api/checkout/sessions/{id}/` | Create/rotate/revoke `X-Partner-Checkout-Key` in FikaShop Admin/Mobile → API keys (shown once; allowed HTTPS origins set there) or get it from the FikaShop operator; keep it server-side. Capability is `?token=` in the query string, sent as `X-Hosted-Checkout-Token`; verify paid + signed `checkout.session.*` webhooks before fulfillment |
| Confirmation / history | `GET /shop/api/orders/{id}/`, `/orders/`, `/orders/{id}/receipt/` | Guest orders use `X-Order-Token` or the placing session where allowed |
| Guest order handoff | OIDC login → `GET /shop/api/start-session/` → `POST /shop/api/orders/{id}/claim/` | Retain and send the guest `guest_access_token` as `X-Order-Token` |
| Digital files | Product digital-assets listing → order assets → signed download URL | Downloads depend on the order/account's entitlement and payment state |

## Client implementation responsibilities

### Request setup

- Read the API host, partner identifier and optional display currency from your own app configuration.
- Send `X-Partner-Id` on store-scoped calls.
- Keep a stable `Session-Id` for the cart; it is not an access token.
- Send a Bearer access token only where the route needs a signed-in shopper.
- On `401`, refresh through the OIDC issuer and retry once; if refresh fails, sign the shopper out.

See [client-setup.ts](examples/client-setup.ts) for a small fetch wrapper. It uses placeholders you must replace and accepts a storage adapter.

### Cart and checkout

- Refresh the basket after cart/promo changes.
- Display the shipping choices returned by the API; do not invent shipping codes.
- Render payment input fields from the response to `payment-methods/available/`.
- Disable checkout while a request is in flight.
- Send the same `Idempotency-Key` when retrying the same checkout; wait for `Retry-After` on `425`.
- If `order.payments` is empty, show confirmation. Otherwise capture the payment and follow its returned status.

See [checkout-flow.ts](examples/checkout-flow.ts), [guest-checkout.ts](examples/guest-checkout.ts) and [payment-capture.ts](examples/payment-capture.ts). For optional FikaShop-hosted checkout see [HOSTED-CHECKOUT.md](../contracts/HOSTED-CHECKOUT.md) and [hosted-checkout.ts](examples/hosted-checkout.ts).

### Guest order security

- Store the `guest_access_token` returned at checkout in a protected location for the order flow.
- Send it as `X-Order-Token` when accessing that guest order without Bearer auth.
- After sign-in, call `start-session` with the same session UUID, then claim the order with `POST /orders/{id}/claim/`.
- Do not put guest tokens or payment references in analytics, logs or public links.

## Optional features

Product collections, recommendations, promo codes and digital products may not be configured for every store. Build the core browse/cart/checkout path first and treat optional responses as empty or unavailable.

See [OUT-OF-SCOPE.md](../contracts/OUT-OF-SCOPE.md) for APIs intentionally excluded from this customer storefront integration.
