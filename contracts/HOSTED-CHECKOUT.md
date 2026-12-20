# Hosted checkout (partner-server flow)

FikaShop can host the checkout page for a partner storefront. The partner server creates a session around the shopper's existing open FikaShop basket, redirects the browser to FikaShop's hosted page, and verifies the outcome server-side before fulfillment.

Use this flow when the partner wants FikaShop to render and operate the checkout UI. Keep the standard direct storefront checkout ([INTEGRATION.md §5](INTEGRATION.md#5-checkout)) for custom checkout pages.

```mermaid
sequenceDiagram
  participant Shop as Partner_storefront
  participant Server as Partner_server
  participant API as shop_api
  participant Hosted as FikaShop_hosted_page
  participant Pay as payments_api

  Shop->>API: Basket operations (Session-Id, X-Partner-Id)
  Shop->>Server: Shopper clicks Checkout
  Server->>API: POST /checkout/sessions/ (X-Partner-Checkout-Key)
  API-->>Server: session + url (?token=…)
  Server-->>Shop: 302 Location: hosted url
  Shop->>Hosted: Browser opens hosted checkout
  Hosted->>API: resolve / shipping / payment methods (X-Hosted-Checkout-Token)
  Hosted->>API: POST /checkout/sessions/submit/
  Hosted->>Pay: POST /payments/process/{reference}/
  Hosted->>API: GET /checkout/sessions/payment-status/ (poll)
  Hosted-->>Shop: Redirect to success/cancel/failure URL
  Server->>API: GET /checkout/sessions/{session_id}/ (verify paid)
  API-->>Server: Signed webhooks (checkout.session.*)
```

## Credentials and headers

| Header | Used by | Rule |
|--------|---------|------|
| `X-Partner-Checkout-Key` | Partner server only | `sk_fika_{test\|live}_…` hosted-checkout credential issued by the FikaShop operator or by partner staff via FikaShop Admin/Mobile (shown once) or the CLI. Never ship it to a browser or mobile app. Restricted to exact HTTPS return origins configured on the credential. |
| `Authorization: Api-Key …` | Partner server (when enabled) | Existing platform API key if `ApiGatewayMiddleWare` is enabled. It is separate from the partner checkout key. |
| `X-Hosted-Checkout-Token` | Hosted page | Signed, expiring session capability from `session.url` (`fcs_{test\|live}_…`). Scoped only to hosted-checkout routes. |
| `Session-Id` | Session creation | Existing shopper session that owns the partner's open basket. Do not rotate it. |
| `X-Partner-Id` | Session creation and normal shop calls | Must match the partner bound to `X-Partner-Checkout-Key`. |
| `Idempotency-Key` | Session creation | Required, 1–200 characters. Same payload replays the session (`200`); different inputs return `409`. |
| `Authorization: Bearer …` | Hosted page (optional) | Normal shopper OIDC token may accompany capability calls when signed in; it does not replace the capability. |

The capability is distinct from the partner key and from a shopper Bearer token. Hosted capability routes do not accept the partner checkout key, and payment-process calls must not receive the hosted capability.

## Obtaining and managing the partner checkout key

Partner staff (or platform superusers) create and manage `X-Partner-Checkout-Key` in the FikaShop admin surfaces:

- **FikaShop Admin:** Settings → Security → API keys → **Partner checkout keys**
- **FikaShop Mobile** (staff/superuser accounts): Settings → Developer → API keys

Select the business, choose **Create key**, enter an optional label, pick **Test** or **Live**, and add one or more exact HTTPS return origins (scheme and host only, for example `https://shop.example.com`). Live keys require an active partner. The full `sk_fika_{test|live}_…` value is shown **once** in a copy-once dialog; copy it directly into your partner server's secret manager. It is never shown again in the UI or returned by list endpoints—only metadata such as the key prefix, mode, allowed origins, created/last-used/revoked timestamps, and status are listed.

From the same screen you can:

- **Rotate** an active key — creates a replacement (shown once) and immediately revokes the old key.
- **Revoke** a key — requests using it fail immediately with `401`.

The underlying staff-authenticated management API (normal OIDC bearer/session auth, restricted to partner staff or superusers; never send `X-Partner-Checkout-Key` to these routes) is:

| Method | Path | Purpose |
| ------ | ---- | ------- |
| `GET` | `/shop/api/partner-checkout/partners/` | Partners the caller may manage |
| `GET` | `/shop/api/partner-checkout/credentials/?partner=<id\|code>` | List credential metadata (secrets omitted) |
| `POST` | `/shop/api/partner-checkout/credentials/` | Create `{ partner, name, mode, allowed_origins }`; raw `key` returned once |
| `POST` | `/shop/api/partner-checkout/credentials/{id}/revoke/` | Revoke a key |
| `POST` | `/shop/api/partner-checkout/credentials/{id}/rotate/` | Atomically replace and revoke the old key; new raw `key` returned once |

If the UI is unavailable during bootstrap or an incident, a FikaShop operator can still issue or revoke a key out of band with `manage.py issue_partner_checkout_credential` / `manage.py revoke_partner_checkout_credential`. Whatever the issuance path, the key belongs only in your **partner server** configuration: never embed it in a browser or mobile storefront bundle, and never log it or expose it to shoppers. The FikaShop Mobile screen above is only an admin surface for staff to manage and copy the server secret.

## 1. Prepare the basket

Build the basket with the normal storefront API, sending `X-Partner-Id` and `Session-Id`:

```http
POST {API_BASE}/shop/api/basket/add-product/
X-Partner-Id: {PARTNER_ID}
Session-Id: SID:ANON:api.fikashop.app:8f3d5b70-1111-4c22-9000-0123456789ab
Content-Type: application/json

{ "id": 42, "quantity": 1 }
```

The partner server forwards that same `Session-Id` when creating the session. Do not send `basket_id`; the API resolves the exact open basket for the credential's partner from the session's partner-to-basket map. A missing partner basket, cross-partner basket, closed basket, or session owned by another user returns `409` (or `401` for ownership failures).

## 2. Create the hosted checkout session (partner server)

```http
POST {API_BASE}/shop/api/checkout/sessions/
Authorization: Api-Key {PLATFORM_API_KEY}
X-Partner-Checkout-Key: sk_fika_live_<issued-secret>
X-Partner-Id: {PARTNER_ID}
Session-Id: SID:ANON:api.fikashop.app:8f3d5b70-1111-4c22-9000-0123456789ab
Idempotency-Key: order-attempt-<unique-value>
Content-Type: application/json

{
  "success_url": "https://shop.example.com/order/complete?session={CHECKOUT_SESSION_ID}&order={ORDER_ID}&number={ORDER_NUMBER}",
  "cancel_url": "https://shop.example.com/cart?session={CHECKOUT_SESSION_ID}",
  "failure_url": "https://shop.example.com/checkout/problem?session={CHECKOUT_SESSION_ID}",
  "client_reference_id": "cart-ref-17",
  "metadata": { "source": "storefront", "campaign": "weekend" },
  "customer_email": "guest@example.com",
  "customer_name": "Asha Mwangi",
  "customer_phone": "+255712345678",
  "expires_in": 3600
}
```

| Field | Required | Rules |
|-------|----------|-------|
| `success_url`, `cancel_url` | Yes | Absolute HTTPS URLs on an allowed origin of the credential. No credentials in URL, no fragments. |
| `failure_url` | No | Same URL rules as `success_url`. Shown only when the shopper explicitly chooses to leave after a failure. |
| `expires_in` | No | Seconds; default `3600`, minimum `900`, maximum `86400`. |
| `client_reference_id` | No | Partner reference, up to 200 characters. Returned only to the partner server. |
| `metadata` | No | Object of up to 50 string key/value pairs; keys 1–40 chars without `[` or `]`; values up to 500 chars. Returned only to the partner server. |
| `customer_email`, `customer_name`, `customer_phone` | No | Validated when supplied; used to prefill the hosted page. |

Supported return-URL placeholders are `{CHECKOUT_SESSION_ID}`, `{ORDER_ID}`, and `{ORDER_NUMBER}`. Unknown or malformed placeholders, non-HTTPS URLs, URL credentials, fragments, and origins not on the credential are rejected with `400`.

Response `201 Created` (replay returns `200 OK` with the same session and identical `url`; fixture [hosted-session.json](fixtures/hosted-session.json)):

```json
{
  "id": "fcs_live_9f86d081a1b2c3d4e5f6",
  "object": "checkout.session",
  "status": "open",
  "payment_status": "unpaid",
  "amount_total": "13500.00",
  "currency": "TZS",
  "client_reference_id": "cart-ref-17",
  "metadata": { "source": "storefront", "campaign": "weekend" },
  "customer_email": "guest@example.com",
  "customer_name": "Asha Mwangi",
  "customer_phone": "+255712345678",
  "basket_id": 17,
  "order_id": null,
  "order_number": null,
  "retryable": true,
  "success_url": "https://shop.example.com/order/complete?session={CHECKOUT_SESSION_ID}&order={ORDER_ID}&number={ORDER_NUMBER}",
  "cancel_url": "https://shop.example.com/cart?session={CHECKOUT_SESSION_ID}",
  "failure_url": "https://shop.example.com/checkout/problem?session={CHECKOUT_SESSION_ID}",
  "expires_at": "2026-12-17T14:00:00Z",
  "created_at": "2026-12-17T13:00:00Z",
  "url": "https://fikashop.app/checkout/hosted?token=fcs_live_<signed-capability>"
}
```

Field/state rules:

- `id` is the public session id (`fcs_test_…` or `fcs_live_…`); `url` contains the signed capability in the visible `token` query parameter.
- `payment_status`: `unpaid` before order linkage, `processing` for a linked open order, `failed` when payment failed and retry is available, `paid` after completion.
- `status`: `open`, `payment_failed`, `complete`, `cancelled`, `expired`.
- `amount_total` is always a decimal string; before linkage it is the basket total, after linkage the order total.
- `client_reference_id` and `metadata` appear on create/retrieve (partner server), but are intentionally omitted from capability-scoped resolve, basket, payment-status, and self-expire responses.
- `url` is omitted once a session is cancelled, expired, or its credential is revoked.
- `503` means hosted checkout is not configured on that API deployment.

## 3. Redirect the shopper

Redirect the browser to `session.url`:

```http
HTTP/1.1 302 Found
Location: https://fikashop.app/checkout/hosted?token=fcs_live_<signed-capability>
```

The link stays copyable and shareable because the capability is in the visible `?token=` query parameter. Treat it as a secret: never put it in analytics, logs, or referrers; never forward the hosted URL to third parties; never send the capability to `/payments/process/`. Hosted-session responses are marked `Cache-Control: no-store, private`, `Pragma: no-cache`, and `Referrer-Policy: no-referrer`.

The FikaShop hosted page reads `?token=…` from the query string (fragment tokens are unsupported and stripped), persists it for in-session returns, keeps it visible in the address bar, and sends it only in `X-Hosted-Checkout-Token`.

## 4. Hosted page capability endpoints

All capability routes authenticate with `X-Hosted-Checkout-Token` (plus the platform gateway key where enabled). CORS allows that header. Fixture: [hosted-session-resolve.json](fixtures/hosted-session-resolve.json).

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/shop/api/checkout/sessions/resolve/` | Resolve session, read-only basket, partner profile/storefront config |
| `GET` | `/shop/api/checkout/sessions/basket/` | Refresh the session's exact partner basket |
| `GET`, `POST` | `/shop/api/checkout/sessions/shipping-methods/?partner={PARTNER_ID}` | List shipping methods / quote with an address |
| `GET` | `/shop/api/checkout/sessions/payment-methods/?partner={PARTNER_ID}&country={ISO_CODE}` | Available payment methods |
| `POST` | `/shop/api/checkout/sessions/submit/?partner={PARTNER_ID}` | Submit through the existing FikaShop checkout pipeline |
| `GET` | `/shop/api/checkout/sessions/payment-status/` | Poll session/order/payment state |
| `POST` | `/shop/api/checkout/sessions/expire/` | Revoke this capability/session |

### Resolve

```http
GET {API_BASE}/shop/api/checkout/sessions/resolve/
X-Hosted-Checkout-Token: fcs_live_<signed-capability>
Accept: application/json
```

The response has the session fields (without `url`, `client_reference_id`, `metadata`), a read-only `basket`, and a top-level `partner` (including `theme_seed`/storefront theme, `allow_anonymous_checkout`, `phone_number`, `allow_dine_in`, `allow_store_pickup`, `allow_shipping`, and `primary_address`). A signed-in shopper may also send OIDC Bearer auth; the capability remains the hosted-checkout scope.

### Hosted page inputs

The hosted page renders read-only basket lines, fulfillment choices allowed by partner config (delivery, pickup, dine-in), prefilled contact details, payment method fields, totals/discounts/shipping, and a sticky **Place order** action. Client-side payment field rendering follows [PAYMENT-FIELDS.md](PAYMENT-FIELDS.md); hidden billing fields mirror contact values, and callback fields (`redirect_url`, `cancel_url`) are not shopper inputs.

### Submit

```http
POST {API_BASE}/shop/api/checkout/sessions/submit/?partner={PARTNER_ID}
X-Hosted-Checkout-Token: fcs_live_<signed-capability>
Idempotency-Key: 6d1f0d0a9c2b4e5f8a7d3c2b1a09f876
Content-Type: application/json

{
  "basket": 17,
  "shipping_method_code": "standard",
  "shipping_address": {
    "country": "TZ",
    "first_name": "Asha",
    "last_name": "Mwangi",
    "line1": "Plot 12, Oysterbay",
    "line2": "",
    "line3": "",
    "line4": "Dar es Salaam",
    "postcode": "14111",
    "phone_number": "+255712345678",
    "notes": "Gate B",
    "location": { "type": "Point", "coordinates": [39.2712, -6.7773] }
  },
  "guest_email": "guest@example.com",
  "payment": {
    "online-payments": {
      "enabled": true,
      "variant": "mpesa",
      "input_fields": { "msisdn": "255712345678", "billing_phone": "255712345678" }
    }
  }
}
```

- Submitted `basket` must match the session basket (or be omitted); a conflicting basket returns `409`. The server overwrites the basket with the session's basket.
- For baskets that do not require shipping (digital products, subscriptions, services), `shipping_method_code` and `shipping_address` are optional and may be omitted or sent as `null`; the order is placed with `no-shipping-required` and no shipping address. For physical baskets, send both (or `user_address` when a saved address applies).
- Replaying submit while a non-declined order exists returns that order instead of creating a duplicate.
- A declined-payment order stays linked to the session and can be retried through the same route.
- Success returns the order (`200`) with `id`, `number`, `currency`, totals, `status`, and `payments[]`; the first successful linkage emits `checkout.session.completed`.
- Payment `reference` (`payments[].reference`) is the payment-process capability. Use it with `POST {API_BASE}/payments/process/{reference}/` without sending `X-Hosted-Checkout-Token`.

### Capture and poll

Capture and payment status mirror the standard storefront flow:

```http
POST {API_BASE}/payments/process/{reference}/
Content-Type: application/json

{ "action": "capture", "input_fields": { "msisdn": "255712345678", "billing_phone": "255712345678" } }
```

```http
GET {API_BASE}/shop/api/checkout/sessions/payment-status/
X-Hosted-Checkout-Token: fcs_live_<signed-capability>
Accept: application/json
```

Poll `/payment-status/` every 3 seconds for up to 90 seconds while asynchronous payment is pending, then stop automatic polling and offer an explicit recheck. Payment status responses include `order_status`, `payment_method_states`, and a minimal `order` snapshot: `id`, `number`, and payments with only `reference`, `variant`, `status`, `payment_method.code`, and filtered `extra_data.input_fields` (safe retry fields only). No guest token, full order, provider metadata, credentials, or card/PIN/CVV/OTP values are returned. `/payment-status/` and `/resolve/` omit `client_reference_id` and `metadata`.

If capture returns `{ "status": "redirect", "redirect_url": "https://…" }`, navigate only to an HTTPS URL that does not contain the hosted capability. For Snippe card, the API overwrites browser-supplied `payment.online-payments.input_fields.redirect_url` and `cancel_url` with `{HOSTED_CHECKOUT_BASE_URL}/return?token=…` before payment creation, so the shopper returns to the hosted `/return` route which restores the capability from `?token=` and sends it in `X-Hosted-Checkout-Token`. ClickPesa's current card integration has no return URL parameter; keep the session/order status available through polling, partner retrieval, and webhooks.

## 5. Redirect outcomes and return URL substitution

When the session reaches a terminal browser outcome, the hosted page redirects to the stored partner URL:

- Supported placeholders are substituted with URL-encoded values: `{CHECKOUT_SESSION_ID}`, `{ORDER_ID}`, `{ORDER_NUMBER}`.
- If the target URL contains none of the three placeholders, the page appends `session_id`, `status`, and (when an order exists) `order_id` as query parameters.
- Appended `status` values: `success`, `cancelled`, `expired`, `failure`.
- If even one placeholder appears in the template, no extra query parameters are appended.

| Outcome | Browser behavior | Session/payment state |
|---|---|---|
| Success/paid | Redirect to `success_url` (placeholders or appended params) | `status: "complete"`, `payment_status: "paid"` |
| Shopper cancels/back/close | Redirect to `cancel_url` with `status=cancelled` when appended | Stays open until TTL or partner expiry |
| Payment declined | Stays on hosted page showing retryable failure | `status: "payment_failed"`, `payment_status: "failed"`, `retryable: true` |
| Shopper chooses to leave after failure | Redirect to `failure_url` when configured | Still retryable until expiry |
| TTL passes | Redirect to `cancel_url` with `status=expired` when appended | `status: "expired"`; `checkout.session.expired` webhook |
| Async payment pending beyond polling window | Stays on hosted page with explicit recheck | `payment_status: "processing"` until async webhook |
| Zero-total/no payment record | Redirect to `success_url` | Completes without a payment-process call |

## 6. Verify before fulfillment (partner server)

The redirect is not proof of payment. Retrieve the session with the partner credential:

```http
GET {API_BASE}/shop/api/checkout/sessions/{session_id}/
Authorization: Api-Key {PLATFORM_API_KEY}
X-Partner-Checkout-Key: sk_fika_live_<issued-secret>
Accept: application/json
```

Fulfill only after seeing `payment_status: "paid"` and confirming `amount_total`, `currency`, `order_id`, `basket_id`, and your `client_reference_id`/`metadata` match your records. Unknown sessions or sessions owned by another partner return `404`.

Expire/revoke sessions with the partner credential:

```http
POST {API_BASE}/shop/api/checkout/sessions/{session_id}/expire/
X-Partner-Checkout-Key: sk_fika_live_<issued-secret>
Accept: application/json
```

The response omits `url` and partner metadata. Expiring an active session emits `checkout.session.expired`. The capability-scoped `POST /shop/api/checkout/sessions/expire/` does the same from the hosted page.

## 7. Partner webhooks

Register the partner webhook endpoint with a signing secret (blank secrets produce unsigned deliveries). Hosted checkout emits:

| Event | When |
|-------|------|
| `checkout.session.created` | Session created and committed (not re-emitted on idempotent replay) |
| `checkout.session.completed` | Order first linked after submit; async payment may still be `processing` |
| `checkout.session.async_payment_succeeded` | Delayed payment succeeded; session became `complete` / `paid` |
| `checkout.session.async_payment_failed` | Delayed payment failed/declined; session `payment_failed`; includes `failure_message` |
| `checkout.session.expired` | Session expired or was revoked before completion |

Envelope:

```http
POST https://shop.example.com/webhooks/fikashop
Fikashop-Signature: t=1765980000,v1=<hmac>
Fikashop-Event-Id: evt_...
Fikashop-Event-Type: checkout.session.async_payment_succeeded
Fikashop-Delivery-Id: <delivery-uuid>
Content-Type: application/json

{
  "id": "evt_…",
  "type": "checkout.session.async_payment_succeeded",
  "api_version": "2026-06-12",
  "created": 1765980000,
  "livemode": true,
  "data": {
    "object": {
      "id": "fcs_live_9f86d081a1b2c3d4e5f6",
      "object": "checkout.session",
      "status": "complete",
      "payment_status": "paid",
      "expires_at": 1765983600,
      "amount_total": "15500.00",
      "currency": "TZS",
      "client_reference_id": "cart-ref-17",
      "metadata": { "source": "storefront", "campaign": "weekend" },
      "basket_id": 17,
      "order_id": 902,
      "order_number": "100000902",
      "partner_id": 9999,
      "customer_details": {
        "email": "guest@example.com",
        "name": "Asha Mwangi",
        "phone": "+255712345678"
      },
      "payment_reference": "provider-transaction-or-internal-payment-id"
    }
  }
}
```

Webhook `data.object` is a safe Stripe-style snapshot: `id`, `object`, `status`, `payment_status`, `expires_at` (Unix seconds in webhooks; ISO timestamps in session API responses), `amount_total` (string), `currency`, `client_reference_id`, `metadata`, `basket_id`, `order_id`, `order_number`, `partner_id`, and `customer_details` when available. It never contains the capability, partner keys, success/cancel/failure URLs, or payment input values. Async outcome events may include `payment_reference` (PSP transaction id or non-secret internal payment id) and `failure_message`.

Handler requirements:

1. Verify `Fikashop-Signature`: HMAC-SHA256 over `{timestamp}.{body}`; reject timestamps older than 5 minutes.
2. Deduplicate on `event.id` (deliveries may be retried).
3. Respond `2xx` quickly and process fulfillment asynchronously.
4. Still verify via session retrieval when acting on a browser redirect; do not trust the redirect query alone.

## 8. Error reference

| HTTP | Cause | Action |
|------|-------|--------|
| `400` | Invalid create payload: URL origin/fragment/placeholders, `expires_in` outside 900–86400, metadata/customer validation | Fix payload; do not retry unchanged |
| `401` | Missing/invalid `X-Partner-Checkout-Key`, or expired/tampered/revoked `X-Hosted-Checkout-Token` | Check credential/header; restart checkout if capability expired |
| `409` | Partner/basket mismatch, missing or cross-partner basket, conflicting submit basket, inactive/expired idempotency session, key reused with different inputs | Rebuild basket/session or use a new `Idempotency-Key`; show API `detail` |
| `404` | Unknown session or session belongs to another partner | Do not fulfill; treat as not found |
| `503` | `HOSTED_CHECKOUT_BASE_URL` missing/invalid on the API deployment | Operator must configure the hosted storefront base URL |

Fixtures: [hosted-session-create-request.json](fixtures/hosted-session-create-request.json), [hosted-session.json](fixtures/hosted-session.json), [hosted-session-resolve.json](fixtures/hosted-session-resolve.json), [hosted-checkout-submit-request.json](fixtures/hosted-checkout-submit-request.json), [hosted-payment-status.json](fixtures/hosted-payment-status.json), [hosted-webhook-async-payment-succeeded.json](fixtures/hosted-webhook-async-payment-succeeded.json).

Example: [hosted-checkout.ts](../docs/examples/hosted-checkout.ts) and [curl/hosted-checkout-create.sh](../docs/examples/curl/hosted-checkout-create.sh) / [curl/hosted-checkout-verify.sh](../docs/examples/curl/hosted-checkout-verify.sh).
