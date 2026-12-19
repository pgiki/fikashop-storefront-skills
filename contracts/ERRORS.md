# Storefront errors

Full reference: [docs/storefront-integration.md §12](../docs/storefront-integration.md#12-error-reference).

## HTTP status map

| HTTP | Typical cause | Client action |
|------|---------------|---------------|
| 401 | Missing/expired Bearer, or `start-session` without login | Refresh token; complete OIDC and sign in again if refresh fails |
| 400 | Invalid or unsupported `X-Currency` | Use `supported_currencies` if present, or retry without `X-Currency` to use base currency |
| 403 | Authenticated user is not allowed to access the resource | Do not expose the resource; confirm the signed-in account |
| 403 (realm) | `{"detail":"Can not accept cookie with realm X on realm Y"}` — the stored `Session-Id` was minted for a different API host | Clear the stored `Session-Id`, mint a new one using the current `{API_BASE}` hostname **without port**, and retry |
| 404 | Unknown resource or resource not visible to this shopper | Show not found; do not assume the ID is valid |
| 406 | Basket/checkout/add validation | Parse body (below) |
| 409 | Basket has items from a different partner, or an order cannot be changed in its current state | Keep each partner's cart separate; show the API's `detail` |
| 425 | Checkout is still being processed | Keep the same `Idempotency-Key`; wait for `Retry-After` and retry that request |
| 429 | A deployment/provider applied a rate limit | Honor `Retry-After`; do not retry in a tight loop |

## Add to basket (`406`)

String reason:

```json
{ "reason": "a maximum of 50 can be bought" }
```

Field reason:

```json
{ "reason": { "id": ["This field is required."] } }
```

## Add voucher (`406`)

`POST /shop/api/basket/add-voucher/` — partner-scoped; requires `Session-Id` + `X-Partner-Id`.

```json
{ "non_field_errors": ["Voucher code unknown"] }
```

Fixture: [voucher-unknown.json](fixtures/voucher-unknown.json). Match on `non_field_errors` (and `reason` below) — there is no `vouchercode` error key.

```json
{ "reason": "Your basket does not qualify for a voucher discount" }
```

On success (`200`), response is the **voucher** object — call `GET /basket/` for `voucher_discounts` and totals. See [INTEGRATION.md](INTEGRATION.md#voucher-promo-code).

## Checkout (`406`)

```json
{
  "non_field_errors": ["'Classic Burger' is no longer available to buy (Unavailable). Please adjust your basket to continue."],
  "errors": {
    "basket": ["Basket is empty."],
    "non_field_errors": ["…"]
  }
}
```

**Recommended parse order:**

1. `errors.basket` — array of strings
2. `errors.non_field_errors` — array of strings
3. Other keys — flatten object values to strings
4. HTTP client `problem` / status text

## Checkout idempotency

Send a stable `Idempotency-Key` for one checkout attempt (reuse it for that attempt's retries; mint a new one when the shopper begins a new checkout). A successful duplicate can replay the original response with the same order ID. `425` means the first submit is still processing: wait for `Retry-After`, then retry with the same key. Checkout errors are not necessarily cached, so after a correctable validation error, fix the payload before retrying.

## Payment capture

May return **200** with `{ "status": "error", "detail": "…" }` or **400** with same shape. Always check `status` in JSON body, not only HTTP code.
The payment process endpoint does not promise idempotent retries. If the network fails after capture, fetch the order/payment state before submitting capture again.

## Hosted checkout errors

| HTTP | Cause | Action |
|------|-------|--------|
| `400` | Invalid session create payload: return URL origin/fragment/placeholders, `expires_in` outside 900–86400, metadata/customer validation | Fix payload; do not retry unchanged |
| `401` | Missing/invalid `X-Partner-Checkout-Key` or expired/tampered/revoked `X-Hosted-Checkout-Token` | Check server key; if the key was revoked or lost, create/rotate a replacement in FikaShop Admin/Mobile → API keys (or via the FikaShop operator) and update the server secret; restart checkout if capability expired |
| `404` | Hosted session unknown or owned by another partner | Treat as not found; do not fulfill |
| `409` | Partner/basket mismatch, conflicting submit basket, inactive/expired idempotent session, or idempotency reuse with different inputs | Rebuild basket/session or use a new `Idempotency-Key`; show API `detail` |
| `503` | Hosted checkout not configured (`HOSTED_CHECKOUT_BASE_URL` missing/invalid) | API operator must configure hosted storefront base URL |

Checkout key management errors (`/shop/api/partner-checkout/...`, called by FikaShop Admin/Mobile with a staff Bearer token): `400` invalid mode/name/allowed origin, or live key for an inactive partner; `401` missing/invalid staff Bearer; `403` account is not partner staff for that partner; `404` credential not found or not owned by a partner the caller can manage.

See [HOSTED-CHECKOUT.md](HOSTED-CHECKOUT.md#8-error-reference).

## Realm / session mismatch

If `start-session` or basket returns realm mismatch: clear session, force re-login (mobile logs out automatically).

## Token refresh flow

```
401 on shop request
  → POST {OIDC_ISS}/token/ (refresh_token)
  → retry with new access_token
  → on refresh failure: clear auth, redirect login
```
