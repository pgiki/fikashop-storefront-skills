# Fikashop storefront — integration contract

Agent fast path distilled from [docs/storefront-integration.md](../docs/storefront-integration.md). Use with fixtures in [fixtures/](fixtures/).

**Also see:** [CATALOG.md](CATALOG.md) · [PAYMENT-FIELDS.md](PAYMENT-FIELDS.md) · [HOSTED-CHECKOUT.md](HOSTED-CHECKOUT.md) · [DIGITAL-ASSETS.md](DIGITAL-ASSETS.md) · [ORDERS.md](ORDERS.md) · [AUTH-SCREENS.md](AUTH-SCREENS.md) · [CHECKLIST.md](CHECKLIST.md)

```mermaid
flowchart LR
  App[Storefront] -->|X-Partner-Id + Session-Id| Shop[shop/api]
  App -->|Bearer| OIDC[oidc.fikachu.com]
  App -->|capture| Pay[payments/process]
```

---

## 1. Bootstrap

### Environment

| Variable | Example | Purpose |
|----------|---------|---------|
| `API_BASE` | `https://api.fikashop.app` | Reference shop + payments host; use the assigned host for a custom deployment |
| `OIDC_ISS` | `https://oidc.fikachu.com` | IdP |
| `OIDC_CLIENT_ID` | `your-client-id` | OAuth2 public client (PKCE) |
| `OIDC_REDIRECT_URI` | `https://your-store.com/auth` | Must match IdP registration |
| `PARTNER_ID` | supplied ID or store code | `X-Partner-Id` on partner-scoped shop calls |
| `CURRENCY` | `USD` (or `TZS`) | Optional shopper display currency sent as `X-Currency` on shop calls |

### Session-Id

Format: `SID:{ANON|AUTH}:{api_hostname}:{uuid}`

- `api_hostname` = hostname from `API_BASE` without port.
- Generate UUID v4 once per device/browser; **persist** it in durable storage. On web, use your chosen browser storage or a server-side session/BFF; in a native app, use secure platform storage.
- On login: **keep UUID**, change `ANON` → `AUTH`, call `GET /shop/api/start-session/`.
- On logout: clear tokens; **new** anon session.

Fixture: [start-session.json](fixtures/start-session.json)

### HTTP client pattern

For partner-scoped storefront requests:

```
X-Partner-Id: {PARTNER_ID}
X-Currency: {CURRENCY}
Session-Id: {SESSION_ID}
Accept: application/json
Authorization: Bearer {ACCESS_TOKEN}   # when authenticated
```

Optional `?partner={PARTNER_ID}` on basket, add-product, checkout, payment-methods (mirrors reference client behavior).

### Multi-currency display (recommended default)

Optionally send `X-Currency` (shopper's currency, e.g. `USD`; omit it to use base-currency amounts). Responses add converted fields next to unchanged base fields. Naming mirrors base fields: converted amounts use `display_<base_field>` with one shared `display_currency` + `exchange_rate` per object:

- Stockrecords: `display_price` (+ `display_currency`, `exchange_rate`).
- Basket: `display_total_incl_tax`; basket/order lines: `display_price_incl_tax`.
- Orders: `display_total_incl_tax` (locked quote frozen at checkout — later rate changes never rewrite receipts).
- Gateway payments: `display_total`, `display_captured_amount`.
- Invoices: `display_total`, `display_balance`.

Rules: render `display_*`; keep base `price`/`total` + `*_currency` for money logic (charged/settled amounts); never sum display lines into a total — use the converted total. Unknown/unrated codes return `400` with `supported_currencies` — retry without the header or offer the list. Example: [display-price.ts](../docs/examples/display-price.ts).

Wire-shape notes (both have crashed strict clients before):
- `exchange_rate` is serialized as a **string** (`"1"`, `"0.000338"`), never a JSON number — accept `number | string` and coerce with `Number(...)`.
- Basket/order line `attributes[].value` is **JSON, not always a string**: classic options are strings, but machine attributes like the domain `domain_quote` arrive as objects. Never type it `string`-only; render via a `formatAttributeValue(value: unknown)` that drops unrenderable objects instead of printing `[object Object]`.

### Bootstrap sequence

1. Load/create `Session-Id` (ANON).
2. Set `X-Partner-Id` on client.
3. If stored access token → set Bearer + AUTH session header.
4. If logged in: `GET /auth/api/user/` and/or `GET /shop/api/start-session/`.
5. On `401`: refresh via `{OIDC_ISS}/token/` (`grant_type=refresh_token`); retry once.

### OIDC (summary)

| Step | Endpoint |
|------|----------|
| Discovery | `GET {OIDC_ISS}/.well-known/openid-configuration` |
| Authorize | `GET {OIDC_ISS}/authorize/` — code + PKCE S256, scopes `openid profile email phone offline_access` |
| Token | `POST {OIDC_ISS}/token/` — `authorization_code` or `refresh_token` |
| Userinfo | `GET {OIDC_ISS}/userinfo/` |

### Start session (merge basket)

```http
GET /shop/api/start-session/
X-Partner-Id: {PARTNER_ID}
Authorization: Bearer {ACCESS_TOKEN}
Session-Id: SID:AUTH:{hostname}:{uuid}
```

Response: `{ "user": { … }, "basket_id": 17, "baskets": [{ … }] }`. `basket_id` is the current basket; `baskets` lists the shopper's open partner baskets. Send a valid Bearer token. The route returns `401` if not logged in.

### Guest or signed-in checkout

Guest checkout is **per shop**: read `storefront.allow_anonymous_checkout` from `GET /shop/api/partners/{PARTNER_ID}/` at bootstrap (it is not on the categories/basket/checkout payloads) and cache it. When enabled, checkout may be submitted without OIDC; persist the returned `guest_access_token` and send it as `X-Order-Token` to retrieve the guest order, receipt or payment state. Wallet and digital downloads still require login.

When the flag is false:

1. On submit while logged out → redirect to OIDC (do not checkout yet).
2. Preserve form in return URL (`is_preview=true&full_name=…`).
3. After token exchange → `start-session` → return to checkout → submit.

---

## 2. Catalog

### Store homepage (two calls)

```http
GET /shop/api/partners/{PARTNER_ID}/           # profile + gating fields
GET /shop/api/partners/{PARTNER_ID}/categories/ # menu categories only
```

The categories endpoint returns a **paginated envelope of categories only** (`{ page, count, results: [...] }`, categories with stock for this partner) — no profile fields. **UX/gating fields** (`is_open`, `opening_hours`, `min_order_amount`, `allow_shipping`, `allow_store_pickup`, `allow_dine_in`, `storefront.allow_anonymous_checkout`) come from the partner detail call. Fixtures: [partner-detail.json](fixtures/partner-detail.json), [partner-categories.json](fixtures/partner-categories.json).

### Products

```http
GET /shop/api/products/?partner={PARTNER_ID}&page=1&size=15
GET /shop/api/products/{id_or_slug}/
```

Many product lists return `{ page, count, total_pages, next, previous, results: [...] }`. Default `size=15`, maximum `10000` on shop list endpoints using the project pagination class. Follow `next` when present. Some endpoints return arrays or named objects instead of this envelope.

Catalog list/detail: `Session-Id` recommended; Bearer optional for anonymous browse.

### Product groups (ranges) — optional

Public curated product collections marked `is_public`. Requires partner scope.

```http
GET /shop/api/ranges/?partner={PARTNER_ID}
GET /shop/api/ranges/{id}/?partner={PARTNER_ID}
GET /shop/api/products/?partner={PARTNER_ID}&range={id_or_slug}&is_public=true
```

Full contract: [CATALOG.md](CATALOG.md#product-groups-ranges). Management stays on `/shop/api/admin/ranges/` (staff only).

---

## 3. Basket

### Get basket

```http
GET /shop/api/basket/
GET /shop/api/basket/?partner={PARTNER_ID}&payment_method_code=mpesa&shipping_method_code=standard
```

Pass `payment_method_code` + `shipping_method_code` on refresh so totals include surcharges. Fixture: [basket.json](fixtures/basket.json)

### Add product

```http
POST /shop/api/basket/add-product/
```

```json
{
  "id": 42,
  "quantity": 1,
  "options": [{ "option": "special-instructions", "value": "No onions" }],
  "modifier_groups": {
    "3": [{ "id": 18081, "quantity": 1 }]
  }
}
```

| Field | Rules |
|-------|-------|
| `id` | Required; numeric id, slug, or UPC |
| `options` | `option` = code or numeric id; `value` = string |
| `modifier_groups` | Keys = group id; values = `{ id, quantity }[]` |

### Update / remove line

```http
PATCH /shop/api/baskets/{basket_id}/lines/{line_id}/
DELETE /shop/api/baskets/{basket_id}/lines/{line_id}/
```

Append `?partner={PARTNER_ID}` when mirroring mobile.

### Voucher (promo code)

Apply a partner-scoped promo code to the session basket. Requires `Session-Id` and partner context (`X-Partner-Id` / `?partner=`).

```http
POST /shop/api/basket/add-voucher/
Content-Type: application/json

{ "vouchercode": "WELCOME10" }
```

| Rule | Detail |
|------|--------|
| Body | `vouchercode` (string, required). Server uppercases the code. |
| Partner | Code must belong to the current partner; missing partner → validation error. |
| Success `200` | **Voucher** object (not the full basket). Refresh with `GET /basket/` to read `voucher_discounts` and updated totals. |
| Failure `406` | Unknown / expired / not available to user, or basket does not qualify for a discount. Body is field errors or `{ "reason": "…" }`. |

**Client flow:** POST add-voucher → on `200`, `GET /basket/?partner=…` (optionally with payment/shipping method codes) → show `voucher_discounts[]` (`name`, `amount`) and discounted totals.

Remove an applied promo code with `DELETE /shop/api/basket/vouchers/{code}/`. It returns the updated basket; removing an absent code is safe.

Creating voucher codes is staff-only (`/shop/api/admin/vouchers/`) — [OUT-OF-SCOPE.md](OUT-OF-SCOPE.md).

Example: [docs/examples/curl/add-voucher.sh](../docs/examples/curl/add-voucher.sh).

### Per-partner Open baskets

One Open basket per partner per shopper. `X-Partner-Id` / `?partner=` selects which basket to read/write. Checkout submits only that partner’s basket. Mixing partners in one basket returns **409** — clear **that** partner’s cart only.

---

## 4. Shipping

### Saved addresses (authenticated)

```http
GET /shop/api/user-addresses/
POST /shop/api/user-addresses/
```

Country: **ISO-2** (`"TZ"`).

### Shipping methods quote

```http
POST /shop/api/basket/shipping-methods/?partner={PARTNER_ID}
```

Body: draft `shipping_address` with optional GeoJSON `location`:

```json
{
  "country": "TZ",
  "line1": "Plot 12, Oysterbay",
  "line4": "Dar es Salaam",
  "phone_number": "+255712345678",
  "location": {
    "type": "Point",
    "coordinates": [39.2712, -6.7773]
  }
}
```

**Coordinates are `[longitude, latitude]`.** Call only when lat/lng exist.

Response: array of shipping-method quotes — use `code` as `shipping_method_code` at checkout. A quote may carry `expires_at` (Unix epoch **seconds**, JSON number; `null` = does not expire) — re-quote after it passes instead of submitting a stale quote. Fixture: [shipping-methods-response.json](fixtures/shipping-methods-response.json).

### Fulfilment warehouse & overflow warnings

Partners with several warehouses return per-method fulfilment context. All fields are optional — absent on legacy single-address quotes, so treat them as nullable:

| Field | Shape | Client behavior |
|-------|-------|-----------------|
| `fulfilment_address` | `{ id, line1, city, location{Point}, distance_km, is_default }` | Warehouse fulfilling the order. Show on courier methods ("Ships from …") and on `SelfPickup` as the pickup point, e.g. `"Near WH · 1.2 km"`. `distance_km` is warehouse→customer. |
| `fulfilment_warning` | Human string or `null` | **Warn-only — checkout proceeds.** Render under the selected method when present. |
| `fulfilment_warning_detail` | `{ code: "overflow", message, chosen_address_id, short_stockrecord_ids }` or `null` | Prefer `message` over `fulfilment_warning` when present; use `code` for branching, never for display copy. |

Rules:

- One order ships from **one warehouse** (no split shipments). When no single warehouse holds the whole basket, the API overflows the whole order to the next-closest warehouse with stock and sets the warning — do **not** block checkout on it.
- The warehouse is chosen at **quote time** and frozen at placement; the persisted origin drives courier pickup and invoices. Re-quote if the basket changes.
- `DineIn` stays pinned to the primary address; on `SelfPickup`, `fulfilment_address` is the chosen warehouse where the shopper collects the goods.

### Checkout address shape

Same as quote; include `first_name`, `last_name`, `notes`. Optional `user_address: <saved-address-id>` (a **bare integer**, not an object) when selecting a saved address — inline `shipping_address` is not required if the saved row is complete; send both when overriding saved fields at checkout.

### Saved address vs inline shipping

| Payload | Use when |
|---------|----------|
| `user_address` only | Saved row has country, lines, phone, `location` (for delivery); links order to address book |
| `user_address` + `shipping_address` | Same link, but checkout form overrides specific fields (notes, refreshed coordinates) |
| `shipping_address` only | Guest checkout or new address without saving |

Fixture: [checkout-request-by-id.json](fixtures/checkout-request-by-id.json) (`user_address` only). [checkout-request.json](fixtures/checkout-request.json) shows inline address with overrides.

---

## 5. Checkout

### Load sequence (checkout screen)

1. `GET /shop/api/checkout/payment-methods/available/?partner={PARTNER_ID}&country={ISO_CODE}` (`country` optional — filters to methods available in the shopper's country)
2. `POST /shop/api/basket/shipping-methods/?partner={PARTNER_ID}` with formatted address
3. User selects shipping + payment → `GET /basket/?partner={PARTNER_ID}&payment_method_code=…&shipping_method_code=…`
4. `POST /shop/api/checkout/?partner={PARTNER_ID}`

### Request body

| Field | Required | Notes |
|-------|----------|-------|
| `basket` | Yes | Basket id (integer) from `GET /basket/` or `basket_id` from `start-session` |
| `shipping_method_code` | Conditional | From shipping-methods; `no-shipping-required` when applicable. Optional for non-shipping baskets — omitted/blank/`null` defaults to `no-shipping-required` |
| `shipping_address` | Conditional | ISO-2 country, `location` for delivery. **Required** when the basket requires shipping unless `user_address` is set; **omit when `user_address` is set** and the saved row is complete. For non-shipping baskets it is optional — a missing/`null`/empty/partial address is ignored (a valid supplied address is still stored) |
| `payment` | Yes | See below |
| `user_address` | No | Saved address id — API copies shipping fields when `shipping_address` is omitted; send both to overlay checkout-time edits (`notes`, `location`, etc.) |
| `guest_email` | Guest only | When anon checkout enabled |

### Payment block

```json
"payment": {
  "{method_type}": {
    "enabled": true,
    "variant": "{code}",
    "input_fields": { "msisdn": "255712345678" }
  }
}
```

`method_type` from `GET payment-methods/available` (`cash`, `online-payments`, `wallet`). `variant` = method `code` (`mpesa`, `cash`, `wallet`).

`pay_balance` defaults to `true` when omitted.

Fixture: [checkout-request.json](fixtures/checkout-request.json), [checkout-request-by-id.json](fixtures/checkout-request-by-id.json)

### Response routing

| Condition | UI |
|-----------|-----|
| `order.payments.length > 0` | Payment screen |
| `order.payments.length === 0` | Order confirmation (COD) |

Fixture: [checkout-order-mpesa.json](fixtures/checkout-order-mpesa.json), [checkout-order-cash-empty-payments.json](fixtures/checkout-order-cash-empty-payments.json)

### Idempotency

Checkout supports `Idempotency-Key`; send a stable key for the current checkout and reuse it for a retry of the same request. Generate a new key only for a new checkout attempt. Disable the submit button while the request is in flight. A concurrent duplicate may return `425` with `Retry-After`; wait and retry with the same key.

### Error parsing (406)

1. `errors.basket[]`
2. `errors.non_field_errors[]`
3. Other field keys → flatten values

---

## 6. Payment capture

Base: `{API_BASE}/payments/` (not `shop/api`).

### When to capture

After checkout, if `payments[]` has actionable status: `waiting`, `pending`, `preauth`, `error`, `failed`.

Success (stop polling): `confirmed`, `success`, `settled`, `paid`.

### Load order for payment UI

```http
GET /shop/api/orders/{order_id}/
```

Build form from `payments[].payment_method.input_fields`. Prefill from shipping address + user profile.

### Capture

```http
POST /payments/process/{reference}/
```

`reference` = `order.payments[].reference`.

```json
{
  "action": "capture",
  "input_fields": {
    "billing_phone": "+255712345678",
    "billing_email": "customer@example.com"
  }
}
```

| Response `status` | Action |
|-------------------|--------|
| `success` | Poll order / show confirmation |
| `redirect` | Open `redirect_url`; return to confirmation route |
| `error` | Show `detail`; may be HTTP 200 or 400 |

### Polling

After capture, the simplest polling option is `GET /shop/api/orders/{order_id}/`, which is also used by storefront clients. Retain the guest `X-Order-Token` when checking a guest order.

```http
GET /shop/api/checkout/payment-states/{order_id}/
```

This endpoint returns a lighter payment-state payload. Poll every 2–5s for up to 2–3 minutes on asynchronous gateways (such as a phone prompt); then show a pending state and allow the shopper to return to the order later.

### Deferred payment (NOT storefront)

`POST /shop/api/checkout/complete-deferred-payment/` requires server-signed order token not exposed in checkout JSON. **Do not implement in storefront clients.**

---

## 6b. Hosted checkout (optional partner-server flow)

If the partner wants FikaShop to host the checkout page, keep the same basket but create a partner-scoped session from your **server** instead of calling `POST /shop/api/checkout/` directly:

```http
POST {API_BASE}/shop/api/checkout/sessions/
Authorization: Api-Key {PLATFORM_API_KEY}   # only if ApiGatewayMiddleWare is enabled
X-Partner-Checkout-Key: sk_fika_live_<issued-secret>
X-Partner-Id: {PARTNER_ID}
Session-Id: {SESSION_ID}
Idempotency-Key: {UNIQUE_KEY}
Content-Type: application/json

{
  "success_url": "https://your-store.example/order/complete?session={CHECKOUT_SESSION_ID}&order={ORDER_ID}&number={ORDER_NUMBER}",
  "cancel_url": "https://your-store.example/cart?session={CHECKOUT_SESSION_ID}",
  "failure_url": "https://your-store.example/checkout/problem?session={CHECKOUT_SESSION_ID}",
  "client_reference_id": "cart-ref-17",
  "metadata": { "source": "storefront" },
  "customer_email": "guest@example.com",
  "customer_name": "Asha Mwangi",
  "customer_phone": "+255712345678",
  "expires_in": 3600
}
```

Key rules:

- Obtain `X-Partner-Checkout-Key` from FikaShop Admin → Settings → Security → API keys or FikaShop Mobile → Settings → Developer → API keys (partner staff/superuser accounts), or from the FikaShop operator. The raw key is shown once; store it only on your partner server. Configure exact HTTPS return origins when creating or rotating the key, and rotate/revoke from the same screen when needed.
- Return URLs must be HTTPS on exact origins allowlisted on the partner credential; supported placeholders are `{CHECKOUT_SESSION_ID}`, `{ORDER_ID}`, `{ORDER_NUMBER}`. `expires_in` is 900–86400 seconds (default 3600).
- Redirect the browser to the returned `url` (`https://fikashop.app/checkout/hosted?token=…`). The capability is a copyable/shareable query parameter, not a fragment — treat it as a secret and never log it or send it to `/payments/process/`.
- The hosted page talks to capability routes (`resolve`, `basket`, `shipping-methods`, `payment-methods`, `submit`, `payment-status`, `expire`) using `X-Hosted-Checkout-Token`.
- The `success_url` redirect is not proof of payment. Retrieve `GET /shop/api/checkout/sessions/{session_id}/` with `X-Partner-Checkout-Key` and fulfill only when `payment_status: "paid"`; also verify signed `checkout.session.created|completed|async_payment_succeeded|async_payment_failed|expired` webhooks.

Full payloads, status/outcome tables, security notes, and error codes: [HOSTED-CHECKOUT.md](HOSTED-CHECKOUT.md). Example: [hosted-checkout.ts](../docs/examples/hosted-checkout.ts). Fixtures: [hosted-session.json](fixtures/hosted-session.json), [hosted-session-resolve.json](fixtures/hosted-session-resolve.json), [hosted-payment-status.json](fixtures/hosted-payment-status.json).

---

## 7. Orders

See [ORDERS.md](ORDERS.md) for list, detail, receipt (`?format=pdf&document=receipt`), confirmation screen, and resuming payment.

Requires Bearer; order owner or staff.

### Digital assets

See [DIGITAL-ASSETS.md](DIGITAL-ASSETS.md). Downloads unlock after `payment_authorized`.

---

## Auth matrix (quick)

Per-screen header examples: [AUTH-SCREENS.md](AUTH-SCREENS.md).

| Endpoint group | Session-Id | Bearer |
|----------------|------------|--------|
| Public catalog | Optional | Optional |
| Basket and checkout | **Required** | Optional for public cart; checkout depends on guest policy |
| `start-session` | AUTH | **Required** |
| Saved addresses, orders | AUTH | **Required** |
| `POST /checkout/` | **Required** | Optional when guest checkout is enabled |
| Guest order / receipt / payment state | Placing session or `X-Order-Token` | Optional |
| `POST /orders/{id}/claim/` | AUTH | **Required**, plus `X-Order-Token` |
| `POST /payments/process/{token}/` | Optional | Not generally required; payment token is in the path |

Payment capture is separate from checkout idempotency; do not assume capture retries are idempotent.
