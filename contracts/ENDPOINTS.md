# Storefront endpoints — quick reference

The paths below are relative to `{API_BASE}`. Shop endpoints begin with `/shop/api/`; payment capture is under `/payments/`. This is the single-partner customer flow, not partner administration.

| Method | Path | Bearer | Purpose |
|--------|------|--------|---------|
| GET | `/shop/api/partners/{partner_id}/` | Optional | Store profile + gating fields (`is_open`, `min_order_amount`, opening hours, `storefront.allow_anonymous_checkout`) |
| GET | `/shop/api/partners/{partner_id}/categories/` | Optional | Menu categories only (paginated envelope — **no** profile fields; use the partner detail row above for those) |
| GET | `/shop/api/categories/` | Optional | Category roots |
| GET | `/shop/api/categories/{id}/` | Optional | Category detail |
| GET | `/shop/api/categories/{breadcrumbs}/` | Optional | Category by its slug path |
| GET | `/shop/api/countries/` | Optional | Supported countries for address forms |
| GET | `/shop/api/countries/{country_code}/` | Optional | Country detail |
| GET | `/shop/api/options/` | Optional | Product option definitions |
| GET | `/shop/api/options/{id}/` | Optional | One option definition |
| GET | `/shop/api/attribute-option-groups/` | Optional | Product option groups |
| GET | `/shop/api/attribute-option-groups/{id}/` | Optional | One product option group |
| GET | `/shop/api/products/` | Optional | Product list; use `size`, `page`, search and category filters |
| GET | `/shop/api/products/{id_or_slug}/` | Optional | Product details/options |
| GET | `/shop/api/ranges/` | Optional | Optional public product collections; requires partner scope |
| GET | `/shop/api/ranges/{id}/` | Optional | Product collection detail |
| GET | `/shop/api/basket/` | Optional | Read the current partner basket; `Session-Id` required |
| POST | `/shop/api/basket/add-product/` | Optional | Add a product; `Session-Id` required |
| PATCH | `/shop/api/baskets/{basket_id}/lines/{line_id}/` | Optional | Change a basket line |
| DELETE | `/shop/api/baskets/{basket_id}/lines/{line_id}/` | Optional | Remove a basket line |
| DELETE | `/shop/api/baskets/{basket_id}/` | Optional | Clear/delete a basket |
| POST | `/shop/api/basket/add-voucher/` | Optional | Apply a promo code (`vouchercode`) |
| DELETE | `/shop/api/basket/vouchers/{code}/` | Optional | Remove a promo code and return the updated basket |
| GET | `/shop/api/basket/recommendations/` | Optional | Optional basket-related product recommendations |
| GET | `/shop/api/basket/shipping-methods/` | Optional | List available shipping methods for the current basket |
| POST | `/shop/api/basket/shipping-methods/` | Optional | Quote shipping/pickup options for an address; `Session-Id` required |
| GET | `/shop/api/user-addresses/` | **Required** | List saved shopper addresses |
| POST | `/shop/api/user-addresses/` | **Required** | Save a shopper address |
| GET | `/shop/api/user-addresses/{id}/` | **Required** | Read one saved shopper address |
| PATCH | `/shop/api/user-addresses/{id}/` | **Required** | Update a saved shopper address |
| DELETE | `/shop/api/user-addresses/{id}/` | **Required** | Delete a saved shopper address |
| GET | `/shop/api/checkout/payment-methods/available/` | Optional | Available methods; optional `country` (ISO-2) |
| GET | `/shop/api/checkout/payment-methods/currencies/` | Optional | Supported currencies by partner and payment method |
| POST | `/shop/api/checkout/` | Optional | Place an order; `Session-Id` required, `Idempotency-Key` recommended |
| GET | `/shop/api/checkout/payment-states/{order_id}/` | Optional | Lightweight payment polling |
| GET | `/shop/api/orders/` | **Required** | Signed-in shopper order history |
| GET | `/shop/api/orders/{id-or-number}/` | Optional | Order details; Bearer for signed-in order, token/session for guest order |
| POST | `/shop/api/orders/{id-or-number}/claim/` | **Required** | Claim a guest order after sign-in; send `X-Order-Token`, no body (see [ORDERS.md](ORDERS.md#claim-a-guest-order-after-sign-in)) |
| POST | `/shop/api/orders/{id-or-number}/cancel/` | **Required** | Cancel an eligible order owned by the shopper; no body (see [ORDERS.md](ORDERS.md#cancel-your-own-order)) |
| GET | `/shop/api/orders/{id-or-number}/receipt/` | Optional | Receipt JSON; add `?format=pdf&document=receipt` for PDF |
| GET | `/shop/api/orders/{id-or-number}/assets/` | Optional | Digital assets granted by an eligible order |
| GET | `/shop/api/products/{id}/digital-assets/` | Optional | Product digital-asset catalogue/preview information |
| GET | `/shop/api/digital-assets/preview/{token}/` | Token URL | Preview a public sample asset |
| POST | `/shop/api/digital-assets/assets/{id}/download/` | **Required** | Refresh a download URL for an eligible account asset |
| GET | `/shop/api/digital-assets/download/{token}/` | Token URL | Download using the signed URL returned by the API |
| GET | `/shop/api/digital-assets/library/` | **Required** | Signed-in shopper digital asset library |
| GET | `/shop/api/start-session/` | **Required** | Upgrade the existing cart session after OIDC login |
| GET | `/auth/api/user/` | **Required** | Signed-in shopper profile |
| PATCH | `/auth/api/user/` | **Required** | Update allowed profile fields |

| Method | Path | Bearer | Purpose |
|--------|------|--------|---------|
| POST | `/payments/process/{token}/` | Usually not required | Begin/continue payment capture; inspect the JSON `status` |

### Hosted checkout (optional partner-server flow)

Partner-server routes authenticate with `X-Partner-Checkout-Key` (plus the platform `Authorization: Api-Key` where that middleware is enabled). Hosted-page routes authenticate with `X-Hosted-Checkout-Token`. See [HOSTED-CHECKOUT.md](HOSTED-CHECKOUT.md).

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| POST | `/shop/api/checkout/sessions/` | Partner checkout key + `Session-Id` + `Idempotency-Key` | Create/replay a hosted checkout session for the session's open partner basket |
| GET | `/shop/api/checkout/sessions/{session_id}/` | Partner checkout key | Retrieve session for server-side verification |
| POST | `/shop/api/checkout/sessions/{session_id}/expire/` | Partner checkout key | Expire/revoke a session |
| GET | `/shop/api/checkout/sessions/resolve/` | Hosted capability header | Resolve session, read-only basket, partner config |
| GET | `/shop/api/checkout/sessions/basket/` | Hosted capability header | Refresh session basket |
| GET | `/shop/api/checkout/sessions/shipping-methods/` | Hosted capability header | List shipping methods |
| POST | `/shop/api/checkout/sessions/shipping-methods/` | Hosted capability header | Quote shipping with an address |
| GET | `/shop/api/checkout/sessions/payment-methods/` | Hosted capability header | Available payment methods |
| POST | `/shop/api/checkout/sessions/submit/` | Hosted capability header + `Idempotency-Key` | Submit through the checkout pipeline |
| GET | `/shop/api/checkout/sessions/payment-status/` | Hosted capability header | Poll session/order/payment state |
| POST | `/shop/api/checkout/sessions/expire/` | Hosted capability header | Revoke this capability/session |

Hosted checkout webhooks (partner server): `checkout.session.created`, `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`.

### Partner checkout key management (FikaShop Admin/Mobile, staff bearer)

Partner staff and platform superusers manage hosted-checkout keys in FikaShop Admin (Settings → Security → API keys) or FikaShop Mobile (Settings → Developer → API keys for staff/superuser accounts). The underlying management routes use normal OIDC bearer/session auth and `Partner.has_staff_access`:

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| GET | `/shop/api/partner-checkout/partners/` | Staff Bearer | Partners whose checkout keys the caller may manage |
| GET | `/shop/api/partner-checkout/credentials/?partner=<id\|code>` | Staff Bearer | List key metadata (never returns secrets) |
| POST | `/shop/api/partner-checkout/credentials/` | Staff Bearer | Create key (`partner`, `name`, `mode`, `allowed_origins`); raw `key` returned once |
| POST | `/shop/api/partner-checkout/credentials/{id}/revoke/` | Staff Bearer | Revoke a key immediately |
| POST | `/shop/api/partner-checkout/credentials/{id}/rotate/` | Staff Bearer | Atomically replace and revoke the old key; new raw `key` returned once |

These management routes are for the FikaShop Admin/Mobile UI—not storefront clients—and reject `X-Partner-Checkout-Key`. Storefront backends only consume the issued key as a server-side secret ([HOSTED-CHECKOUT.md](HOSTED-CHECKOUT.md#obtaining-and-managing-the-partner-checkout-key)).

### OIDC issuer (separate host)

Use the issuer supplied for your integration. The FikaChu reference issuer is `https://oidc.fikachu.com`.

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/.well-known/openid-configuration` | Discover issuer endpoints |
| GET | `/authorize/` | Authorization Code + PKCE sign-in |
| POST | `/token/` | Exchange code or refresh token |
| GET | `/userinfo/` | Optional user profile |

Guest checkout is available only when enabled for the store and deployment.

Guest order access can use the placing `Session-Id` or the returned `guest_access_token` sent as `X-Order-Token`.

For staff-only catalogue, voucher and order management routes, see [OUT-OF-SCOPE.md](OUT-OF-SCOPE.md); they are not storefront endpoints. OpenAPI snapshot: [openapi-storefront.yaml](openapi-storefront.yaml).

List responses vary. Follow `next` URLs when present; not every endpoint returns the same pagination envelope.

`{id-or-number}` accepts the numeric order `id` **or** the order `number`. `number` is a **string** and may be alphanumeric (guest order numbers often are) — use the field you stored from the checkout response consistently.
