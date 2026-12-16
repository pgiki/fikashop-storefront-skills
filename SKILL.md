---
name: fikashop-storefront-skills
description: >-
  Integrate fikashop-api for custom storefronts (web or mobile): catalog, product
  collections, a persistent cart session, promo codes, shipping, guest or signed-in
  checkout, payment capture, orders, receipts, and digital downloads. Use when
  building a single-partner Fikashop storefront or integrating with its shop API.
---

# Fikashop storefront integration

Build a **single-partner** storefront against `fikashop-api`: browse products → cart → shipping → checkout → pay → order confirmation.

**Canonical guide:** [docs/storefront-integration.md](docs/storefront-integration.md) — full payloads and edge cases.

**Fast path:** [contracts/INTEGRATION.md](contracts/INTEGRATION.md) — bootstrap through orders.

**Human quickstart:** [docs/GETTING-STARTED.md](docs/GETTING-STARTED.md) — what you need from the organization providing the store/API credentials and your first API call.

**Plain-language terms:** [contracts/GLOSSARY.md](contracts/GLOSSARY.md).

## Three API roots

| Root | Example | Used for |
|------|---------|----------|
| `{OIDC_ISS}` | `https://oidc.fikachu.com` | Authorize, token, refresh, userinfo |
| `{API_BASE}/shop/api/` | `https://api.fikashop.app/shop/api/` | Catalog, basket, checkout, orders |
| `{API_BASE}/payments/` | `https://api.fikashop.app/payments/` | `POST …/process/{token}/` — **not** under `shop/api` |

The API host may differ for a custom deployment. Use the host and partner details supplied for your integration.

## Headers at a glance

| Header | Rule |
|--------|------|
| `X-Partner-Id` | Send on **every** shop call for your store (numeric ID or store `code`). Catalogue lists (`/products/`, `/ranges/`) additionally require `?partner={PARTNER_ID}` — the header alone does not filter them. |
| `Session-Id` | Required for cart, checkout and `start-session`. Persist the UUID; keep it when signing in. |
| `Authorization: Bearer` | Required for protected account/order actions. Guest checkout may not need it. Token comes from the OIDC issuer, not this API. |
| `X-Currency` | Optional display currency (e.g. `USD`). Use `display_*` for display; base amounts remain the chargeable values. |
| `Idempotency-Key` | Recommended on checkout. Reuse for retries of the same checkout; use a new key for a new attempt. |
| `X-Order-Token` | Guest-order capability returned as `guest_access_token`; retain and send for guest order/receipt/payment-state requests. |
| `Content-Type` / `Accept` | `application/json` on JSON bodies |

The `Session-Id` format is `SID:ANON:{api_hostname}:{uuid}` or `SID:AUTH:{api_hostname}:{uuid}`. Keep the same UUID across login. See [AUTH-SCREENS.md](contracts/AUTH-SCREENS.md) for route-specific headers.

## Customer journey

```mermaid
sequenceDiagram
  participant App as Your_storefront
  participant OIDC as IdP
  participant Shop as shop_api
  participant Pay as payments_api

  App->>App: Bootstrap Session-Id ANON
  App->>Shop: GET partners/id (profile + gating)
  App->>Shop: GET partners/id/categories (menu)
  App->>Shop: GET products?partner=, POST basket/add-product
  App->>App: Collect delivery address
  App->>Shop: POST basket/shipping-methods?partner=
  App->>Shop: GET payment-methods/available?partner=
  alt Guest checkout enabled for this store
    App->>App: Keep anonymous Session-Id
  else Sign-in required
    App->>OIDC: PKCE authorize
    OIDC-->>App: code
    App->>OIDC: POST token
    App->>Shop: GET start-session AUTH
  end
  App->>Shop: POST checkout with Idempotency-Key
  opt Guest checkout
    Shop-->>App: guest_access_token
  end
  alt order.payments not empty
    App->>Shop: GET orders/id-or-number
    App->>Pay: POST payments/process/reference
    App->>Shop: Poll GET orders/id
  end
  App->>Shop: GET orders/id-or-number/receipt
```

| Phase | Key endpoints | Skill detail |
|-------|---------------|--------------|
| Bootstrap | Persist `Session-Id`; optional `GET /auth/api/user/` | [INTEGRATION.md §1](contracts/INTEGRATION.md#1-bootstrap) |
| Store home | `GET /partners/{PARTNER_ID}/` (profile + gating) **and** `GET /partners/{PARTNER_ID}/categories/` (menu) | [CATALOG.md](contracts/CATALOG.md) |
| Collections | `GET /ranges/?partner={PARTNER_ID}`, `GET /products/?partner={PARTNER_ID}&range=` (optional) | [CATALOG.md](contracts/CATALOG.md#product-groups-ranges) |
| Product | `GET /products/{id}/` | [CATALOG.md](contracts/CATALOG.md) |
| Cart | `GET /basket/`, `POST /basket/add-product/`, update/remove lines | [INTEGRATION.md §3](contracts/INTEGRATION.md#3-basket) |
| Promo code | `POST /basket/add-voucher/`, `DELETE /basket/vouchers/{code}/` | [INTEGRATION.md](contracts/INTEGRATION.md#voucher-promo-code) |
| Address | Local geocode; `POST /basket/shipping-methods/` | [INTEGRATION.md §4](contracts/INTEGRATION.md#4-shipping) |
| Login | OIDC PKCE → `GET /shop/api/start-session/`; claim guest order if needed | [INTEGRATION.md §1](contracts/INTEGRATION.md#1-bootstrap) |
| Checkout | `GET …/payment-methods/available/`, optional currency discovery, `POST /checkout/` | [INTEGRATION.md §5](contracts/INTEGRATION.md#5-checkout) |
| Pay | `GET /orders/{id-or-number}/`, `POST /payments/process/{reference}/` | [INTEGRATION.md §6](contracts/INTEGRATION.md#6-payment-capture) |
| Done | `GET /orders/{id-or-number}/`, `GET …/receipt/` | [ORDERS.md](contracts/ORDERS.md) |
| Digital | `GET …/digital-assets/`, `GET …/orders/{id-or-number}/assets/` | [DIGITAL-ASSETS.md](contracts/DIGITAL-ASSETS.md) |

**UI gates** (all read from `GET /partners/{PARTNER_ID}/`): `is_open` / `opening_hours`, `min_order_amount` vs basket total, `storefront.allow_anonymous_checkout` for guest-vs-signed-in checkout; plus delivery address + `location` coords and single-partner cart.

## Workflow routing

| Task | Read first | Fixtures / examples |
|------|------------|---------------------|
| Onboarding | [docs/GETTING-STARTED.md](docs/GETTING-STARTED.md) | [curl/](docs/examples/curl/) |
| Auth headers by screen | [AUTH-SCREENS.md](contracts/AUTH-SCREENS.md) | — |
| HTTP client + env | [INTEGRATION.md §1](contracts/INTEGRATION.md#1-bootstrap) | [client-setup.ts](docs/examples/client-setup.ts) |
| OIDC + session merge | [INTEGRATION.md §1](contracts/INTEGRATION.md#1-bootstrap) | [oidc-pkce-flow.md](docs/examples/oidc-pkce-flow.md) |
| Catalog / modifiers | [CATALOG.md](contracts/CATALOG.md) | [product-detail-modifiers.json](contracts/fixtures/product-detail-modifiers.json) |
| Product groups | [CATALOG.md](contracts/CATALOG.md#product-groups-ranges) | [list-ranges.sh](docs/examples/curl/list-ranges.sh) |
| Add to cart | [INTEGRATION.md §3](contracts/INTEGRATION.md#3-basket) | [add-to-cart.ts](docs/examples/add-to-cart.ts) |
| Promo / voucher | [INTEGRATION.md](contracts/INTEGRATION.md#voucher-promo-code) | [add-voucher.sh](docs/examples/curl/add-voucher.sh) |
| Payment fields | [PAYMENT-FIELDS.md](contracts/PAYMENT-FIELDS.md) | [payment-methods-available.json](contracts/fixtures/payment-methods-available.json) |
| Checkout | [INTEGRATION.md §5](contracts/INTEGRATION.md#5-checkout) | [checkout-flow.ts](docs/examples/checkout-flow.ts), [guest-checkout.ts](docs/examples/guest-checkout.ts), [wallet-checkout.ts](docs/examples/wallet-checkout.ts), [checkout-request-by-id.json](contracts/fixtures/checkout-request-by-id.json) |
| Orders / receipt | [ORDERS.md](contracts/ORDERS.md) | [order-detail.json](contracts/fixtures/order-detail.json), [order-receipt.json](contracts/fixtures/order-receipt.json) |
| Capture | [INTEGRATION.md §6](contracts/INTEGRATION.md#6-payment-capture) | [payment-capture.ts](docs/examples/payment-capture.ts) |
| Digital downloads | [DIGITAL-ASSETS.md](contracts/DIGITAL-ASSETS.md) | [digital-assets.ts](docs/examples/digital-assets.ts), [product-detail-digital.json](contracts/fixtures/product-detail-digital.json) |
| Endpoints | [ENDPOINTS.md](contracts/ENDPOINTS.md) | — |
| Errors | [ERRORS.md](contracts/ERRORS.md) | [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) |
| Production | [PRODUCTION.md](contracts/PRODUCTION.md) | [CHECKLIST.md](contracts/CHECKLIST.md) |
| Reference client | [reference-client-map.md](docs/reference-client-map.md) | — |

## Checkout → payment routing

| `order.payments` | Next step |
|------------------|-----------|
| `length > 0` with actionable status | Payment screen → `POST {API_BASE}/payments/process/{payments[].reference}/` |
| `length === 0` | Order confirmation (typical **cash on delivery**) |

Status sets: [contracts/status-map.json](contracts/status-map.json).

## Pitfalls

- Missing **`Session-Id`** — cart will not persist.
- Rotating UUID on login — call `start-session` with same UUID, flip `ANON`→`AUTH`.
- **`/payments/process/`** is under `{API_BASE}/payments/`, not `shop/api`.
- Checkout supports `Idempotency-Key`; still disable double-submit and keep the same key on a retry.
- Guest checkout returns `guest_access_token`; send it as `X-Order-Token` to retrieve that guest order.
- Payment capture does not promise idempotent retries. Check the order state before repeating an ambiguous capture request.
- **`complete-deferred-payment`** is **staff-only** — cash often returns `payments: []`.
- Country: **ISO-2** (`"TZ"`). `location.coordinates`: **`[longitude, latitude]`**.
- Per-partner Open baskets — one cart per `{PARTNER_ID}`; checkout uses `X-Partner-Id` (do not clear other shops when switching).
- **Catalogue scoping:** `X-Partner-Id` alone does **not** filter `/products/` or `/ranges/` — always append `?partner={PARTNER_ID}` there (and on shipping/payment-method/checkout calls).
- **Money wire types:** amounts are JSON **numbers**; `exchange_rate` is always a **string**. Coerce with `Number(...)` before formatting.
- `{id-or-number}` order paths accept the numeric order `id` **or** the order `number` — use the value you stored at checkout consistently.

## Hosts and tools

This pack intentionally contains **no demo credentials, demo partner, or local-dev host**. Use the API host and `{PARTNER_ID}` supplied for your integration; the reference host (`https://api.fikashop.app`) has no guaranteed demo store — `X-Partner-Id: 1` there returns a 404 store page. Live OpenAPI: Swagger UI at `{API_BASE}/docs/`, machine-readable spec at `{API_BASE}/docs/schema/` (JSON) or `{API_BASE}/docs/openapi.yaml` (YAML).

## Out of scope

[OUT-OF-SCOPE.md](contracts/OUT-OF-SCOPE.md). Subscription and wallet management use separate APIs and are outside this storefront skill.
