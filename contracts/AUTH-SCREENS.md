# Auth and headers by screen

Which headers to send on each storefront screen. Bearer = end-user OIDC `access_token`.

| Screen / action | Session-Id | Bearer | X-Partner-Id | Notes |
| ---------------- | ---------- | ------ | ------------ | ----- |
| Store home / product browse | Optional | Optional | **Send** | Partner-scoped catalog routes |
| Cart read/write | **Required** | Optional | **Send** | Same persistent session for each cart operation |
| Apply/remove promo code | **Required** | Optional | **Send** | Apply with `POST /basket/add-voucher/`; remove with `DELETE /basket/vouchers/{code}/` |
| Address book | Optional | **Required** | **Send** | Saved addresses belong to the signed-in shopper |
| Shipping quote | **Required** | Optional | **Send** | Send address; `location` uses `[longitude, latitude]` |
| Checkout methods / submit | **Required** | Optional for guest-eligible shop | **Send** | Read `storefront.allow_anonymous_checkout` from `GET /partners/{id}/` at bootstrap |
| Checkout key management (FikaShop Admin/Mobile, partner staff) | n/a | **Required** (partner staff/superuser OIDC token) | n/a | Manage `X-Partner-Checkout-Key` (list metadata, create/rotate with raw key shown once, revoke). Never send `X-Partner-Checkout-Key` to these routes |
| Hosted session create/retrieve/expire (partner server) | Required on create | Not used; platform `Authorization: Api-Key` if middleware enabled | **Send** | Send `X-Partner-Checkout-Key` obtained from FikaShop Admin/Mobile → API keys or the FikaShop operator; create also requires `Idempotency-Key`. Never expose the partner key to the browser |
| Hosted checkout page (capability routes) | n/a | Optional | Set by session | Send `X-Hosted-Checkout-Token: fcs_…`; never log or forward it; do not send it to `/payments/process/` |
| Payment capture | Optional | Not generally required | n/a (payments root) | Token is in `POST /payments/process/{token}/`; do not rely on Bearer for capture authorization |
| Signed-in order history/detail | AUTH | **Required** | **Send** | The signed-in shopper must own the order |
| Guest order/detail/receipt/payment state | Placing session or `X-Order-Token` | Optional | **Send** | Keep `guest_access_token` and send as `X-Order-Token` |
| Claim guest order after login | AUTH | **Required** | **Send** | `POST /orders/{id-or-number}/claim/` plus `X-Order-Token` (no body) |
| Digital downloads | AUTH | **Required** | **Send** | Requires an eligible order or account grant |
| Login merge | Same UUID; AUTH after login | **Required** | **Send** | `GET /shop/api/start-session/` |

Guest checkout is only available when enabled for the store and deployment. The API does not provide partner onboarding; request the store ID/code, API host and OIDC client details from the organisation operating the store. Checkout keys are created and managed by partner staff in FikaShop Admin/Mobile → API keys (or by the FikaShop operator), not from the storefront API.

## Example header sets

**Anonymous browse + cart**

```http
X-Partner-Id: {PARTNER_ID}
Session-Id: SID:ANON:api.fikashop.app:550e8400-e29b-41d4-a716-446655440000
Accept: application/json
```

**Authenticated checkout**

```http
X-Partner-Id: {PARTNER_ID}
Session-Id: SID:AUTH:api.fikashop.app:550e8400-e29b-41d4-a716-446655440000
Authorization: Bearer eyJhbGciOi...
Content-Type: application/json
Accept: application/json
```

**Guest order lookup** (use the signed token returned by checkout; the placing `Session-Id` also works while it is still valid)

```http
X-Partner-Id: {PARTNER_ID}
X-Order-Token: {GUEST_ACCESS_TOKEN}
Accept: application/json
```

**Payment capture** (payments root, not shop/api)

```http
X-Partner-Id: {PARTNER_ID}
Content-Type: application/json
```

**Checkout key management** (FikaShop Admin/Mobile, partner staff only)

```http
Authorization: Bearer <staff_access_token>
Accept: application/json
```

**Hosted session creation** (partner server only; key created in FikaShop Admin/Mobile → API keys or issued by the FikaShop operator)

```http
Authorization: Api-Key {PLATFORM_API_KEY}      # only if gateway middleware is enabled
X-Partner-Checkout-Key: sk_fika_live_<issued-secret>
X-Partner-Id: {PARTNER_ID}
Session-Id: SID:ANON:api.fikashop.app:550e8400-e29b-41d4-a716-446655440000
Idempotency-Key: {UNIQUE_KEY}
Content-Type: application/json
Accept: application/json
```

**Hosted checkout page capability request**

```http
X-Hosted-Checkout-Token: fcs_live_<signed-capability>
Accept: application/json
Authorization: Bearer <access_token>   # optional when shopper is signed in
```

See [HOSTED-CHECKOUT.md](HOSTED-CHECKOUT.md).

Full matrix: [INTEGRATION.md § Auth](INTEGRATION.md#auth-matrix-quick) · [docs/storefront-integration.md §2.3](../docs/storefront-integration.md#23-authentication-matrix)
