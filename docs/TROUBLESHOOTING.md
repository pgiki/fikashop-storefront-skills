# Troubleshooting

Common storefront integration failures and fixes.

## Cart empty or lines disappear

| Symptom | Cause | Fix |
| ------- | ----- | --- |
| Basket always empty after add | Missing or changing `Session-Id` | Send the same `Session-Id` on cart and checkout calls; persist it |
| Cart lost after login | New UUID generated on login | Keep same UUID; flip `ANON`→`AUTH`; call `GET /shop/api/start-session/` |
| Add fails silently | Wrong `X-Partner-Id` | Match the partner that stocks the product |
| Wrong store items | Wrong partner scope | Use the correct `X-Partner-Id`; each partner has a separate basket |

## Session / auth errors

| Symptom | Cause | Fix |
| ------- | ----- | --- |
| `401 Invalid token` | Expired access token | Refresh via `{OIDC_ISS}/token/`; retry once |
| `401 {"detail": "Not logged in"}` on start-session | No Bearer (or token not attached) | Complete OIDC, then call `GET /shop/api/start-session/` with `Authorization: Bearer …` |
| `403 Can not accept cookie with realm X on realm Y` | Stored `Session-Id` was minted for a different API host (e.g. localhost during dev, then production) | Clear the stored `Session-Id` and mint a new one with the current `{API_BASE}` hostname **without port**; do not reuse sessions across hosts |
| Realm mismatch / forced logout | Token from wrong issuer | Clear session; re-login against correct `OIDC_ISS` |

## Checkout `406` errors

Parse in order ([contracts/ERRORS.md](../contracts/ERRORS.md)):

1. `errors.basket[]`
2. `errors.non_field_errors[]`
3. Other field keys

Common causes: product unavailable, basket below `min_order_amount`, missing `shipping_method_code`, invalid payment block, store closed.

## Shipping quotes empty or wrong

- Include GeoJSON `location` with `[longitude, latitude]` (not lat/lng).
- Call `POST /basket/shipping-methods/` only when coordinates exist.
- Country must be ISO-2 (`"TZ"`), not a country URL.

## Payment stuck in `waiting`

1. Confirm you called `POST {API_BASE}/payments/process/{reference}/` (not under `shop/api`).
2. Use `reference` from `order.payments[]`, not order id.
3. Poll `GET /shop/api/orders/{order_id}/` every 2–5s for up to 2–3 minutes. For a smaller response, use `GET /shop/api/checkout/payment-states/{order_id}/`.
4. For a guest order, send the checkout response's `guest_access_token` as `X-Order-Token`.
5. Handle `status: redirect` — validate it is an HTTPS URL before opening.
6. Check both HTTP status and JSON `status` field on capture errors.

Status reference: [contracts/status-map.json](../contracts/status-map.json).

## Cash on delivery — no payment screen

Expected: `order.payments` is often **empty** at checkout. Go straight to confirmation.

Storefront **cannot** call `complete-deferred-payment`. Digital downloads stay locked until staff collects payment and order reaches `payment_authorized`.

## Digital downloads empty (`200` + `assets: []`)

| Cause | Action |
| ----- | ------ |
| Order still `pending` (cash) | Show "unlocks after payment confirmed" |
| Guest order | Require login for grants |
| No deliverables on product | Partner must upload files (admin) |

See [contracts/DIGITAL-ASSETS.md](../contracts/DIGITAL-ASSETS.md).

## CORS (browser only)

Probe the preflight first:

```bash
curl -i -X OPTIONS "${API_BASE}/shop/api/products/" \
  -H 'Origin: https://your-shop.example' \
  -H 'Access-Control-Request-Method: GET'
```

A correct deployment returns `Access-Control-Allow-Origin` echoing your origin. No such header (or a browser `CORS error` in the console) means your origin is not allowlisted — send the exact origin to whoever issued your `{PARTNER_ID}` and ask for it to be added. Server-to-server/mobile clients don't hit CORS.

## Hosted checkout key errors

- **`401` from `/shop/api/checkout/sessions/` (or retrieve/expire):** `X-Partner-Checkout-Key` is missing, malformed, or revoked, or it was sent to the wrong route. Partner staff can create or rotate a replacement in **FikaShop Admin → Settings → Security → API keys** or **FikaShop Mobile → Settings → Developer → API keys** (shown once), or ask the FikaShop operator; update the server-side secret and restart checkout. If a hosted capability (`X-Hosted-Checkout-Token`) expired or was revoked, restart checkout from the partner server.
- **`400` invalid return URL origin:** return URLs must use an exact HTTPS origin configured on the key (scheme and host only, no path/query/fragment). Create or rotate the key with the right origin in FikaShop Admin/Mobile → API keys.
- **`403` on `/shop/api/partner-checkout/...` management routes:** the signed-in account is not partner staff for that partner (or is not a superuser), or `X-Partner-Checkout-Key` was sent to a management route. Use the normal staff Bearer token from FikaShop Admin/Mobile.

## reCAPTCHA on checkout

Off unless the deployment enables it. Symptom: `POST /checkout/` returns `406` with a `recaptcha` key in the error body. Fix: mint a fresh reCAPTCHA v3 token (site key from your integration handover) and retry the **same** checkout — same `Idempotency-Key` — with `"recaptcha": "<token>"` at the top level. Tokens are single-use; never cache or reuse one.
