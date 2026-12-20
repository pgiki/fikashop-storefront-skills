<!-- synced from fikashop-api/docs/storefront-integration.md @ 1489c67236ffa2ee4398ab280dbd8f07805ca992 — run scripts/sync-integration-doc.sh to refresh -->

# Fikashop API — Third-Party Storefront Integration Guide

This guide is for developers building **custom storefront websites** (web or mobile) that integrate with the Fikashop commerce API. It follows one customer journey end to end: browse a partner store, configure products, check out, pay, and view orders.

**Scoped integration:** You do **not** register or onboard stores through this API. FikaChu provisions the store and gives you a `{PARTNER_ID}` (and optionally a partner `code`). Send `X-Partner-Id: {PARTNER_ID}` on partner-scoped storefront requests (see [§1 Setup](#1-setup)).

---

## How to use this guide

Read sections **in order** the first time. Use [Appendix A](#appendix-a-catalog-query-parameters), [Appendix D](#appendix-d-reference-implementation-map), [Appendix E](#appendix-e-production-considerations), and [§12](#12-error-reference) as lookups while building.

**Example values:** Some response payloads use a fictional **Demo Kitchen** store to make examples concrete. It is **not** a real partner on the reference host (`https://api.fikashop.app`) — `X-Partner-Id: 1` and `?partner=1` return a 404 store page or an empty catalogue. In every request example, replace `{PARTNER_ID}` with the numeric ID or store `code` supplied for your own store, and use the API host you were assigned.

### Three API roots


| Root                   | Example                             | Used for                                                                |
| ---------------------- | ----------------------------------- | ----------------------------------------------------------------------- |
| `{OIDC_ISS}`           | `https://oidc.fikachu.com`          | Authorize, token, refresh, userinfo only                                |
| `{API_BASE}/shop/api/` | `https://api.fikashop.app/shop/api/` | Catalog, basket, checkout, orders                                       |
| `{API_BASE}/payments/` | `https://api.fikashop.app/payments/` | `POST …/process/{reference}/` after checkout — **not** under `shop/api` |


### Reference client and other docs


| Resource             | Location                                                                                                              |
| -------------------- | --------------------------------------------------------------------------------------------------------------------- |
| OpenAPI (schemas)    | `{API_BASE}/docs/`                                                                                                    |
| Screen-to-API map    | [reference-client-map.md](reference-client-map.md) |
| Standalone invoicing | Separate invoice API and integration flow; not part of standard storefront checkout |


**Client vs this guide:** Options may use option **code** or numeric **id**. See [Appendix D](#appendix-d-reference-implementation-map) for screen-to-endpoint mapping.

### Customer lifecycle (single-partner storefront)

Build your UI around this flow. The **Storefront screen** column shows typical routes; your web app can use equivalent pages. See [Appendix D](#appendix-d-reference-implementation-map) for client modules and behaviors.


| Phase      | Storefront screen           | API calls                                                                          | Client module                                                                 |
| ---------- | --------------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Bootstrap  | Splash / app init           | Persist `Session-Id`; optional `GET /auth/api/user/` after login                   | `HttpClient`, `AuthStore` — [§1.5](#15-client-bootstrap-and-environment)      |
| Store home | Store profile + menu        | `GET /partners/{PARTNER_ID}/` (profile/gating) + `GET /partners/{PARTNER_ID}/categories/` (menu) | `PartnerHomeScreen`, `CatalogStore` — [§3](#3-partner-store-homepage)        |
| Collections | Product groups (optional)  | `GET /ranges/?partner=…`, `GET /products/?partner={PARTNER_ID}&range={id}`                              | Optional curated shelves — [§4.4](#44-product-groups-ranges)                 |
| Product    | Product detail              | `GET /products/{id}/`                                                              | `ProductDetailScreen` — [§4](#4-browsing-the-menu)                            |
| Cart       | `/cart`                     | `GET /basket/`, `PATCH`/`DELETE` lines; optional `POST /basket/add-voucher/` and `DELETE /basket/vouchers/{code}/` | `CartScreen`, `BasketStore` — [§6](#6-cart-management)                        |
| Address    | Address picker              | Client geocode/cache; then `POST /basket/shipping-methods/`                        | `AddressScreen`, `CheckoutStore` — [§7](#7-shipping-address--methods)        |
| Checkout   | `/checkout`                 | `GET …/payment-methods/available/`, `POST …/shipping-methods/`, `POST …/checkout/` | `CheckoutScreen` — [§8](#8-payment-methods), [§9](#9-checkout)                |
| Pay        | `/checkout/payment-details` | `GET /orders/{id}/`, `POST /payments/process/{reference}/`                         | `PaymentScreen` — [§10](#10-complete-payment)                                 |
| Done       | `/order-placed/{id}`        | `GET /orders/{id}/`, optional `GET …/receipt/`                                     | `OrderConfirmationScreen`, `OrdersStore` — [§11](#11-order-management)        |


```mermaid
sequenceDiagram
  participant App as Your_storefront
  participant OIDC as IdP
  participant Shop as shop_api
  participant Pay as payments_api

  App->>App: Bootstrap Session-Id ANON
  App->>Shop: GET partners/id/categories
  App->>Shop: GET products, POST basket/add-product
  App->>App: Collect delivery address
  App->>Shop: POST basket/shipping-methods
  alt Not logged in at checkout submit
    App->>OIDC: PKCE authorize
    OIDC-->>App: code
    App->>OIDC: POST token
    App->>Shop: GET start-session AUTH
  end
  App->>Shop: GET payment-methods/available
  App->>Shop: POST checkout
  alt order.payments not empty
    App->>Shop: GET orders/id
    App->>Pay: POST payments/process/reference
    App->>Shop: Poll GET orders/id
  end
  App->>Shop: GET orders/id/receipt
```



### UI gates and preconditions

Recommended shopper-facing checks before checkout:


| Gate                | Source                                                | Action                                                                                           |
| ------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Store open          | `partner.is_open`, `opening_hours`                    | Disable “order now”; show hours                                                                  |
| Minimum order       | `partner.min_order_amount` vs `basket.total_incl_tax` | Block checkout below minimum                                                                     |
| Delivery address    | Local address + ISO-2 `country`                       | Redirect to address picker if missing                                                            |
| Shipping quote      | Lat/lng on address                                    | Call `POST /basket/shipping-methods/` only when coordinates exist                                |
| Login               | Reference app policy                                  | Redirect to OIDC before `POST /checkout/` (API may allow guest checkout — see [§9](#9-checkout)) |
| Per-partner Open basket | `basket.partner.id` + `X-Partner-Id` | One Open basket per partner; checkout uses the header’s basket. Do **not** clear other shops’ carts when switching |


**Marketplace variant (optional):** A multi-store reference client lists stores via `GET /partners/` and lets users switch partners. For a **single branded storefront**, hard-code `{PARTNER_ID}` and skip partner discovery.

---

## Table of contents

1. [How to use this guide](#how-to-use-this-guide)
2. [Setup](#1-setup)
3. [Client bootstrap and environment](#15-client-bootstrap-and-environment)
4. [Authentication](#2-authentication)
5. [Partner store homepage](#3-partner-store-homepage)
6. [Browsing the menu](#4-browsing-the-menu)
7. [Add to cart: options and modifier groups](#5-add-to-cart-options-and-modifier-groups)
8. [Cart management](#6-cart-management)
9. [Shipping address and methods](#7-shipping-address--methods)
10. [Payment methods](#8-payment-methods)
11. [Checkout](#9-checkout)
12. [Complete payment](#10-complete-payment)
13. [Order management](#11-order-management)
14. [Error reference](#12-error-reference)
15. [Quick-start checklist](#13-quick-start-checklist)

- [Appendix A: Catalog query parameters](#appendix-a-catalog-query-parameters)
- [Appendix B: Out of scope](#appendix-b-out-of-scope)
- [Appendix C: Digital assets — frontend integration](#appendix-c-digital-assets--frontend-integration)
- [Appendix D: Reference implementation map](#appendix-d-reference-implementation-map)
- [Appendix E: Production considerations](#appendix-e-production-considerations)

---

## Conventions


| Placeholder      | Meaning                                           |
| ---------------- | ------------------------------------------------- |
| `{API_BASE}`     | Fikashop API host, e.g. `https://api.fikashop.app` |
| `{OIDC_ISS}`     | Identity provider, `https://oidc.fikachu.com`     |
| `{ACCESS_TOKEN}` | OAuth2 access token from the IdP                  |
| `{SESSION_ID}`   | Basket session header value (see below)           |
| `{PARTNER_ID}`   | Partner primary key (integer) or partner `code` (e.g. `demo-kitchen`) |
| `{BASKET_ID}`    | Basket id from API responses                      |
| `{CURRENCY}`     | Customer display currency, ISO 4217 (e.g. `USD`); see [Currency scope](#currency-scope-x-currency-header) |


**Headers on Fikashop API calls**


| Header                                 | When                                                                                                           |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `X-Partner-Id: {PARTNER_ID}`           | Send on **every** `{API_BASE}/shop/api/…` request you make for your store (catalog, basket, checkout, orders, receipts). It is also required on partner-scoped routes; on routes that ignore it, sending it is harmless. Catalogue list calls additionally need `?partner={PARTNER_ID}` — see [Store scope](#store-scope-x-partner-id-header) |
| `X-Currency: {CURRENCY}`               | **Recommended default** on every shop, invoice, and domain-pricing request (e.g. `USD`); see [Currency scope](#currency-scope-x-currency-header) |
| `Authorization: Bearer {ACCESS_TOKEN}` | Required for authenticated endpoints; optional for public catalog if your deployment allows anonymous browsing |
| `Session-Id: {SESSION_ID}`             | **Required** on all shop calls that use a basket or checkout (guest or authenticated). Without it, cart state will not persist across requests. |
| `Content-Type: application/json`       | POST/PATCH bodies                                                                                              |
| `Accept: application/json`             | All requests                                                                                                   |


**Session-Id format**

```
SID:{ANON|AUTH}:{api_hostname}:{uuid}
```

- `api_hostname` — hostname from `{API_BASE}` **without port** (e.g. `api.fikashop.app`).
- Use `ANON` before login, `AUTH` after login.
- Generate a new UUID v4 for each browser/device session.

Example: `SID:ANON:api.fikashop.app:550e8400-e29b-41d4-a716-446655440000`

---

## 1. Setup

### Base URL

Storefront commerce lives under:

```
{API_BASE}/shop/api/
```

Post-checkout payment capture lives at `{API_BASE}/payments/` (see [§10](#10-complete-payment)).

Examples:

- Basket: `GET {API_BASE}/shop/api/basket/`
- Checkout: `POST {API_BASE}/shop/api/checkout/`
- Capture payment: `POST {API_BASE}/payments/process/{reference}/`

### Pagination

Many list endpoints (products, categories, orders, etc.) return a paginated envelope:

```http
GET /shop/api/products/?partner={PARTNER_ID}&page=1&size=15 HTTP/1.1
Host: api.fikashop.app
X-Partner-Id: {PARTNER_ID}
Accept: application/json
```

```json
HTTP/1.1 200 OK
{
  "page": 1,
  "is_paginated": true,
  "next": "https://api.fikashop.app/shop/api/products/?partner={PARTNER_ID}&page=2&size=15",
  "previous": null,
  "count": 42,
  "total_pages": 3,
  "results": [
    {
      "id": 42,
      "title": "Classic Burger",
      "slug": "classic-burger",
      "stockrecords": [{ "price": 12000.00, "price_currency": "TZS" }]
    }
  ]
}
```

Query parameters: `page` (default `1`), `size` (default `15`, max `10000` on shop list endpoints using the project pagination class).

### Store scope: `X-Partner-Id` header

FikaChu assigns you a single store ID (`{PARTNER_ID}`, numeric ID or store `code`). Send the `X-Partner-Id` header on every shop request for your store — it scopes basket, checkout, shipping and payment-method calls, and sending it where a route ignores it is harmless.

> **Important:** the header alone does **not** filter the catalogue lists. `GET /shop/api/products/` and `GET /shop/api/ranges/` return only your store's items when the **`partner` query parameter** is present; without it they return the unscoped public catalogue across all stores. Always append `?partner={PARTNER_ID}` on these calls (and on `POST /basket/shipping-methods/`, `GET /checkout/payment-methods/available/` and `POST /checkout/`, where the mobile pattern sends both header and query parameter):

```http
GET /shop/api/products/?partner={PARTNER_ID} HTTP/1.1
X-Partner-Id: {PARTNER_ID}
```

**Configure once in your HTTP client** (set partner scope on the client):

```javascript
// Example: global fetch wrapper
const PARTNER_ID = process.env.FIKASHOP_PARTNER_ID; // e.g. "42"

async function shopApi(path, options = {}) {
  const headers = new Headers(options.headers);
  headers.set("X-Partner-Id", PARTNER_ID);
  headers.set("Accept", "application/json");
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return fetch(`${API_BASE}/shop/api${path}`, { ...options, headers });
}

// Usage
const products = await shopApi(`/products/?partner=${PARTNER_ID}&page=1`); // ?partner= required: header alone does not filter the catalogue
const checkout = await shopApi("/checkout/", {
  method: "POST",
  body: JSON.stringify(checkoutBody),
});
```

```javascript
// Example: apisauce or fetch wrapper
import { create } from "apisauce";

const shopApi = create({
  baseURL: `${API_BASE}/shop/api/`,
  headers: {
    Accept: "application/json",
    "Content-Type": "application/json",
  },
});

shopApi.setHeader("X-Partner-Id", process.env.FIKASHOP_PARTNER_ID);

// After login — also set per request or via setHeader:
// shopApi.setHeader("Authorization", `Bearer ${accessToken}`);
// shopApi.setHeader("Session-Id", sessionId);

const { data, ok, problem } = await shopApi.get("/products/", { page: 1, partner: process.env.FIKASHOP_PARTNER_ID });
if (!ok) throw new Error(problem || "Request failed");

const checkout = await shopApi.post("/checkout/", checkoutBody);
```

```bash
# Example: curl — repeat on every request
export PARTNER_ID="{PARTNER_ID}"  # numeric ID or store code supplied for your store
curl -sS "${API_BASE}/shop/api/basket/" \
  -H "X-Partner-Id: ${PARTNER_ID}" \
  -H "Session-Id: ${SESSION_ID}"
```

Also set `Authorization` and `Session-Id` on the same requests when applicable (see [Conventions](#conventions) and the [authentication matrix](#23-authentication-matrix)).

Partner profile URLs use `{PARTNER_ID}` in the **path** (not as a query parameter):


| Endpoint                                 | Purpose                              |
| ---------------------------------------- | ------------------------------------ |
| `GET /partners/{PARTNER_ID}/`            | Store profile + gating fields (`is_open`, `min_order_amount`, opening hours, `storefront` flags) |
| `GET /partners/{PARTNER_ID}/categories/` | Menu category tree only (paginated; no profile fields) |


### Currency scope: `X-Currency` header

Send the customer's currency on **every** shop, invoice, and domain-pricing request — alongside `X-Partner-Id`. Responses add converted display fields next to the unchanged base fields:

```http
GET /shop/api/products/?partner={PARTNER_ID}&page=1 HTTP/1.1
Host: api.fikashop.app
X-Partner-Id: {PARTNER_ID}
X-Currency: USD
Accept: application/json
```

```json
{
  "price": 50000.00,
  "price_currency": "TZS",
  "display_currency": "USD",
  "display_price": 19.62,
  "exchange_rate": "0.000392"
}
```

Rules:

1. **Render `display_*` + `display_currency`; keep base fields for money logic.** Base `price`/`total` + `*_currency` stay in merchant currency and are what gets charged/settled. Never sum display lines to reconstruct a total — use the converted total.
2. **Orders lock the quote.** `POST /shop/api/checkout/` freezes `display_currency` + `exchange_rate` on the order (copied to the payment). Receipts show both the base total and `display_total_incl_tax` at the locked rate; later rate changes never rewrite them.
3. **Handle `400`.** Unknown codes or configured-but-unrated currencies return `400` with a `supported_currencies` list — retry without the header (base fields) or offer the supported list. A missing conversion leg degrades to `null` display fields, never an error.
4. **Wire shapes that crash strict clients.** `exchange_rate` is serialized as a **string** (`"1"`, `"0.000392"`), never a JSON number — accept `number | string` and coerce with `Number(...)`. Basket/order line `attributes[].value` is **JSON, not always a string**: classic options are strings, but machine attributes like the domain `domain_quote` arrive as objects — never type it `string`-only.
5. **Configure once in your HTTP client**, next to `X-Partner-Id`:

```javascript
shopApi.setHeader("X-Partner-Id", process.env.FIKASHOP_PARTNER_ID);
// Recommended default: customer display currency (persist per shopper)
shopApi.setHeader("X-Currency", customerCurrency); // e.g. "USD"
```

**Money amounts are JSON numbers.** `price`, `price_incl_tax`, `total_incl_tax`, `captured_amount` and the `display_*` amounts serialize as numbers (e.g. `13500.0`), never as strings. `exchange_rate` is the single exception: it is always a **string** (`"1"`, `"0.000392"`). Format defensively with `Number(value)` before calling `.toFixed(...)` so a stray string can never crash rendering.

Supported currencies are **per deployment** — never hard-code a list. Fetch them from `GET /shop/api/checkout/payment-methods/currencies/` (or read `supported_currencies` on each payment method in `GET …/payment-methods/available/`). Sending an unsupported `X-Currency` returns `400` (see [Handle `400`](#currency-scope-x-currency-header)); retry without the header to use base-currency fields.


## 1.5 Client bootstrap and environment

Mirror a typical HTTP client setup: environment config plus a shop API module with interceptors (see [Appendix D](#appendix-d-reference-implementation-map)).

### Environment variables


| Variable                                        | Example                       | Purpose                                                   |
| ----------------------------------------------- | ----------------------------- | --------------------------------------------------------- |
| `API_BASE` / `EXPO_PUBLIC_API_BASE_URL`         | `https://api.fikashop.app`     | Shop + payments host                                      |
| `OIDC_ISS` / `EXPO_PUBLIC_OIDC_ISSUER`          | `https://oidc.fikachu.com`    | Authorize, token, userinfo                                |
| `OIDC_CLIENT_ID` / `EXPO_PUBLIC_OIDC_CLIENT_ID` | `your-client-id`              | OAuth2 public client                                      |
| `OIDC_REDIRECT_URI`                             | `https://your-store.com/auth` | Must match IdP registration                               |
| `PARTNER_ID` / `FIKASHOP_PARTNER_ID`            | `{PARTNER_ID}`                | Store ID/code supplied for your integration; sent as `X-Partner-Id` on every shop call |
| `DEFAULT_COUNTRY_CODE`                          | `TZ`                          | Fallback ISO-2 for addresses when geocoding omits country |


### Session persistence

1. **First visit** — generate UUID v4; set `Session-Id: SID:ANON:{api_hostname}:{uuid}`; persist in `localStorage` / `AsyncStorage` (mobile key: shop session id).
2. **Return visit** — reload persisted `Session-Id` if still valid for the same API hostname.
3. **After login** — keep the **same UUID**; change only `ANON` → `AUTH`; call `GET /shop/api/start-session/` to merge the guest basket.
4. **Logout** — clear Bearer tokens; delete persisted session; generate a **new** anon `Session-Id`.

```javascript
const SESSION_STORAGE_KEY = "fikashop_session_id";

function loadOrCreateSessionId(apiBase, authType = "ANON") {
  const hostname = new URL(apiBase).hostname;
  const stored = localStorage.getItem(SESSION_STORAGE_KEY);
  if (stored && stored.includes(`:${hostname}:`)) {
    // Preserve UUID on login — flip ANON → AUTH in place
    if (authType === "AUTH" && stored.startsWith("SID:ANON:")) {
      return stored.replace("SID:ANON:", "SID:AUTH:");
    }
    return stored;
  }
  const uuid = crypto.randomUUID();
  const sessionId = `SID:${authType}:${hostname}:${uuid}`;
  localStorage.setItem(SESSION_STORAGE_KEY, sessionId);
  return sessionId;
}
```

### Partner scoping: header and optional query

Send `X-Partner-Id: {PARTNER_ID}` on partner-scoped storefront requests. You may also append `?partner={PARTNER_ID}` to basket, add-product, checkout and payment-method calls; the header is sufficient for a fixed single-store site. Server resolution order: `?partner=` → `X-Partner-Id` → session `partner_id`.

For a fixed single-store site the header is still **not** sufficient on its own for product lists: always include `?partner=` on `/products/` and `/ranges/` calls (see [Store scope](#store-scope-x-partner-id-header)).

### Token refresh on 401

Register an HTTP interceptor (401 → refresh OIDC token, retry once):

1. On `401`, exchange `refresh_token` at `{OIDC_ISS}/token/` (`grant_type=refresh_token`).
2. Retry the failed request with the new `access_token`.
3. On refresh failure, clear auth and send the user to login.

If `start-session` or basket calls return a **realm** mismatch error, clear session and re-login (mobile logs out automatically).

### Bootstrap sequence (app start)

```javascript
// 1. Create client with base URL and X-Partner-Id
// 2. Load or create Session-Id (ANON)
// 3. If stored access_token exists, set Authorization + AUTH Session-Id
// 4. If logged in: GET /auth/api/user/ and/or GET /shop/api/start-session/
// 5. Load cached delivery address from local storage (optional)
```

**Client behavior:** call `GET /shop/api/start-session/` after login with the same session UUID; retain the returned `basket_id` and `baskets` list if your account UI needs them.

## 2. Authentication

Fikashop is an **OAuth2 resource server**. It validates `Authorization: Bearer` tokens via introspection at `{OIDC_ISS}/introspect/`. User sign-up, phone verification, and passwordless login happen on the **FikaChu IdP** (`https://oidc.fikachu.com`).

### 2.1 OpenID discovery

**Request**

```http
GET /.well-known/openid-configuration HTTP/1.1
Host: oidc.fikachu.com
```

**Response** (excerpt)

```json
HTTP/1.1 200 OK
{
  "issuer": "https://oidc.fikachu.com",
  "authorization_endpoint": "https://oidc.fikachu.com/authorize/",
  "token_endpoint": "https://oidc.fikachu.com/token/",
  "userinfo_endpoint": "https://oidc.fikachu.com/userinfo/",
  "introspection_endpoint": "https://oidc.fikachu.com/introspect/"
}
```

### 2.2 Authorize (browser redirect)

Send the user to the authorization endpoint with **Authorization Code + PKCE** (`S256`).

**Example authorize URL** (query parameters illustrated):

```
https://oidc.fikachu.com/authorize/
  ?client_id=YOUR_CLIENT_ID
  &redirect_uri=https%3A%2F%2Fyour-store.com%2Fauth
  &response_type=code
  &scope=openid+profile+email+phone+offline_access
  &state=RANDOM_STATE
  &code_challenge=BASE64URL_SHA256_VERIFIER
  &code_challenge_method=S256
  &login_with=phone
  &auth_flow=passwordless
```

Onboarding (phone entry, OTP) is rendered by the IdP, not your storefront calling Fikashop.

### 2.3 Authentication matrix

Use this table when wiring headers. “Bearer required” means a valid `Authorization: Bearer {ACCESS_TOKEN}` unless your deployment allows anonymous access for that route.


| Endpoint group                                  | `Session-Id` | Bearer       | Notes                                                                                                |
| ----------------------------------------------- | ------------ | ------------ | ---------------------------------------------------------------------------------------------------- |
| Catalog, basket (browse, add, update)           | **Required** | Optional     | Anonymous browsing and cart OK                                                                       |
| `GET /shop/api/start-session/`                  | `AUTH`       | **Required** | Merges anonymous basket into user                                                                    |
| `GET /auth/api/user/`                           | Recommended  | **Required** | Profile for account UI (mobile uses this)                                                            |
| Saved addresses, order **list**                 | `AUTH`       | **Required** | Object permissions on orders                                                                         |
| `GET /shop/api/orders/{id}/` (guest)            | Placing session **or** `X-Order-Token` | Optional | Guest continuation after anonymous checkout (`guest_access_token`) |
| `POST /shop/api/checkout/`                      | **Required** | Optional*    | *Guest checkout when the store enables `storefront.allow_anonymous_checkout` and the deployment permits guest checkout (see [§9](#9-checkout)) |
| `POST {API_BASE}/payments/process/{reference}/` | Optional     | Often sent   | Endpoint allows unauthenticated POST; send Bearer and `X-Partner-Id` if your client already has them |


### 2.4 Session lifecycle

1. **On first visit** — generate UUID v4; set `Session-Id: SID:ANON:{api_hostname}:{uuid}` on all shop calls; persist locally.
2. **After OIDC login** — keep the **same UUID**. Call `GET /shop/api/start-session/` with Bearer; the session header can still show `ANON` on that request. Then use `SID:AUTH:…` for subsequent signed-in requests.
3. **Call** `GET /shop/api/start-session/` with Bearer + the same session header so the anonymous basket merges into the user basket.
4. **Do not** rotate the UUID on login (you would lose the guest basket). Rotate only when the user clears site data or you start a new device session.

Optional profile refresh: `GET {API_BASE}/auth/api/user/` with Bearer (and `Session-Id` if your client sends it). `start-session` returns `{ user, basket_id, baskets }`; `baskets` contains the user's open partner baskets.

### 2.5 Exchange authorization code for tokens

**Request**

```http
POST /token/ HTTP/1.1
Host: oidc.fikachu.com
Content-Type: application/x-www-form-urlencoded

grant_type=authorization_code
&code=AUTH_CODE_FROM_CALLBACK
&redirect_uri=https%3A%2F%2Fyour-store.com%2Fauth
&client_id=YOUR_CLIENT_ID
&code_verifier=PKCE_VERIFIER_PLAINTEXT
```

**Response**

```json
HTTP/1.1 200 OK
{
  "access_token": "eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9...",
  "token_type": "Bearer",
  "expires_in": 3600,
  "refresh_token": "def50200...",
  "scope": "openid profile email phone offline_access"
}
```

**curl**

```bash
curl -sS -X POST "https://oidc.fikachu.com/token/" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  --data-urlencode "grant_type=authorization_code" \
  --data-urlencode "code=AUTH_CODE_FROM_CALLBACK" \
  --data-urlencode "redirect_uri=https://your-store.com/auth" \
  --data-urlencode "client_id=YOUR_CLIENT_ID" \
  --data-urlencode "code_verifier=PKCE_VERIFIER_PLAINTEXT"
```

**JavaScript**

```javascript
const body = new URLSearchParams({
  grant_type: "authorization_code",
  code: authCode,
  redirect_uri: "https://your-store.com/auth",
  client_id: process.env.OIDC_CLIENT_ID,
  code_verifier: pkceVerifier,
});

const tokenRes = await fetch("https://oidc.fikachu.com/token/", {
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body,
});
const tokens = await tokenRes.json();
const accessToken = tokens.access_token;
```

### 2.6 Refresh access token

When `expires_in` is near expiry, exchange the refresh token (requires `offline_access` in authorize scope).

**Request**

```http
POST /token/ HTTP/1.1
Host: oidc.fikachu.com
Content-Type: application/x-www-form-urlencoded

grant_type=refresh_token
&refresh_token=def50200...
&client_id=YOUR_CLIENT_ID
```

**Response** — same shape as §2.5 (`access_token`, optional rotated `refresh_token`, `expires_in`).

### 2.7 Userinfo (optional)

**Request**

```http
GET /userinfo/ HTTP/1.1
Host: oidc.fikachu.com
Authorization: Bearer {ACCESS_TOKEN}
```

**Response**

```json
HTTP/1.1 200 OK
{
  "sub": "oidc-sub-abc123",
  "email": "customer@example.com",
  "given_name": "Asha",
  "family_name": "Mwangi",
  "phone_number": "+255712345678"
}
```

### 2.8 Start Fikashop session (merge basket)

After login, switch `Session-Id` to `AUTH` and call start-session so anonymous basket lines merge into the user account.

**Request**

```http
GET /shop/api/start-session/ HTTP/1.1
Host: api.fikashop.app
X-Partner-Id: {PARTNER_ID}
Authorization: Bearer {ACCESS_TOKEN}
Session-Id: SID:AUTH:api.fikashop.app:550e8400-e29b-41d4-a716-446655440000
Accept: application/json
```

**Response**

```json
HTTP/1.1 200 OK
{
  "user": {
    "id": 42,
    "username": "oidc-sub-abc123",
    "email": "customer@example.com",
    "first_name": "Asha",
    "last_name": "Mwangi",
    "phone": "+255712345678",
    "is_phone_verified": true
  },
  "basket_id": 17
}
```

**curl**

```bash
export API_BASE="https://api.fikashop.app"
export ACCESS_TOKEN="eyJhbGciOi..."
export SESSION_ID="SID:AUTH:api.fikashop.app:550e8400-e29b-41d4-a716-446655440000"

curl -sS "${API_BASE}/shop/api/start-session/" \
  -H "X-Partner-Id: ${PARTNER_ID}" \
  -H "Authorization: Bearer ${ACCESS_TOKEN}" \
  -H "Session-Id: ${SESSION_ID}"
```

**JavaScript**

```javascript
const res = await fetch(`${API_BASE}/shop/api/start-session/`, {
  headers: {
    "X-Partner-Id": PARTNER_ID,
    Authorization: `Bearer ${accessToken}`,
    "Session-Id": sessionId,
    Accept: "application/json",
  },
});
const { user, basket_id } = await res.json();
```

If the user is not authenticated:

```json
HTTP/1.1 401 Unauthorized
{
  "detail": "Not logged in"
}
```

### 2.9 Guest or signed-in checkout

Guest checkout is **per shop**. Read `storefront.allow_anonymous_checkout` on your store profile — `GET /shop/api/partners/{PARTNER_ID}/` → `storefront.allow_anonymous_checkout` — and cache it at bootstrap. (It is not present on the categories, basket or checkout responses.) When that flag is true, submit `POST /checkout/` without OIDC and continue to payment/order confirmation using `guest_access_token` plus the placing `Session-Id`. Wallet and digital downloads still require login.

When `storefront.allow_anonymous_checkout` is false (or the API returns 406 anonymous-not-allowed), keep the OIDC gate:

1. User completes the checkout form (shipping method, payment method, contact fields).
2. On submit, redirect to OIDC authorize (do **not** call `POST /checkout/` yet).
3. Preserve form state in the return URL query string, e.g. `/checkout?is_preview=true&full_name=Asha+Mwangi&phone_number=%2B255712345678&notes=Gate+B`.
4. After authorization code exchange, call `GET /shop/api/start-session/` with Bearer (same `Session-Id` UUID; mobile then sets `SID:AUTH:…`).
5. Navigate back to `/checkout?is_preview=true&…` with fields prefilled.
6. On authenticated submit, call `POST /shop/api/checkout/`.

**Client behavior:** if `storefront.allow_anonymous_checkout` is true, POST checkout as a guest; persist `guest_access_token` and send `X-Order-Token` on `GET /orders/{id}/` and payment-states. Otherwise redirect to OIDC before checkout submit.

---

## 3. Partner store homepage

Use the `{PARTNER_ID}` supplied when your store was set up on FikaChu. There is no separate “partner integration” or onboarding API for third-party storefronts.

**Client behavior:** load categories on partner home mount; gate checkout on `partner.is_open` and `min_order_amount`.

### 3.1 Storefront rules (partner fields)

Use partner profile fields to drive UX before checkout:


| Field                | Use in your storefront                                            |
| -------------------- | ----------------------------------------------------------------- |
| `is_open`            | Disable “order now” when false; show `opening_hours` when present |
| `min_order_amount`   | Compare to basket `total_incl_tax`; block checkout below minimum  |
| `allow_shipping`     | Expect delivery methods only when true                            |
| `allow_store_pickup` | Pickup / `pick-up` shipping codes when true                       |
| `allow_dine_in`      | Dine-in shipping method when configured                           |
| `storefront.allow_anonymous_checkout` | Guest `POST /checkout/` allowed for this store (see [§2.9](#29-guest-or-signed-in-checkout)); read it at bootstrap, not per checkout |

All fields in this table come from `GET /shop/api/partners/{PARTNER_ID}/` ([§3.3](#33-partner-detail-store-profile)) — **not** from the categories endpoint in [§3.2](#32-store-homepage-profile--menu-categories-two-calls).


Some deployments quote shipping using coordinates on the address (`location` on `shipping_address` in order responses). Pass the same address shape to `POST /shop/api/basket/shipping-methods/`; geo-specific delivery integrations are deployment-dependent.

### 3.2 Store homepage: profile + menu categories (two calls)

The store landing page needs **two** calls. There is no combined payload:

1. **Store profile and gating fields** — `GET /shop/api/partners/{PARTNER_ID}/` ([§3.3](#33-partner-detail-store-profile)): `name`, `logo`, `is_open`, `opening_hours`, `min_order_amount`, `allow_shipping`, `allow_store_pickup`, `allow_dine_in`, `primary_address`, and the `storefront` flags object (`allow_anonymous_checkout`, …). Gate “order now” UI on `is_open` / opening hours and block checkout below `min_order_amount` from **this** payload.
2. **Menu categories** — `GET /shop/api/partners/{PARTNER_ID}/categories/` (below): only the categories that have stock for this partner, with ancestors included. It returns a **paginated envelope of categories only** — no partner object, no `is_open`, no `min_order_amount`, no `opening_hours`, no `storefront`.

**Request (menu)**

```http
GET /shop/api/partners/{PARTNER_ID}/categories/ HTTP/1.1
Host: api.fikashop.app
X-Partner-Id: {PARTNER_ID}
Session-Id: SID:ANON:api.fikashop.app:550e8400-e29b-41d4-a716-446655440000
Accept: application/json
```

`{PARTNER_ID}` in the path accepts the numeric ID or the store `code`.

**Response (menu)** — paginated categories; each root category nests its partner-stocked `children`:

```json
HTTP/1.1 200 OK
{
  "page": 1,
  "is_paginated": true,
  "next": null,
  "previous": null,
  "count": 2,
  "total_pages": 1,
  "results": [
    {
      "id": 10,
      "name": "Mains",
      "slug": "mains",
      "breadcrumbs": "mains",
      "children": [
        { "id": 11, "name": "Burgers", "slug": "burgers", "breadcrumbs": "mains/burgers", "children": [] }
      ]
    },
    { "id": 20, "name": "Drinks", "slug": "drinks", "breadcrumbs": "drinks", "children": [] }
  ]
}
```

Categories with no stock for this partner are omitted entirely. If the envelope is empty (`count: 0`), the store has no stocked menu yet — show an empty-state, do not fall back to the global category list.

### 3.3 Partner detail (store profile)

Store profile and gating fields. This is the call to make at bootstrap and cache — it is **not** optional if you gate checkout or decide guest-vs-signed-in flow ([§3.1](#31-storefront-rules-partner-fields), [§2.9](#29-guest-or-signed-in-checkout)):

```http
GET /shop/api/partners/{PARTNER_ID}/ HTTP/1.1
Host: api.fikashop.app
X-Partner-Id: {PARTNER_ID}
Accept: application/json
```

```json
HTTP/1.1 200 OK
{
    "id": 1,
    "wallet_id": "809a3e2f-5c3e-4896-8d14-d3d1ff73fa7d",
    "url": "https://api.fikashop.app/shop/api/partners/1/",
    "code": "demo-kitchen",
    "name": "Demo Kitchen",
    "email": "",
    "phone_number": "",
    "bio": "",
    "description": "Choma (BBQ) | Makange | Grilled & Fried Chicken | Seafood | Sides (Rice, Chips & Plantains - Ndizi)",
    "logo": null,
    "cover_photo": null,
    "min_order_amount": 1.0,
    "is_active": true,
    "is_featured": false,
    "is_open": false,
    "social_links": [],
    "allow_shipping": true,
    "allow_store_pickup": true,
    "allow_dine_in": false,
    "allow_flexible_delivery": true,
    "opening_hours": [
        {
            "id": 15,
            "weekday": 1,
            "is_open": true,
            "weekday_name": "Monday",
            "start": "11:00:00",
            "end": "23:30:59",
            "partner": 1
        },
        {
            "id": 16,
            "weekday": 2,
            "is_open": true,
            "weekday_name": "Tuesday",
            "start": "11:00:00",
            "end": "23:30:59",
            "partner": 1
        },
        {
            "id": 17,
            "weekday": 3,
            "is_open": true,
            "weekday_name": "Wednesday",
            "start": "11:00:00",
            "end": "23:30:59",
            "partner": 1
        },
        {
            "id": 18,
            "weekday": 4,
            "is_open": true,
            "weekday_name": "Thursday",
            "start": "11:00:00",
            "end": "23:30:59",
            "partner": 1
        },
        {
            "id": 19,
            "weekday": 5,
            "is_open": true,
            "weekday_name": "Friday",
            "start": "11:00:00",
            "end": "23:30:59",
            "partner": 1
        },
        {
            "id": 20,
            "weekday": 6,
            "is_open": true,
            "weekday_name": "Saturday",
            "start": "11:00:00",
            "end": "23:30:59",
            "partner": 1
        },
        {
            "id": 21,
            "weekday": 7,
            "is_open": true,
            "weekday_name": "Sunday",
            "start": "11:00:00",
            "end": "23:30:59",
            "partner": 1
        }
    ],
    "primary_address": {
        "id": 2,
        "first_name": "",
        "last_name": "",
        "phone_number": "",
        "line1": "Bay Bistro",
        "line2": "",
        "state": "Dar es Salaam",
        "postcode": "",
        "country": "TZ",
        "formatted_address": "Bay Bistro, Dar es Salaam, TZ",
        "location": {
            "type": "Point",
            "coordinates": [
                39.271232877673825,
                -6.77731500547664
            ]
        },
        "url": "https://api.fikashop.app/shop/api/admin/partner-addresses/2/",
        "is_default": true
    }
}
```

---

## 4. Browsing the menu

Include `X-Partner-Id: {PARTNER_ID}` on every catalog request.

### 4.1 Categories

**Request**

```http
GET /shop/api/categories/ HTTP/1.1
Host: api.fikashop.app
X-Partner-Id: {PARTNER_ID}
Accept: application/json
```

**Response**

```json
HTTP/1.1 200 OK
{
  "page": 1,
  "count": 2,
  "total_pages": 1,
  "results": [
    {
      "id": 10,
      "name": "Mains",
      "slug": "mains",
      "breadcrumbs": "mains",
      "children": [
        {
          "id": 11,
          "name": "Burgers",
          "slug": "burgers",
          "breadcrumbs": "mains/burgers",
          "children": []
        }
      ]
    }
  ]
}
```

Nested paths: `GET /shop/api/categories/mains/burgers/` (with `X-Partner-Id` header)

### 4.2 Product list

**Request**

```http
GET /shop/api/products/?structure=standalone&is_public=true&partner={PARTNER_ID}&search=burger HTTP/1.1
Host: api.fikashop.app
X-Partner-Id: {PARTNER_ID}
Accept: application/json
```

For a public menu, send `is_public=true` and `partner={PARTNER_ID}` on product lists. The `X-Partner-Id` header alone does **not** filter `/products/` — without `?partner=` the list contains every store's products.

To list products in a public **collection**, add `range={id-or-slug}` (requires partner scope). See [§4.4](#44-product-groups-ranges).

**Response**

```json
HTTP/1.1 200 OK
{
  "page": 1,
  "count": 1,
  "total_pages": 1,
  "results": [
    {
      "id": 42,
      "url": "https://api.fikashop.app/shop/api/products/42/",
      "title": "Classic Burger",
      "slug": "classic-burger",
      "upc": "BURGER-001",
      "description": "Beef patty, lettuce, tomato",
      "is_public": true,
      "product_class": "food",
      "categories": ["Mains > Burgers"],
      "images": [
        {
          "id": 5,
          "original": "https://api.fikashop.app/media/products/burger.jpg",
          "caption": ""
        }
      ],
      "stockrecords": [
        {
          "id": 101,
          "price": 12000.00,
          "price_currency": "TZS",
          "num_in_stock": 50,
          "partner": 1
        }
      ]
    }
  ]
}
```

### 4.3 Product detail

**Request**

```http
GET /shop/api/products/classic-burger/ HTTP/1.1
Host: api.fikashop.app
X-Partner-Id: {PARTNER_ID}
Session-Id: SID:ANON:api.fikashop.app:550e8400-e29b-41d4-a716-446655440000
Accept: application/json
```

Lookup by numeric `id`, `slug`, or `upc`.

**Response** (excerpt — includes modifier groups on stockrecords)

```json
HTTP/1.1 200 OK
{
  "id": 42,
  "title": "Classic Burger",
  "slug": "classic-burger",
  "description": "Beef patty, lettuce, tomato",
  "options": [
    {
      "id": 1,
      "url": "https://api.fikashop.app/shop/api/options/special-instructions/",
      "code": "special-instructions",
      "name": "Special instructions",
      "type": "text",
      "required": false
    }
  ],
  "stockrecords": [
    {
      "id": 101,
      "price": 12000.00,
      "price_currency": "TZS",
      "num_in_stock": 50,
      "partner": 1,
      "modifier_groups": [
        {
          "id": 3,
          "code": "extras",
          "name": "Extras",
          "help_text": "Choose add-ons",
          "min_permitted": 0,
          "max_permitted": 3,
          "modifier_options": [
            {
              "id": 18081,
              "title": "Extra cheese",
              "price": 1500.00,
              "price_currency": "TZS",
              "min_quantity": 0,
              "max_quantity": 2,
              "default_quantity": 0,
              "stockrecord_id": 205
            },
            {
              "id": 18082,
              "title": "Bacon",
              "price": 2000.00,
              "price_currency": "TZS",
              "min_quantity": 0,
              "max_quantity": 1,
              "default_quantity": 0,
              "stockrecord_id": 206
            }
          ]
        },
        {
          "id": 4,
          "code": "cooking",
          "name": "Cooking preference",
          "min_permitted": 1,
          "max_permitted": 1,
          "modifier_options": [
            {
              "id": 18144,
              "title": "Medium",
              "price": 0.00,
              "min_quantity": 1,
              "max_quantity": 1,
              "default_quantity": 1
            }
          ]
        }
      ]
    }
  ]
}
```

### 4.4 Product groups (ranges)

Merchants curate **product collections** in the partner's store-management tools for promotions and optional storefront shelves. When a collection is marked public (`is_public`), storefront clients can browse it.

**Management** (partner staff only — not for customer apps):

- `GET/POST/PATCH/DELETE /shop/api/admin/ranges/`
- Pin / exclude products: `/shop/api/admin/ranges/{id}/products/` and `…/excluded-products/`
- Gallery: `/shop/api/admin/range-images/`

**Browse** (customer / whitelabel storefront):

```http
GET /shop/api/ranges/?partner={PARTNER_ID} HTTP/1.1
Host: api.fikashop.app
X-Partner-Id: {PARTNER_ID}
Accept: application/json
```

Requires partner scope (`?partner=`, `X-Partner-Id`, or session). Returns only that partner’s **public** merchant ranges (not private promotion groups, not other partners).

```json
HTTP/1.1 200 OK
{
  "count": 1,
  "results": [
    {
      "id": 7,
      "name": "Lunch specials",
      "slug": "lunch-specials",
      "description": "Weekday lunch picks",
      "images": [
        {
          "id": 1,
          "original": "https://api.fikashop.app/media/images/ranges/shelf.jpg",
          "caption": "",
          "display_order": 0
        }
      ],
      "product_count": 12
    }
  ]
}
```

Detail: `GET /shop/api/ranges/{id}/?partner={PARTNER_ID}` (same shape; 404 if private or wrong partner).

Membership follows the collection's configured products, category/class rules and exclusions, and is limited to products available from the selected partner:

```http
GET /shop/api/products/?partner={PARTNER_ID}&range=7&is_public=true HTTP/1.1
Host: api.fikashop.app
X-Partner-Id: {PARTNER_ID}
Accept: application/json
```

`range` accepts the group’s numeric `id` or `slug`. Without partner scope, the filter returns an empty list.

---

## 5. Add to cart: options and modifier groups

`POST /shop/api/basket/add-product/` accepts a product reference, optional **product options** (configured text fields), and optional **modifier groups** (priced add-ons on the stockrecord).

### When to use which


| Mechanism         | On product detail                             | Purpose                                                                            |
| ----------------- | --------------------------------------------- | ---------------------------------------------------------------------------------- |
| `options`         | Top-level `options[]` | Free-text or configured fields (e.g. engraving, special instructions, domain name) |
| `modifier_groups` | Under each `stockrecords[]` entry             | Priced add-ons (extras, sides, cooking preference with surcharge)                  |


### Canonical payload

```json
{
  "id": 42,
  "quantity": 1,
  "options": [
    { "option": "special-instructions", "value": "No onions" }
  ],
  "modifier_groups": {
    "3": [{ "id": 18081, "quantity": 1 }],
    "4": [{ "id": 18144, "quantity": 1 }]
  }
}
```


| Field             | Rules                                                                                                                                                      |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`              | **Required**; numeric id, slug, or UPC.                                                                                                                                 |
| `options`         | Optional. Each item: `option` = option **code** or numeric **id**; `value` = string stored on the line.                                                                  |
| `modifier_groups` | Optional. Keys = modifier group **id**; values = arrays of `{ "id": <modifier_option_product_id>, "quantity": n }`.                                        |


Modifier UI fields (on `stockrecords[].modifier_groups`):


| Field                                              | Use                                                               |
| -------------------------------------------------- | ----------------------------------------------------------------- |
| `min_permitted` / `max_permitted`                  | How many distinct options the customer must/can pick in the group |
| `modifier_options[].min_quantity` / `max_quantity` | Per-option quantity limits                                        |
| `modifier_options[].price`                         | Extra charge (may be `0.00`)                                      |


---

## 6. Cart management

**Client behavior:** `addToBasket`, `fetchBasket`, `updateBasketLine`, `removeFromBasket` on `BasketStore`.

### 6.1 Get current basket

**Request**

```http
GET /shop/api/basket/ HTTP/1.1
Host: api.fikashop.app
X-Partner-Id: {PARTNER_ID}
Session-Id: SID:ANON:api.fikashop.app:550e8400-e29b-41d4-a716-446655440000
Accept: application/json
```

**Response** (empty)

```json
HTTP/1.1 200 OK
{
  "id": 17,
  "owner": null,
  "status": "Open",
  "lines": [],
  "url": "https://api.fikashop.app/shop/api/baskets/17/",
  "total_excl_tax": 0.00,
  "total_incl_tax": 0.00,
  "total_incl_tax_excl_discounts": "0.00",
  "total_excl_tax_excl_discounts": "0.00",
  "currency": "TZS",
  "voucher_discounts": [],
  "offer_discounts": []
}
```

Optional query parameters for basket refreshes when totals should include shipping and payment surcharges:

```http
GET /shop/api/basket/?partner={PARTNER_ID}&payment_method_code=mpesa&shipping_method_code=standard HTTP/1.1
Host: api.fikashop.app
X-Partner-Id: {PARTNER_ID}
Session-Id: SID:ANON:api.fikashop.app:550e8400-e29b-41d4-a716-446655440000
Accept: application/json
```

**Client behavior:** cache basket GETs for ~20 seconds unless `{ force: true }` after a mutation.

### 6.2 Add product

See [§5](#5-add-to-cart-options-and-modifier-groups) for field rules. Example with both options and modifiers:

**Request**

```http
POST /shop/api/basket/add-product/ HTTP/1.1
Host: api.fikashop.app
X-Partner-Id: {PARTNER_ID}
Session-Id: SID:ANON:api.fikashop.app:550e8400-e29b-41d4-a716-446655440000
Content-Type: application/json

{
  "id": 42,
  "quantity": 1,
  "options": [
    { "option": "special-instructions", "value": "No onions" }
  ],
  "modifier_groups": {
    "3": [{ "id": 18081, "quantity": 1 }],
    "4": [{ "id": 18144, "quantity": 1 }]
  }
}
```

**Response**

```json
HTTP/1.1 200 OK
{
  "id": 17,
  "status": "Open",
  "lines": [
    {
      "url": "https://api.fikashop.app/shop/api/baskets/17/lines/88/",
      "product": {
        "id": 42,
        "title": "Classic Burger"
      },
      "quantity": 1,
      "price_currency": "TZS",
      "price_excl_tax": 13500.00,
      "price_incl_tax": 13500.00,
      "stockrecord": {
        "id": 101,
        "price": 12000.00
      }
    }
  ],
  "total_incl_tax": 13500.00,
  "currency": "TZS"
}
```

**curl**

```bash
curl -sS -X POST "${API_BASE}/shop/api/basket/add-product/" \
  -H "X-Partner-Id: ${PARTNER_ID}" \
  -H "Content-Type: application/json" \
  -H "Session-Id: ${SESSION_ID}" \
  -d '{
    "id": 42,
    "quantity": 1,
    "options": [{ "option": "special-instructions", "value": "No onions" }],
    "modifier_groups": {
      "3": [{ "id": 18081, "quantity": 1 }],
      "4": [{ "id": 18144, "quantity": 1 }]
    }
  }'
```

**Client behavior:** POST `/basket/add-product/` with product `id` (numeric id, slug, or UPC) and selected options.

**Failure** (out of stock or validation)

Validation errors return `406` with either a string or object in `reason` (see [§12](#12-error-reference)).

```json
HTTP/1.1 406 Not Acceptable
{
  "reason": "a maximum of 50 can be bought"
}
```

### 6.3 Update line quantity

**Request**

```http
PATCH /shop/api/baskets/17/lines/88/ HTTP/1.1
Host: api.fikashop.app
X-Partner-Id: {PARTNER_ID}
Session-Id: SID:ANON:api.fikashop.app:550e8400-e29b-41d4-a716-446655440000
Content-Type: application/json

{
  "quantity": 2
}
```

**Response** — full basket object (same shape as `GET /shop/api/basket/`).

### 6.4 Remove line

**Request**

```http
DELETE /shop/api/baskets/17/lines/88/ HTTP/1.1
Host: api.fikashop.app
X-Partner-Id: {PARTNER_ID}
Session-Id: SID:ANON:api.fikashop.app:550e8400-e29b-41d4-a716-446655440000
```

**Response**

```http
HTTP/1.1 204 No Content
```

### 6.5 Add voucher (promo code)

Apply a **partner-scoped** promo code to the session basket. Merchants create codes in admin (`/shop/api/admin/vouchers/`); storefronts only apply them here.

**Request**

```http
POST /shop/api/basket/add-voucher/ HTTP/1.1
Host: api.fikashop.app
X-Partner-Id: {PARTNER_ID}
Session-Id: SID:ANON:api.fikashop.app:550e8400-e29b-41d4-a716-446655440000
Content-Type: application/json

{
  "vouchercode": "WELCOME10"
}
```

`vouchercode` is required. The API uppercases it and resolves the voucher for the current partner (`X-Partner-Id` / `?partner=` / basket partner). Missing partner context fails validation.

**Success (`200`)** — voucher JSON (not the basket). Typical fields include `id`, `name`, `code`, `start_datetime`, `end_datetime` (see OpenAPI `Voucher`). Then refresh the basket to show discounts:

```http
GET /shop/api/basket/?partner={PARTNER_ID} HTTP/1.1
Host: api.fikashop.app
X-Partner-Id: {PARTNER_ID}
Session-Id: SID:ANON:api.fikashop.app:550e8400-e29b-41d4-a716-446655440000
Accept: application/json
```

Basket totals update; `voucher_discounts` lists applied discounts, e.g. `{ "name": "…", "amount": 1000.00, "voucher": { … } }`.

**Failure (`406`)** — examples:

```json
{ "non_field_errors": ["Voucher code unknown"] }
```

```json
{ "non_field_errors": ["The 'WELCOME10' voucher has expired"] }
```

```json
{ "reason": "Your basket does not qualify for a voucher discount" }
```

(The last case means the code was valid but offered no discount for the current lines — the API removes it from the basket.)

**Client behavior:** POST `/basket/add-voucher/` → on success `GET /basket/` and render `voucher_discounts` + discounted totals on cart/checkout.

Remove an applied promo code with `DELETE /shop/api/basket/vouchers/{code}/`. The response is the updated basket; removing a code that is not currently applied is safe and returns the current basket.

### 6.6 Per-partner Open baskets

#### Product direction

FikaShop uses an **Instacart-style** multi-store cart model (not Amazon/Shopify unified multi-seller carts):

| Rule | Behavior |
|------|----------|
| Cart units | **One Open basket per partner** per shopper (anon session or user) |
| Session | Same `Session-Id` across shops |
| Scope | `X-Partner-Id` / `?partner=` selects which Open basket |
| Checkout | One `POST /checkout/` → one order → **one partner**; other Open carts stay Open |
| Switch shops | Do **not** clear other shops’ carts |

**Client UX:** always label cart/checkout with the **current shop name**. Optional marketplace enhancement: “You have carts at N shops” (badge). Branded single-shop storefronts only need a fixed `{PARTNER_ID}`.

#### API behavior

`GET`/`POST` basket routes with `X-Partner-Id: {PARTNER_ID}` (or `?partner=`) read/write that partner’s basket. Send partner scope on every storefront cart and checkout request; missing scope may be rejected with **400**.

| Status | Meaning |
|--------|---------|
| **406** | Product not available / not stocked for the **current** partner (strategy) |
| **409** | Basket is already scoped to partner A but the line’s stockrecord is partner B (`BasketPartnerMismatch`) — clear **that** partner’s basket only if recovering |

When updating or deleting lines, append `?partner={PARTNER_ID}` to the line URL (mobile: `urlAddPartnerId`).

---

## 7. Shipping address & methods

Authenticated users can save addresses. Country on addresses and checkout uses **ISO 3166-1 alpha-2** (e.g. `TZ`), not a URL.

### 7.1 List saved addresses

**Request**

```http
GET /shop/api/user-addresses/ HTTP/1.1
Host: api.fikashop.app
X-Partner-Id: {PARTNER_ID}
Authorization: Bearer {ACCESS_TOKEN}
Session-Id: SID:AUTH:api.fikashop.app:550e8400-e29b-41d4-a716-446655440000
Accept: application/json
```

**Response**

```json
HTTP/1.1 200 OK
{
  "page": 1,
  "count": 1,
  "results": [
    {
      "id": 5,
      "first_name": "Asha",
      "last_name": "Mwangi",
      "line1": "Plot 12, Oysterbay",
      "line2": "",
      "line3": "",
      "line4": "Dar es Salaam",
      "state": "Dar es Salaam",
      "postcode": "14111",
      "country": "TZ",
      "phone_number": "+255712345678",
      "notes": "Gate B",
      "is_default_for_shipping": true
    }
  ]
}
```

### 7.2 Create address

**Request**

```http
POST /shop/api/user-addresses/ HTTP/1.1
Host: api.fikashop.app
X-Partner-Id: {PARTNER_ID}
Authorization: Bearer {ACCESS_TOKEN}
Content-Type: application/json

{
  "first_name": "Asha",
  "last_name": "Mwangi",
  "line1": "Plot 12, Oysterbay",
  "line4": "Dar es Salaam",
  "state": "Dar es Salaam",
  "postcode": "14111",
  "country": "TZ",
  "phone_number": "+255712345678",
  "notes": "Gate B"
}
```

**Response**

```json
HTTP/1.1 201 Created
{
  "id": 6,
  "first_name": "Asha",
  "last_name": "Mwangi",
  "line1": "Plot 12, Oysterbay",
  "country": "TZ",
  "phone_number": "+255712345678"
}
```

### 7.3 Shipping methods for basket

> **Quote expiry:** each shipping method may carry `expires_at` — Unix epoch **seconds** as a JSON number (e.g. `1798761600.0`), unlike the ISO-8601 `download_expires_at` used for digital assets. Treat it as “re-quote after this instant”: if `expires_at` is in the past (allow a few seconds of clock skew), discard the quote and call `POST /basket/shipping-methods/` again before checkout. `null` means the quote does not expire.

Use **POST** with a draft shipping address (same shape as checkout) so quotes reflect the shopper's location.

**Request**

```http
POST /shop/api/basket/shipping-methods/ HTTP/1.1
Host: api.fikashop.app
X-Partner-Id: {PARTNER_ID}
Session-Id: SID:ANON:api.fikashop.app:550e8400-e29b-41d4-a716-446655440000
Content-Type: application/json

{
  "country": "TZ",
  "line1": "Plot 12, Oysterbay",
  "line4": "Dar es Salaam",
  "state": "Dar es Salaam",
  "postcode": "14111",
  "phone_number": "+255712345678",
  "location": {
    "type": "Point",
    "coordinates": [39.2712, -6.7773]
  }
}
```

Include `location` with `[longitude, latitude]` for geo-based delivery quotes ([§7.5](#75-full-shipping_address-at-checkout)). Omit `location` only when pickup/digital flows do not need distance-based pricing.

**Response** (shape depends on partner configuration; fulfilment fields are
optional and absent on legacy single-address quotes — see [§7.8](#78-fulfilment-warehouse-and-overflow-warnings))

```json
HTTP/1.1 200 OK
[
  {
    "code": "FikaChu|economy|cash",
    "name": "FikaChu delivery",
    "description": "Fast and sustainable deliveries using ZEV",
    "price": {
      "currency": "TZS",
      "excl_tax": "2000.00",
      "incl_tax": "2000.00"
    },
    "is_discounted": false,
    "kind": "courier",
    "fulfilment_address": {
      "id": 7,
      "line1": "Near WH",
      "city": "Dar es Salaam",
      "location": { "type": "Point", "coordinates": [39.219, -6.801] },
      "distance_km": 1.24,
      "is_default": false
    },
    "fulfilment_warning": null,
    "fulfilment_warning_detail": null
  },
  {
    "code": "SelfPickup",
    "name": "Self-service Pickup",
    "description": "You will pickup the goods at the store yourself",
    "price": {
      "currency": "TZS",
      "excl_tax": "0.00",
      "incl_tax": "0.00"
    },
    "is_discounted": false,
    "kind": "pickup",
    "fulfilment_address": {
      "id": 7,
      "line1": "Near WH",
      "city": "Dar es Salaam",
      "location": { "type": "Point", "coordinates": [39.219, -6.801] },
      "distance_km": 1.24,
      "is_default": false
    },
    "fulfilment_warning": null,
    "fulfilment_warning_detail": null
  }
]
```

Use the chosen method's `code` as `shipping_method_code` at checkout.

### 7.4 Delivery location collection

Saved addresses ([§7.1](#71-list-saved-addresses)) are optional. Collect the delivery location before requesting address-dependent shipping quotes:

1. User searches or uses GPS to pick a point on the map.
2. Reverse-geocode to `line1`, `line4`, `postcode`, and ISO-2 `country`.
3. Keep the chosen address in your application's state until checkout.
4. Ask the shopper to provide a delivery location if the selected method requires coordinates.

Only call `POST /basket/shipping-methods/` when latitude and longitude are available.

### 7.5 Full `shipping_address` at checkout

Include a GeoJSON `Point` for delivery quotes and driver routing. Coordinates are `**[longitude, latitude]**` (not lat/lng).

```json
{
  "country": "TZ",
  "first_name": "Asha",
  "last_name": "Mwangi",
  "line1": "Plot 12, Oysterbay",
  "line2": "",
  "line3": "",
  "line4": "Dar es Salaam",
  "postcode": "14111",
  "phone_number": "+255712345678",
  "location": {
    "type": "Point",
    "coordinates": [39.2712, -6.7773]
  },
  "notes": "Gate B"
}
```

**Client behavior:** format checkout `shipping_address` with ISO-2 country and `[longitude, latitude]` coordinates.

### 7.6 `user_address` at checkout

When the customer selects a saved address, pass its id so the API links the order to the address book entry. **`shipping_address` is optional** in that case — the API copies fields from the saved row when inline `shipping_address` is omitted.

**Minimal payload** (saved address already has country, lines, phone, `location`, etc.):

```json
{
  "basket": 17,
  "user_address": 5,
  "shipping_method_code": "standard",
  "payment": { "...": "..." }
}
```

**With checkout-time overrides** — send both; the saved row is the base and inline fields overlay it (e.g. updated `notes` or refreshed `location`):

```json
{
  "user_address": 5,
  "shipping_address": {
    "notes": "Gate B",
    "location": { "type": "Point", "coordinates": [39.2712, -6.7773] }
  }
}
```

Send `shipping_address` for a new or guest address. For a saved address, send `user_address` alone if it already contains the required delivery fields; send both to override saved fields such as notes or refreshed coordinates.

### 7.7 Shipping method defaults and delivery notes

- Use `shipping_method_code: "no-shipping-required"` for pickup-only or digital-only baskets when no delivery method applies.
- For baskets where `is_shipping_required` is `false`, both `shipping_method_code` and `shipping_address` are optional at checkout: an omitted, blank, or `null` method resolves to `no-shipping-required`, and a missing, `null`, empty, or partial address is ignored. A valid supplied address is still stored on the order.
- For baskets where `is_shipping_required` is `true`, send a `shipping_address` (or `user_address`); omitting both returns a `shipping_address` validation error.
- For delivery methods, offer driver instructions in `shipping_address.notes`; pickup and `no-shipping-required` flows may not need them.

### 7.8 Fulfilment warehouse and overflow warnings

Partners with several warehouses (branches) fulfil each order from **one** warehouse, chosen by stock availability plus distance to the customer. Every shipping-method quote may therefore carry:

| Field | Shape | Client behavior |
|-------|-------|-----------------|
| `fulfilment_address` | `{ id, line1, city, location{Point}, distance_km, is_default }` | Warehouse fulfilling the order. Show on courier methods ("Ships from …") and on `SelfPickup` as the pickup point, e.g. `"Near WH · 1.2 km"`. `distance_km` is warehouse→customer. |
| `fulfilment_warning` | Human string or `null` | **Warn-only — checkout proceeds.** Render under the selected method when present. |
| `fulfilment_warning_detail` | `{ code: "overflow", message, chosen_address_id, short_stockrecord_ids }` or `null` | Prefer `message` over `fulfilment_warning`; use `code` for branching, never for display copy. |

Rules for third-party clients:

1. All three fields are **optional** — absent on legacy single-address quotes. Treat them as nullable and never crash when missing.
2. When no single warehouse holds the whole basket, the API overflows the **whole order** to the next-closest warehouse with stock and sets the warning. Do **not** block checkout on it; there are no split shipments.
3. The warehouse is chosen at quote time and frozen at placement (it drives courier pickup and invoices). Re-quote if the basket changes.
4. `DineIn` stays pinned to the primary address; on `SelfPickup`, `fulfilment_address` is the warehouse where the shopper collects the goods.
5. Full machine-readable contract: the generated OpenAPI document (`openapi.yaml` in the API repository; the integrator skill pack pins a checked subset as `contracts/openapi-storefront.yaml`) and `POST /shop/api/basket/shipping-methods/`.

---

## 8. Payment methods

Partner-specific methods for the current basket (falls back to public **cash** when none configured).

**Request**

```http
GET /shop/api/checkout/payment-methods/available/ HTTP/1.1
Host: api.fikashop.app
X-Partner-Id: {PARTNER_ID}
Authorization: Bearer {ACCESS_TOKEN}
Session-Id: SID:AUTH:api.fikashop.app:550e8400-e29b-41d4-a716-446655440000
Accept: application/json
```

**Response**

```json
HTTP/1.1 200 OK
[
  {
    "code": "cash",
    "name": "Cash on delivery",
    "method_type": "cash",
    "description": "Pay when your order arrives",
    "image_url": null,
    "input_fields": []
  },
  {
    "code": "mpesa",
    "name": "M-Pesa",
    "method_type": "online-payments",
    "description": "Pay with Vodacom M-Pesa",
    "image_url": "https://api.fikashop.app/media/source_types/images/mpesa.png",
    "input_fields": [
      {
        "code": "msisdn",
        "label": "M-Pesa number",
        "type": "string",
        "is_required": true,
        "help_text": "255XXXXXXXXX",
        "default_value": null,
        "schema": {}
      }
    ]
  },
  {
    "code": "wallet",
    "name": "FikaChu Wallet",
    "method_type": "wallet",
    "description": "Pay from your wallet balance",
    "image_url": null,
    "input_fields": []
  }
]
```

**Provider codes** (`code` field) your deployment may expose: `cash`, `mpesa`, `selcom`, `safaricom`, `tigo_pesa`, `airtel_money`, `tips`, `snippe_mobile`, `snippe_card`, `clickpesa_mobile`, `clickpesa_card`, `wallet`.

Each method also has a `method_type` used as the **key** in the checkout `payment` object (see [§9](#9-checkout)) — typically `cash`, `online-payments`, or `wallet`. The gateway-specific `code` (e.g. `mpesa`) is sent as `variant` inside that block.

**Currency-aware methods (recommended default):** send `X-Currency` and the list contains only supporting methods; each row carries `supported_currencies` (per-partner config → method-type default → provider capability → platform `CURRENCIES`). Checkout rejects a method that doesn't support a non-base display currency. To discover support up front, call `GET /shop/api/checkout/payment-methods/currencies/` (same partner scoping, no header needed):

```json
{
  "partner": {"id": 1, "code": "demo-kitchen", "name": "Demo Kitchen"},
  "currencies": ["TZS", "USD"],
  "methods": [{"code": "mpesa", "name": "M-Pesa", "currencies": ["TZS", "USD"]}]
}
```

If partner context is not already set on the request, include it as a query parameter:

```http
GET /shop/api/checkout/payment-methods/available/?partner={PARTNER_ID} HTTP/1.1
```

### 8.1 Rendering `input_fields`

Build checkout and payment forms dynamically from each method's `input_fields[]`:


| Field         | Use                                                                                         |
| ------------- | ------------------------------------------------------------------------------------------- |
| `code`        | Form field name; key in `payment…input_fields` at checkout and in `POST /payments/process/` |
| `type`        | `string`, `password`, `boolean`, `checkbox`, etc.                                           |
| `is_required` | Client-side validation before submit                                                        |
| `schema`      | Optional `choices` / `options` / `enum` for select lists                                    |


**Prefill** common billing fields from the logged-in user and shipping address:


| `input_fields.code`                        | Typical source                               |
| ------------------------------------------ | -------------------------------------------- |
| `billing_phone`                            | User phone / `shipping_address.phone_number` |
| `billing_email`                            | User email                                   |
| `billing_first_name` / `billing_last_name` | User profile                                 |
| `msisdn`                                   | Mobile money number (method-specific)        |


**Client behavior:** validate `input_fields` from `GET …/payment-methods/available/` before checkout and capture.

At checkout submit, copy `phone_number` into `billing_phone` when the payment method expects it (mobile merges shipping phone into payment inputs).

---

## 9. Checkout

Endpoint:

```
POST {API_BASE}/shop/api/checkout/
```

Send `X-Partner-Id: {PARTNER_ID}` on this request (and on [§8](#8-payment-methods) `payment-methods/available/` beforehand) so payment methods resolve for your store.

Required concepts:

- `basket` — open basket **id** (integer) from `GET /shop/api/basket/` or `basket_id` from `GET /shop/api/start-session/`
- `shipping_address` — inline object (ISO-2 `country`, e.g. `"TZ"`); required when the basket requires shipping unless `user_address` is set ([§7.6](#76-user_address-at-checkout)); optional and ignored when partial/invalid for non-shipping baskets ([§7.7](#77-shipping-method-defaults-and-delivery-notes))
- `user_address` — optional saved address id; when set without `shipping_address`, the API fills shipping from the address book
- `shipping_method_code` — from [§7.3](#73-shipping-methods-for-basket); use `no-shipping-required` when appropriate, and omit it for non-shipping baskets to default to `no-shipping-required`
- `payment` — one enabled method; use `method_type` as the object key, `variant` = payment method `code`, `input_fields` from [§8](#8-payment-methods)

`pay_balance` defaults to `true` when omitted.

Country in addresses: **ISO-2** string (`"TZ"`), not `/shop/api/countries/.../` URLs.

### Checkout screen load sequence

When the checkout page gains focus and a delivery address with coordinates exists:

1. `GET /shop/api/checkout/payment-methods/available/?partner={PARTNER_ID}`
2. `POST /shop/api/basket/shipping-methods/` with the formatted `shipping_address` ([§7.5](#75-full-shipping_address-at-checkout))
3. User selects `shipping_method_code` and `payment_method` → refresh basket with `payment_method_code` and `shipping_method_code` query params ([§6.1](#61-get-current-basket))
4. On submit: `POST /shop/api/checkout/?partner={PARTNER_ID}`

**Client behavior:** on checkout screen focus, refresh payment methods and shipping methods for the current basket.

### Complete checkout request (reference payload)

Example authenticated delivery order with location, saved address link, and M-Pesa. Sending **both** `user_address` and inline `shipping_address` allows checkout-time edits to override the saved row; see [§7.6](#76-user_address-at-checkout) for the slimmer `user_address`-only shape.

```http
POST /shop/api/checkout/ HTTP/1.1
Host: api.fikashop.app
X-Partner-Id: {PARTNER_ID}
Authorization: Bearer {ACCESS_TOKEN}
Session-Id: SID:AUTH:api.fikashop.app:550e8400-e29b-41d4-a716-446655440000
Content-Type: application/json

{
  "basket": 17,
  "user_address": 5,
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
    "location": {
      "type": "Point",
      "coordinates": [39.2712, -6.7773]
    },
    "notes": "Gate B"
  },
  "payment": {
    "online-payments": {
      "enabled": true,
      "variant": "mpesa",
      "input_fields": {
        "msisdn": "255712345678",
        "billing_phone": "255712345678"
      }
    }
  }
}
```

**Routing after success:**

- `order.payments.length > 0` → payment screen (`/checkout/payment-details?order_id={id}`)
- else → confirmation (`/order-placed/{id}`)

### Checkout error parsing

On `406` or failed checkout, surface errors in this order:

1. `errors.basket` — array of strings
2. `errors.non_field_errors` — array of strings
3. Other field keys — flatten object values to strings
4. HTTP client `problem` / status text

**Client behavior:** disable submit during `POST /checkout/`; route to payment when `order.payments.length > 0`.

### Checkout idempotency and double-submit

Send `Idempotency-Key` on `POST /checkout/` for both authenticated and guest checkouts. Treat checkout as **at-most-once**:

- Disable the place-order button while `POST /checkout/` is in flight.
- Do not auto-retry checkout on network timeout without checking whether an order was created (`GET /shop/api/orders/{id}/` with `X-Order-Token`, or store the returned order id on success).
- The API replays successful requests with the same key. If a concurrent request is still in progress, it may return `425 Too Early` with `Retry-After`; keep the same key and retry after that delay.

### Guest checkout

Guest checkout is enabled **per shop** by the store's `storefront.allow_anonymous_checkout` setting and may also be disabled at deployment level. Read the setting from the partner payload. Wallet is hidden for anonymous users; digital-asset grants still require a signed-in shopper.

When the store allows an empty guest email and `guest_email` is omitted, the API uses its configured placeholder address. Confirmation mail is **not** sent to that placeholder address.

**200 checkout body** includes `guest_access_token` (signed order token) for anonymous orders. Persist it and send `X-Order-Token` (or `?token=`) on:

- `GET /shop/api/orders/{id}/`
- `GET /shop/api/checkout/payment-states/{id}/`
- `GET /shop/api/orders/{id}/receipt/`
- `POST /shop/api/checkout/complete-deferred-payment/` (`order` token field, or `order_id` plus the placing `Session-Id`)

The placing `Session-Id` is also accepted while it still maps to `order.basket_id`. Unrelated sessions get 404. Order **list**, cancel, and wallet stay login-gated. Guest confirmation is the in-session order-placed screen.

**Request** (guest, cash)

```http
POST /shop/api/checkout/ HTTP/1.1
Host: api.fikashop.app
X-Partner-Id: {PARTNER_ID}
Session-Id: SID:ANON:api.fikashop.app:550e8400-e29b-41d4-a716-446655440000
Content-Type: application/json

{
  "basket": 17,
  "guest_email": "guest@example.com",
  "shipping_method_code": "pick-up",
  "shipping_address": {
    "first_name": "Guest",
    "last_name": "User",
    "line1": "Counter pickup",
    "country": "TZ",
    "phone_number": "+255712345678",
    "location": {
      "type": "Point",
      "coordinates": [39.2712, -6.7773]
    }
  },
  "payment": {
    "cash": {
      "enabled": true,
      "variant": "cash",
      "input_fields": {}
    }
  }
}
```

Order history and saved addresses still require login ([authentication matrix](#23-authentication-matrix)).

Some deployments enable `API_CHECKOUT_CAPTCHA` on checkout — when active, include `recaptcha` in the checkout body ([Appendix E](#appendix-e-production-considerations)).

### Payment object shape

```json
"payment": {
  "{method_type}": {
    "enabled": true,
    "variant": "{code}",
    "input_fields": {
      "billing_phone": "255712345678"
    }
  }
}
```

Example: M-Pesa has `code: "mpesa"`, `method_type: "online-payments"` → key `online-payments`, `variant: "mpesa"`.

### 9.1 Cash on delivery

**Request**

```http
POST /shop/api/checkout/ HTTP/1.1
Host: api.fikashop.app
X-Partner-Id: {PARTNER_ID}
Authorization: Bearer {ACCESS_TOKEN}
Session-Id: SID:AUTH:api.fikashop.app:550e8400-e29b-41d4-a716-446655440000
Content-Type: application/json

{
  "basket": 17,
  "shipping_method_code": "standard",
  "shipping_address": {
    "first_name": "Asha",
    "last_name": "Mwangi",
    "line1": "Plot 12, Oysterbay",
    "line4": "Dar es Salaam",
    "state": "Dar es Salaam",
    "postcode": "14111",
    "country": "TZ",
    "phone_number": "+255712345678",
    "notes": "Gate B",
    "location": {
      "type": "Point",
      "coordinates": [39.2712, -6.7773]
    }
  },
  "payment": {
    "cash": {
      "enabled": true,
      "variant": "cash",
      "input_fields": {}
    }
  }
}
```

**Response**

```json
HTTP/1.1 200 OK
{
  "id": 901,
  "number": "100000901",
  "status": "Pending",
  "currency": "TZS",
  "total_incl_tax": 15500.00,
  "total_excl_tax": 15500.00,
  "shipping_incl_tax": 2000.00,
  "shipping_method": "Standard delivery",
  "shipping_code": "standard",
  "email": "customer@example.com",
  "guest_email": "",
  "shipping_address": {
    "first_name": "Asha",
    "last_name": "Mwangi",
    "line1": "Plot 12, Oysterbay",
    "country": "TZ",
    "phone_number": "+255712345678",
    "location": {
      "type": "Point",
      "coordinates": [39.2712, -6.7773]
    }
  },
  "lines": [
    {
      "id": 1201,
      "quantity": 1,
      "title": "Classic Burger",
      "price_incl_tax": 13500.00,
      "product": {
        "id": 42,
        "title": "Classic Burger",
        "image_url": "https://api.fikashop.app/media/products/burger.jpg"
      },
      "partner_id": 1,
      "partner_name": "Demo Kitchen",
      "modifier_groups": [
        {
          "id": 3,
          "name": "Extras",
          "modifier_options": [
            {
              "id": 1202,
              "quantity": 1,
              "product": { "id": 18081, "title": "Extra cheese" },
              "price_incl_tax": 1500.00
            }
          ]
        }
      ]
    }
  ],
  "payments": []
}
```

**Next step:** Cash is a *deferred* method — checkout records a deferred cash source (see `payment_sources` and `GET …/checkout/payment-states/{id}/` → `payment_method_states.cash.status == "Deferred"`) but creates **no capturable payment row**, so `payments` is `[]` and you go straight to order confirmation. Never send the shopper to a capture screen for cash: storefront clients cannot call `complete-deferred-payment` ([§10.7](#107-deferred-payment-staff-only--not-for-storefront-clients)); staff collect the cash server-side and the order then moves to `payment_authorized` (digital downloads unlock at that point, [Appendix C](#c5-when-downloads-are-available)).

For online methods the rule is the opposite: checkout **does** create a payment row, so `payments.length > 0` — show the payment screen and complete capture via [§10](#10-complete-payment). Rule of thumb for every method: `payments.length > 0` → capture flow; `payments == []` → confirmation only. Poll `GET /orders/{id}/` if you need the cash collection to be reflected.

### 9.2 Mobile money (M-Pesa)

From [§8](#8-payment-methods), read `method_type` (`online-payments`) and `code` (`mpesa`).

**Request**

```http
POST /shop/api/checkout/ HTTP/1.1
Host: api.fikashop.app
X-Partner-Id: {PARTNER_ID}
Authorization: Bearer {ACCESS_TOKEN}
Session-Id: SID:AUTH:api.fikashop.app:550e8400-e29b-41d4-a716-446655440000
Content-Type: application/json

{
  "basket": 17,
  "shipping_method_code": "standard",
  "shipping_address": {
    "first_name": "Asha",
    "last_name": "Mwangi",
    "line1": "Plot 12, Oysterbay",
    "line4": "Dar es Salaam",
    "country": "TZ",
    "phone_number": "+255712345678",
    "location": {
      "type": "Point",
      "coordinates": [39.2712, -6.7773]
    }
  },
  "payment": {
    "online-payments": {
      "enabled": true,
      "variant": "mpesa",
      "input_fields": {
        "msisdn": "255712345678"
      }
    }
  }
}
```

**Response** — order created with a pending gateway payment:

```json
HTTP/1.1 200 OK
{
  "id": 902,
  "number": "100000902",
  "status": "Pending",
  "total_incl_tax": 15500.00,
  "payments": [
    {
      "id": 56,
      "variant": "mpesa",
      "variant_name": "M-Pesa",
      "status": "waiting",
      "total": 15500.00,
      "reference": "gw-token-def456",
      "extra_data": {}
    }
  ]
}
```

Continue with `POST /payments/process/{reference}/` in [§10](#10-complete-payment) 

### 9.3 Wallet (authenticated)

**Request**

```http
POST /shop/api/checkout/ HTTP/1.1
Host: api.fikashop.app
X-Partner-Id: {PARTNER_ID}
Authorization: Bearer {ACCESS_TOKEN}
Content-Type: application/json

{
  "basket": 17,
  "shipping_method_code": "pick-up",
  "shipping_address": {
    "first_name": "Asha",
    "last_name": "Mwangi",
    "line1": "Plot 12, Oysterbay",
    "country": "TZ",
    "phone_number": "+255712345678",
    "location": {
      "type": "Point",
      "coordinates": [39.2712, -6.7773]
    }
  },
  "payment": {
    "wallet": {
      "enabled": true,
      "variant": "wallet",
      "input_fields": {}
    }
  }
}
```

**Response** — same order shape; `payments[].status` may become `confirmed` after [§10](#10-complete-payment) when balance suffices.

### 9.4 Validation error example

```json
HTTP/1.1 406 Not Acceptable
{
  "non_field_errors": [
    "'Classic Burger' is no longer available to buy (Unavailable). Please adjust your basket to continue."
  ]
}
```

---

## 10. Complete payment

After `POST {API_BASE}/shop/api/checkout/`, some orders include `payments[]` rows that still need capture (M-Pesa STK, card redirect, etc.). Capture uses `{API_BASE}/payments/`, not `shop/api`.

**Capture URL:** `POST {API_BASE}/payments/process/{reference}/` where `reference` = `order.payments[].reference`.

Complete payment in two steps after checkout:

```mermaid
sequenceDiagram
  participant App as Your_storefront
  participant Shop as shop_api
  participant Pay as payments_api
  participant GW as Payment_gateway

  App->>Shop: POST shop/api/checkout
  Shop-->>App: order + payments[]
  alt payments.length > 0
    App->>Shop: GET shop/api/orders/order_id
    Shop-->>App: order detail + payments
    App->>Pay: POST payments/process/reference
    Pay->>GW: capture STK or redirect
    GW-->>Pay: webhook async
    Pay-->>App: success redirect or error JSON
    App->>Shop: GET shop/api/orders/order_id poll
  else payments empty
    App-->>App: order confirmation screen
  end
```



### 10.1 When to show the payment screen

After checkout (`§9`), inspect `order.payments`:


| Condition               | Action                                                                                    |
| ----------------------- | ----------------------------------------------------------------------------------------- |
| `payments.length > 0` with actionable `status` | Navigate to payment UI (mobile: `/checkout/payment-details?order_id=…`) |
| `payments.length === 0` | Skip to order confirmation (typical for **cash on delivery** and other deferred methods) |


Treat payment rows with **actionable** statuses as needing completion: `waiting`, `pending`, `preauth`, `error`, `failed`.

**Success** statuses (stop polling; show confirmation): `confirmed`, `success`, `settled`, `paid`.

**Cash on delivery:** Deferred cash often returns **`payments: []`** at checkout — go straight to order confirmation. The order stays `Pending` until cash is collected server-side. Digital downloads stay locked until `payment_authorized` ([Appendix C](#c5-when-downloads-are-available)). Storefront clients **cannot** call `complete-deferred-payment` today (see [§10.7](#107-deferred-payment-staff-only--not-for-storefront-clients)).

### 10.2 Load order for payment UI

**Request**

```http
GET /shop/api/orders/902/ HTTP/1.1
Host: api.fikashop.app
X-Partner-Id: {PARTNER_ID}
Authorization: Bearer {ACCESS_TOKEN}
Accept: application/json
```

**Response** (excerpt)

```json
HTTP/1.1 200 OK
{
  "id": 902,
  "number": "100000902",
  "status": "Pending",
  "total_incl_tax": 15500.00,
  "shipping_address": {
    "first_name": "Asha", "last_name":"Anderson",
    "line1": "Plot 12, Oysterbay",
    "line4": "Dar es Salaam",
    "country": "TZ",
    "phone_number": "+255712345678",
    "location": {
      "type": "Point",
      "coordinates": [39.2712, -6.7773]
    }
  },
  "payments": [
    {
      "id": 56,
      "variant": "mpesa",
      "variant_name": "M-Pesa",
      "status": "waiting",
      "total": 15500.00,
      "reference": "gw-token-def456",
      "payment_method": {
        "code": "mpesa",
        "name": "M-Pesa",
        "input_fields": [
          { "code": "billing_phone", "label": "M-Pesa number", "type": "string", "is_required": true }
        ]
      },
      "extra_data": { "input_fields": {} }
    }
  ]
}
```

Build the payment form from `payment_method.input_fields`. Prefill billing fields from `shipping_address` and the logged-in user (mobile prefills `billing_phone`, `billing_email`, address lines, etc.).

### 10.3 Capture / confirm payment

**Request**

```http
POST /payments/process/gw-token-def456/ HTTP/1.1
Host: api.fikashop.app
X-Partner-Id: {PARTNER_ID}
Authorization: Bearer {ACCESS_TOKEN}
Content-Type: application/json

{
  "action": "capture",
  "input_fields": {
    "billing_phone": "+255712345678",
    "billing_email": "customer@example.com"
  }
}
```

Use `payments[].reference` from the order (same value as the gateway token in the URL).

**Response** — success (inline / STK initiated)

```json
HTTP/1.1 200 OK
{
  "status": "success",
  "detail": "Payment submitted"
}
```

**Response** — redirect (card / hosted checkout)

```json
HTTP/1.1 200 OK
{
  "status": "redirect",
  "redirect_url": "https://gateway.example.com/pay/session/xyz",
  "detail": "Complete payment in the browser"
}
```

Open `redirect_url` in the browser or in-app browser, then return to your order-confirmation route.

**Response** — error (inline JSON body)

```json
HTTP/1.1 200 OK
{
  "status": "error",
  "code": "declined",
  "detail": "Payment was declined"
}
```

Some providers raise `PaymentError` with a non-200 HTTP status (commonly `400`). Handle both:

```json
HTTP/1.1 400 Bad Request
{
  "status": "error",
  "detail": "Payment was declined"
}
```

`X-Partner-Id` on `POST /payments/process/` is optional (endpoint is `AllowAny`); include it only if your client sends it on all API calls.

**Sample JavaScript** to implement the custom built payment details screen `/checkout/payment-details?order_id=…`

```javascript
const reference = order.payments[0].reference;
const res = await fetch(`${API_BASE}/payments/process/${reference}/`, {
  method: "POST",
  headers: {
    "X-Partner-Id": PARTNER_ID,
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    action: "capture",
    input_fields: paymentInputs,
  }),
});
const data = await res.json();

if (data.status === "redirect" && data.redirect_url) {
  window.location.href = data.redirect_url;
} else {
  const refreshed = await fetch(`${API_BASE}/shop/api/orders/${order.id}/`, {
    headers: {
      "X-Partner-Id": PARTNER_ID,
      Authorization: `Bearer ${accessToken}`,
    },
  });
  // Navigate to order confirmation using refreshed order
}
```

### 10.4 After payment (polling)

1. Prefer `GET /shop/api/orders/{order_id}/` for payment status after capture.
2. Or `GET /shop/api/checkout/payment-states/{order_id}/` for a lighter status response ([§10.6](#106-payment-states-polling)).
3. Show order confirmation when payment reaches a terminal success status.
4. From order history, link back to payment UI if status is still actionable.

**Polling:** For phone-prompt and other asynchronous gateways, poll every **2–5 seconds** for up to **2–3 minutes**, then show “payment pending” and let the shopper return to the order later. Gateways update orders server-side via webhooks; your storefront does not receive those webhooks directly.

### 10.5 Redirect and hosted checkout

When `POST /payments/process/{reference}/` returns `"status": "redirect"`:

```json
{
  "status": "redirect",
  "redirect_url": "https://gateway.example.com/pay/session/xyz",
  "detail": "Complete payment in the browser"
}
```

Open `redirect_url` in the system browser or an in-app webview, then return to your order-confirmation route. Mobile uses `Linking.openURL`; web uses `window.location.href`.

### 10.6 Payment states (polling)

Lighter alternative to full order detail when waiting for async capture:

**Request**

```http
GET /shop/api/checkout/payment-states/902/ HTTP/1.1
Host: api.fikashop.app
X-Partner-Id: {PARTNER_ID}
Authorization: Bearer {ACCESS_TOKEN}
Accept: application/json
```

**Response**

```json
HTTP/1.1 200 OK
{
  "order_status": "Pending",
  "payment_method_states": {
    "online-payments": {
      "status": "waiting",
      "amount": 15500.00,
      "required_action": "capture"
    }
  }
}
```

Requires order owner or staff permission. Returns `404` for unrelated users.

### 10.7 Deferred payment (staff-only — not for storefront clients)

`POST /shop/api/checkout/complete-deferred-payment/` settles deferred cash / pay-later balances after checkout. It is **not** used by standard storefront clients and is **not callable from a standard storefront integration** today because:

- The `order` field must be a **server-signed order token**, not order `id`, `number`, or URL.
- Checkout and order JSON responses **do not include** this token (`OrderTokenField` in the API codebase).

**OpenAPI shape** (for staff tools and future API exposure):

```json
{
  "order": "<server-signed-order-token>",
  "payment": {
    "cash": {
      "enabled": true,
      "pay_balance": true
    }
  }
}
```

Until the API exposes an `order_token` (or equivalent) on checkout responses, treat cash collection and digital unlock after COD as **partner staff / admin** workflows. Storefront UX: show order confirmation and explain that downloads or fulfillment follow payment collection.

---

## 11. Order management

### 11.0 Order and payment statuses

**Order `status`** (common values; exact set may vary by deployment):


| Status                              | Typical meaning                  |
| ----------------------------------- | -------------------------------- |
| `Pending`                           | Placed; payment may still be due |
| `Authorized` / `payment_authorized` | Payment authorized or captured   |
| `Shipped`                           | Fulfilled / shipped              |
| `Canceled`                          | Cancelled                        |
| `Payment Declined`                  | Payment failed at order level    |


**Payment `payments[].status`** (for post-checkout capture):


| Status                                    | Storefront action                                            |
| ----------------------------------------- | ------------------------------------------------------------ |
| `waiting`, `pending`, `preauth`, `error`  | Show payment UI; call `POST …/payments/process/{reference}/` |
| `confirmed`, `success`, `settled`, `paid` | Show confirmation; stop polling                              |


```mermaid
stateDiagram-v2
  direction LR
  checkout: POST checkout
  pendingPay: payments need capture
  polling: Poll GET order
  done: Confirmation

  checkout --> pendingPay: payments.length gt 0
  checkout --> done: payments empty
  pendingPay --> polling: POST payments process
  polling --> done: terminal success status
  polling --> pendingPay: still waiting
```



### 11.1 List orders

**Request**

```http
GET /shop/api/orders/?page=1 HTTP/1.1
Host: api.fikashop.app
X-Partner-Id: {PARTNER_ID}
Authorization: Bearer {ACCESS_TOKEN}
Accept: application/json
```

**Response**

```json
HTTP/1.1 200 OK
{
  "page": 1,
  "count": 1,
  "results": [
    {
      "id": 901,
      "number": "100000901",
      "url": "https://api.fikashop.app/shop/api/orders/901/",
      "status": "Pending",
      "currency": "TZS",
      "total_incl_tax": 15500.00,
      "date_placed": "2026-05-16T12:00:00+03:00",
      "shipping_method": "Standard delivery",
      "lines": [
        {
          "id": 1201,
          "title": "Classic Burger",
          "quantity": 1,
          "price_incl_tax": 13500.00,
          "product": { "id": 42, "title": "Classic Burger" }
        }
      ],
      "payments": [
        {
          "variant": "mpesa",
          "status": "waiting",
          "total": 15500.00,
          "reference": "gw-token-abc123"
        }
      ]
    }
  ]
}
```

### 11.2 Order detail

**Request**

```http
GET /shop/api/orders/100000901/ HTTP/1.1
Host: api.fikashop.app
X-Partner-Id: {PARTNER_ID}
Authorization: Bearer {ACCESS_TOKEN}
Accept: application/json
```

Lookup by **order number** or numeric `id`.

**Response** (abbreviated; same order as [§9.1](#91-cash-on-delivery))

```json
HTTP/1.1 200 OK
{
  "id": 901,
  "number": "100000901",
  "status": "Pending",
  "currency": "TZS",
  "total_incl_tax": 15500.00,
  "shipping_method": "Standard delivery",
  "shipping_code": "standard",
  "shipping_address": {
    "first_name": "Asha",
    "last_name": "Mwangi",
    "line1": "Plot 12, Oysterbay",
    "country": "TZ",
    "phone_number": "+255712345678",
    "location": {
      "type": "Point",
      "coordinates": [39.2712, -6.7773]
    }
  },
  "lines": [
    {
      "id": 1201,
      "quantity": 1,
      "title": "Classic Burger",
      "price_incl_tax": 13500.00,
      "product": { "id": 42, "title": "Classic Burger", "is_digital": false },
      "modifier_groups": [
        {
          "name": "Extras",
          "modifier_options": [
            {
              "quantity": 1,
              "product": { "title": "Extra cheese" },
              "price_incl_tax": 1500.00
            }
          ]
        }
      ]
    }
  ],
  "payments": [
    {
      "id": 55,
      "variant": "mpesa",
      "variant_name": "M-Pesa",
      "status": "waiting",
      "total": 15500.00,
      "reference": "gw-token-abc123"
    }
  ]
}
```

### 11.3 Order receipt (invoice document)

Get-or-creates the commercial invoice for the order (`uuid` is `order-{number}`) and returns the same JSON as merchant invoice retrieve (line items, nested `fiscal`, `can_edit`).

**Request**

```http
GET /shop/api/orders/100000901/receipt/ HTTP/1.1
Host: api.fikashop.app
X-Partner-Id: {PARTNER_ID}
Authorization: Bearer {ACCESS_TOKEN}
Accept: application/json
```

**Response:** `200` invoice JSON (`id`, `uuid`, `items`, `fiscal`, …).

Download the commercial PDF:

```http
GET /shop/api/orders/100000901/receipt/?format=pdf&document=receipt HTTP/1.1
Authorization: Bearer {ACCESS_TOKEN}
Accept: application/pdf
```

`document=invoice` uses stored invoice labels; `document=receipt` (default for this PDF) overlays receipt titles. TRA fiscal PDF is a separate tax-authority API keyed by invoice `id`.

The legacy path `/shop/api/orders/{id}/invoice/` permanently redirects to `/receipt/` with the same query string.

### 11.4 Digital products (summary)

Digital products use the same catalog, basket, checkout, and order flows as physical goods ([§4](#4-browsing-the-menu)–[§11](#11-order-management)). There is no separate checkout path.


| Concern                                   | Where to look                                                                             |
| ----------------------------------------- | ----------------------------------------------------------------------------------------- |
| Detect digital products in catalog / cart | `is_digital` on product payloads ([§4](#4-browsing-the-menu))                             |
| Show file list before purchase            | `GET /shop/api/products/{id-or-slug}/digital-assets/`                                     |
| Detect digital lines on an order          | `lines[].product.is_digital` on `GET /shop/api/orders/{id}/` ([§11.2](#112-order-detail)) |
| Customer downloads after payment          | `GET /shop/api/orders/{id}/assets/` when order is `payment_authorized` (or equivalent)    |


**Full frontend integration** (UI states, eligibility rules, download handling, cash/deferred payment, troubleshooting): [Appendix C](#appendix-c-digital-assets--frontend-integration).

**Staff / partner admin apps** can use the same order assets endpoint for fulfilled digital orders (partner staff need `view_order` on the order). Product file upload uses `POST /shop/api/admin/digital-assets/` (multipart).

### 11.5 Order confirmation screen

On your confirmation route (mobile: `/order-placed/{order_id}`):

1. `GET /shop/api/orders/{order_id}/` on mount (force refresh).
2. Display `number`, `status`, lines, totals, and `shipping_address`.
3. Offer receipt download: `GET /shop/api/orders/{number}/receipt/?format=pdf&document=receipt`.

**Client behavior:** show order confirmation; fetch receipt when available.

### 11.6 Resume incomplete payment

From order list or detail, if `payments[].status` is still actionable ([§10.1](#101-when-to-show-the-payment-screen)), navigate to the payment screen with `order_id` and submit `POST /payments/process/{payments[].reference}/` again.

**Client behavior:** load order, capture payment, poll until terminal status.

---

### 11.7 Claim a guest order after sign-in

After a guest checkout, once the shopper signs in and you have called `GET /shop/api/start-session/` with the same `Session-Id`, attach the guest order to their account:

```http
POST /shop/api/orders/{id-or-number}/claim/ HTTP/1.1
Host: api.fikashop.app
Authorization: Bearer {ACCESS_TOKEN}
X-Partner-Id: {PARTNER_ID}
X-Order-Token: {GUEST_ACCESS_TOKEN}
```

- **No request body.** Send an empty POST; do not post an order object.
- `{id-or-number}` accepts the numeric order `id` **or** the order `number` from the checkout response. `number` is a **string** and may be alphanumeric (guest order numbers often are) — route with the field you stored, never mix them.
- `X-Order-Token: {GUEST_ACCESS_TOKEN}` (the signed `guest_access_token` returned by guest checkout) is **required**. The placing `Session-Id` alone is not accepted on this route.
- **200** returns the full order object, now owned by the shopper. Provisioning that was deferred for guest orders (e.g. digital downloads) is replayed server-side on claim.
- **403** `{"detail": "A valid order token is required to claim this order."}` — token missing, malformed or issued for a different order number.
- **403** `{"detail": "This order belongs to another account."}` — the order already belongs to a different signed-in user.
- **404** — no order with that id/number. (Unauthenticated requests get **401**.)
- **Idempotent:** claiming an order you already own returns `200` with the order unchanged — safe to retry on network failure.

### 11.8 Cancel your own order

```http
POST /shop/api/orders/{id-or-number}/cancel/ HTTP/1.1
Host: api.fikashop.app
Authorization: Bearer {ACCESS_TOKEN}
X-Partner-Id: {PARTNER_ID}
```

- **No request body.** Bearer sign-in is required; guest orders cannot be cancelled this way until claimed ([§11.7](#117-claim-a-guest-order-after-sign-in)).
- Only the order's owner can cancel: another shopper's order returns **404**, not 403.
- **200** returns the full order object with its status moved to cancelled.
- **409** `{"detail": "This order can no longer be cancelled."}` — the order's current status does not allow cancellation (for example it is already completed, shipped or cancelled).
- **404** — unknown id/number, or not your order. Cancelling twice: the second call returns **409**.

## 12. Error reference


| HTTP | Typical cause                                  | Where documented                                                     |
| ---- | ---------------------------------------------- | -------------------------------------------------------------------- |
| 401  | Invalid or missing Bearer                      | Below                                                                |
| 403  | No permission on order (not owner / not staff) | [Auth matrix](#23-authentication-matrix)                             |
| 404  | Unknown product, partner, or order id          | Below                                                                |
| 401  | `start-session` without login (`{"detail": "Not logged in"}`) | [§2.8](#28-start-fikashop-session-merge-basket)                      |
| 406  | Basket, checkout, or add-product validation    | Below, [§6.2](#62-add-product), [§9.4](#94-validation-error-example) |


**Add-to-basket** (`POST …/basket/add-product/`) may return:

```json
{ "reason": "a maximum of 50 can be bought" }
```

or field errors:

```json
{ "reason": { "id": ["This field is required."] } }
```

### 401 — Invalid or missing Bearer token

**Request**

```http
GET /shop/api/orders/ HTTP/1.1
Host: api.fikashop.app
X-Partner-Id: {PARTNER_ID}
Authorization: Bearer invalid-token
```

**Response**

```json
HTTP/1.1 401 Unauthorized
{
  "detail": "Invalid token."
}
```

### 404 — Unknown product or partner

**Request**

```http
GET /shop/api/products/unknown-slug/ HTTP/1.1
Host: api.fikashop.app
X-Partner-Id: {PARTNER_ID}
```

**Response**

```json
HTTP/1.1 404 Not Found
{
  "detail": "Not found."
}
```

### 406 — Checkout validation

**Request** — checkout with empty payment map or no `pay_balance`:

```json
{
  "basket": 17,
  "payment": {
    "cash": { "enabled": false }
  }
}
```

**Response**

```json
HTTP/1.1 406 Not Acceptable
{
  "payment": {
    "non_field_errors": [
      "At least one payment method must be enabled."
    ]
  }
}
```

### 406 — Add to basket

See [§6.2](#62-add-product) and the add-to-basket `reason` shapes above.

### 403 — Order not visible to caller

Returned when the signed-in shopper does not own the order and has no store-staff access.

### Realm mismatch on session

If `GET /shop/api/start-session/` or basket calls fail with a message containing `realm`, clear stored tokens and `Session-Id`, generate a new anon session, and send the user through login again. Reference app logs out automatically.

### Partner / basket mismatch (409) vs unavailable (406)

- **406** — product has no buyable stockrecord for the current `X-Partner-Id` (wrong shop / out of stock at this partner).
- **409** — Open basket is already stamped to one partner and the add would mix another partner’s stockrecord. Clear **that** partner’s basket (or switch `X-Partner-Id`) and retry — do not wipe other shops’ carts.

Checkout with a basket id that is not the active partner-scoped basket fails validation (**406** from the checkout serializer queryset), not a silent mix.

---

## 13. Quick-start checklist

1. Obtain `{PARTNER_ID}` from FikaChu provisioning (no partner onboarding API on your side).
2. Configure env: `API_BASE`, OIDC client, `PARTNER_ID`, default country ([§1.5](#15-client-bootstrap-and-environment)).
3. Bootstrap HTTP client: `X-Partner-Id`, persisted `Session-Id: SID:ANON:{hostname}:{uuid}`, 401 refresh ([§1.5](#15-client-bootstrap-and-environment), [§2](#2-authentication)).
4. Store home: `GET /shop/api/partners/{PARTNER_ID}/` for profile + gating (`is_open`, `min_order_amount`, `storefront.allow_anonymous_checkout`), and `GET /shop/api/partners/{PARTNER_ID}/categories/` for the menu ([§3](#3-partner-store-homepage)).
5. Menu: `GET /products/?partner={PARTNER_ID}` (the header alone does not filter) → product detail → `POST /shop/api/basket/add-product/` with `options` and/or `modifier_groups` ([§4](#4-browsing-the-menu)–[§6](#6-cart-management)).
6. Collect delivery address (local + coordinates); `POST /shop/api/basket/shipping-methods/?partner={PARTNER_ID}` ([§7](#7-shipping-address--methods)).
7. Checkout screen: `GET …/payment-methods/available/?partner={PARTNER_ID}`; require login before submit unless you implement guest checkout ([§2.9](#29-guest-or-signed-in-checkout), [§8](#8-payment-methods)–[§9](#9-checkout)).
8. `POST /shop/api/checkout/?partner={PARTNER_ID}` with full `shipping_address` (+ optional `user_address`) ([§9](#9-checkout)).
9. If `order.payments.length > 0`: `GET /orders/{id-or-number}/` → `POST /payments/process/{reference}/` with `action: capture` ([§10](#10-complete-payment)).
10. Poll order until payment succeeds; confirmation + `GET …/receipt/?format=pdf&document=receipt` ([§11](#11-order-management)).
11. Digital products: [Appendix C](#appendix-c-digital-assets--frontend-integration).

Use [Appendix D](#appendix-d-reference-implementation-map) to map each step to client modules and behaviors. Review [Appendix E](#appendix-e-production-considerations) before go-live.

---

## Appendix A: Catalog query parameters

Common query parameters on `GET /shop/api/products/`:


| Parameter     | Example        | Purpose                                                      |
| ------------- | -------------- | ------------------------------------------------------------ |
| `page`        | `1`            | Page number (default `1`)                                    |
| `size`        | `15`           | Page size (default `15`, max `10000` on shop list endpoints) |
| `search`      | `burger`       | Full-text search                                             |
| `structure`   | `standalone`   | Filter product structure (parent/child/bundle — see OpenAPI) |
| `partner`     | `1`            | Filter products stocked for this partner (mobile sends this) |
| `is_public`   | `true`         | Return only public catalog items                              |
| `categories__id` | `10`        | Filter by category id                                        |
| `range`       | `7` or `lunch-specials` | Public product group id or slug (requires partner scope) |


Category navigation:

- `GET /shop/api/categories/` — tree
- `GET /shop/api/categories/mains/burgers/` — products in nested category (breadcrumbs path)

Product groups (optional curated shelves):

- `GET /shop/api/ranges/?partner={PARTNER_ID}` — public groups for the partner
- `GET /shop/api/ranges/{id}/?partner={PARTNER_ID}` — group detail + images
- `GET /shop/api/products/?partner={PARTNER_ID}&range={id}` — resolved membership products

Always send `X-Partner-Id`. For additional filters and response fields, use `{API_BASE}/docs/` (OpenAPI).

---

## Appendix B: Out of scope

This guide covers **customer storefront checkout** for a single provisioned partner. The following are intentionally excluded or documented elsewhere:


| Topic                                      | Notes                                                                                                                                                               |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Partner onboarding / admin APIs            | FikaChu provisions `{PARTNER_ID}`; use `/shop/api/admin/` only in staff apps                                                                                        |
| Product group **management**               | Create/edit ranges, pin products, images: `/shop/api/admin/ranges/` (staff). Customer browse uses public `/shop/api/ranges/` — [§4.4](#44-product-groups-ranges) |
| Voucher / offer **management**             | Create codes and offers: `/shop/api/admin/vouchers/`, `/shop/api/admin/offers/` (staff). Applying a code: [§6.5](#65-add-voucher-promo-code)                      |
| Marketplace partner discovery              | Optional via `GET /partners/`; not required for a branded single-store site                                             |
| Subscription wallet top-up                 | `POST /subscriptions/api/subscriptions/wallet-deposit/` — separate from shop checkout (separate from shop checkout) |
| Deferred cash (`complete-deferred-payment`) | Requires server-signed `order` token not exposed on storefront responses — staff/admin only ([§10.7](#107-deferred-payment-staff-only--not-for-storefront-clients))                              |
| Appointments, domains, standalone invoices | Separate service APIs and lifecycle flows; use their dedicated integration guides |
| Payment provider webhooks                  | Server-side only: `POST /payments/webhook/{variant}/` — your storefront polls order status instead                                                                  |
| Partner Pay branded flow                   | Alternate branded UX; same basket/checkout APIs                  |


---

## Appendix C: Digital assets — frontend integration

This appendix is for **storefront and mobile clients** (and partner admin apps showing customer downloads). It describes how to **display** digital products and **handle** file previews and post-purchase downloads. Checkout, basket, and payment flows are unchanged ([§9](#9-checkout), [§10](#10-complete-payment), [§11](#11-order-management)).

### C.1 Concepts


| Term                | Meaning                                                                                                                                                                                                                                                                      |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Digital product** | Product whose class has `is_digital: true`. Exposed as `is_digital` on list/detail product JSON and on `lines[].product` in order detail.                                                                                                                                    |
| **Deliverable**     | A `DigitalAsset` row attached to a product (PDF, audio, video, image, etc.). Not embedded in the main product serializer — load via the digital-assets endpoints.                                                                                                            |
| **Preview asset**   | Deliverable with `is_preview: true`. May be streamed before purchase via a short-lived preview URL (no login).                                                                                                                                                               |
| **Grant**           | `DigitalAccessGrant` linking a user to a deliverable after purchase (one-time) or via subscription.                                                                                                                                                                          |
| `access_mode`       | Product attribute: `one_time` (purchase unlocks files on the order) or `subscription` (ongoing access via subscription; see [C.8](#c8-subscription-digital-products)). If omitted on a digital class product, the API treats it as `one_time` when granting order downloads. |


**Important:** `is_digital` tells you *whether* to show digital UI. File metadata and download URLs always come from the dedicated endpoints below.

### C.2 End-to-end client flows

```mermaid
flowchart TB
  subgraph catalog [Product detail - pre-purchase]
    A[GET product detail] --> B{is_digital?}
    B -->|no| C[Standard product UI]
    B -->|yes| D[GET products/id/digital-assets/]
    D --> E[List deliverables + preview badges]
    E --> F[Optional: open preview_download_url]
  end

  subgraph checkout [Checkout - unchanged]
    G[POST checkout] --> H[Pay / cash deferred]
  end

  subgraph order [Order detail - post-purchase]
    I[GET order detail] --> J{Any line product.is_digital?}
    J -->|no| K[No downloads section]
    J -->|yes| L{Order paid / authorized?}
    L -->|no| M[Explain: pay or wait for authorization]
    L -->|yes| N[GET orders/id/assets/]
    N --> O[List files + download actions]
    O --> P[GET or POST refresh download_url]
  end

  catalog --> checkout --> order
```



### C.3 Detecting digital products (UI gates)

**Catalog / product detail**

- Read `is_digital` from `GET /shop/api/products/` and `GET /shop/api/products/{id-or-slug}/`.
- When `is_digital === true`, show a “Digital product” / “Includes downloadable files” label and lazy-load deliverables (do not assume files exist until the digital-assets call succeeds).

**Cart / checkout**

- No API changes: add digital products with the same `POST /shop/api/basket/add-product/` as physical goods ([§5](#5-add-to-cart-options-and-modifier-groups), [§9](#9-checkout)).

**Order history / order detail**

- On `GET /shop/api/orders/{id}/`, each line includes `product.is_digital`.
- Show a **Downloads** section only if at least one line has `product.is_digital === true` **and** the order is eligible for downloads ([C.5](#c5-when-downloads-are-available)).

Example line shape:

```json
"product": {
  "id": 141,
  "title": "Digital course",
  "is_digital": true
}
```

### C.4 Product detail — deliverables (pre-purchase)

**Request**

```http
GET /shop/api/products/{id-or-slug}/digital-assets/ HTTP/1.1
Host: api.fikashop.app
X-Partner-Id: {PARTNER_ID}
Accept: application/json
```

`{id-or-slug}` is numeric id, UPC, or slug. **404** if the product is not digital.

**Response**

```json
HTTP/1.1 200 OK
{
  "product_id": 55,
  "product_title": "Digital course",
  "assets": [
    {
      "id": 3,
      "title": "Sample chapter",
      "kind": "pdf",
      "mime_type": "application/pdf",
      "byte_size": 524288,
      "is_preview": true,
      "preview_download_url": "https://api.fikashop.app/shop/api/digital-assets/preview/{token}/",
      "preview_download_expires_at": "2026-05-16T10:05:00Z"
    },
    {
      "id": 4,
      "title": "Full workbook",
      "kind": "pdf",
      "mime_type": "application/pdf",
      "byte_size": 2097152,
      "is_preview": false
    }
  ]
}
```

**Frontend handling**


| Field                        | UI suggestion                                                                      |
| ---------------------------- | ---------------------------------------------------------------------------------- |
| `title`, `kind`, `byte_size` | Row label; format size (e.g. KB/MB); icon by `kind` / `mime_type`                  |
| `is_preview: true`           | Badge “Preview”; enable preview button only when `preview_download_url` is present |
| `is_preview: false`          | “Included after purchase” (no download until order is authorized)                  |
| `preview_download_url`       | Open in browser or download; **no `Authorization` header** — token is in the path  |
| Expired preview              | Re-call `GET …/digital-assets/` to obtain a fresh `preview_download_url`           |


Preview stream:

```http
GET /shop/api/digital-assets/preview/{token}/ HTTP/1.1
Host: api.fikashop.app
```

### C.5 When downloads are available

The API creates **order grants** when the order enters `payment_authorized` (config key `ORDER_STATUS_AUTHORIZED`, commonly the string `payment_authorized`). Grants are per order line, per active deliverable, for products with one-time digital access.

**Treat the order as eligible for the downloads UI when any of the following holds:**

1. `order.status` is one of: `payment_authorized`, `completed`, `processing`, `shipped` (deployment-specific statuses may vary; align with [§11.0](#110-order-and-payment-statuses)).
2. Any `order.payments[].status` indicates successful capture (e.g. `confirmed`, `paid`, `success`, `settled`) — useful while order status is still catching up.

**Not eligible:** `pending` / awaiting cash collection, `cancelled`, `refunded`, or guest checkout with no user on the order (grants require `order.user`).

**Cash and deferred payment**

- Cash checkout often leaves the order in `pending` until payment is collected ([§9](#9-checkout), [§10](#10-complete-payment)).
- Storefront clients **cannot** complete collection via `complete-deferred-payment` without a signed order token ([§10.7](#107-deferred-payment-staff-only--not-for-storefront-clients)). Partner staff or admin tools settle cash and move the order to `payment_authorized`.
- Until then, `GET …/orders/{id}/assets/` returns `assets: []` (HTTP 200) — show copy such as “Downloads unlock after payment is confirmed.”

**Backfill:** If the order is already `payment_authorized` but grants were missing (e.g. status set without a signal), the first successful `GET …/orders/{id}/assets/` **creates grants idempotently** for eligible lines.

```mermaid
sequenceDiagram
  participant UI as Storefront
  participant Shop as shop_api

  UI->>Shop: GET orders/{id}/
  Note over UI: lines[].product.is_digital
  alt status payment_authorized
    UI->>Shop: GET orders/{id}/assets/
    Shop-->>UI: assets with download_url
  else status pending (cash)
    UI->>UI: Show pending downloads message
    Note over UI: Staff or deferred payment completes
    UI->>Shop: GET orders/{id}/assets/
    Shop-->>UI: assets (grants created if needed)
  end
```



### C.6 Order detail — downloads (post-purchase)

**Request**

```http
GET /shop/api/orders/{id-or-number}/assets/ HTTP/1.1
Host: api.fikashop.app
X-Partner-Id: {PARTNER_ID}
Authorization: Bearer {ACCESS_TOKEN}
Accept: application/json
```

**Permissions:** Same object-level `view_order` permission as [§11.2](#112-order-detail) / [§11.3](#113-order-receipt-invoice-document) (order owner or partner staff group). **403** if the caller cannot view the order. `X-Partner-Id` is required on shop routes per [Conventions](#conventions); it does not change assets filtering.

**Response**

```json
HTTP/1.1 200 OK
{
  "order_id": 901,
  "order_number": "100000901",
  "assets": [
    {
      "id": 12,
      "title": "Course workbook",
      "kind": "pdf",
      "mime_type": "application/pdf",
      "byte_size": 1048576,
      "product_id": 55,
      "product_title": "Digital course",
      "order_line_id": 301,
      "granted_at": "2026-05-16T10:00:00Z",
      "source": "order",
      "download_url": "https://api.fikashop.app/shop/api/digital-assets/download/{signed-token}/",
      "download_expires_at": "2026-05-16T10:05:00Z"
    }
  ]
}
```


| Response                   | Meaning                                                                       |
| -------------------------- | ----------------------------------------------------------------------------- |
| `200` + `assets: []`       | No grants yet (unpaid), no digital lines, no files on product, or guest order |
| `403` / `404`              | Permission or unknown order                                                   |
| `200` + non-empty `assets` | User may download each item                                                   |


**Recommended UI**

1. Fetch order detail first; compute `hasDigitalLines` and `downloadsEnabled` ([C.5](#c5-when-downloads-are-available)).
2. Only call `…/assets/` when `downloadsEnabled` is true (avoids noisy empty calls on pending cash orders).
3. Render a list: title, product title, kind, size, primary action **Download**.
4. On status change to `payment_authorized`, refetch `…/assets/` (grants are created server-side).

### C.7 Downloading purchased files

`download_url` values are **short-lived signed links** (typically a few minutes). The file bytes are served from:

```http
GET /shop/api/digital-assets/download/{signed-token}/ HTTP/1.1
Host: api.fikashop.app
```

The token embeds authorization; callers usually **do not** send `Authorization` on this GET. Throttling applies per deployment.

**Refresh an expired link** (authenticated as the grant owner):

```http
POST /shop/api/digital-assets/assets/{asset_id}/download/ HTTP/1.1
Host: api.fikashop.app
Authorization: Bearer {ACCESS_TOKEN}
Accept: application/json
```

**Response**

```json
HTTP/1.1 200 OK
{
  "download_url": "https://api.fikashop.app/shop/api/digital-assets/download/{new-token}/",
  "download_expires_at": "2026-05-16T10:10:00Z"
}
```

`{asset_id}` is the **digital asset id** returned in the order assets list (same `id` field in each asset object).

**Client download pattern**

1. If `download_url` is missing or `download_expires_at` is in the past (use ~30s skew), call `POST …/assets/{id}/download/` or re-fetch `GET …/orders/{id}/assets/`.
2. Open `download_url` in the system browser, or download to disk:
  - **Web:** `window.open(download_url)` or fetch + blob save.
  - **Native:** HTTP GET to `download_url`; if the URL is same-origin relative, include shop auth headers from your API client when required by your stack.
3. Handle **403** on download as “link expired” → refresh and retry once.

Alternatively, refresh all links by calling `GET …/orders/{id}/assets/` again.

### C.8 Subscription digital products

Products with `access_mode: subscription` (product attribute) use **subscription grants**, not one-time order grants. After the subscription is active, users access files via:

```http
GET /shop/api/digital-assets/library/ HTTP/1.1
Host: api.fikashop.app
Authorization: Bearer {ACCESS_TOKEN}
Accept: application/json
```

Response shape matches order assets (including `download_url`, `download_expires_at`, and optional quota fields such as `downloads_remaining`). Subscription provisioning is outside this guide; use the subscription product integration guide for recurring purchases and library access.

One-time digitals (`access_mode: one_time` or digital class without `access_mode`) use `GET …/orders/{id}/assets/` only.

### C.9 API reference (digital assets)


| Method | Path                                             | Auth                      | Purpose                                      |
| ------ | ------------------------------------------------ | ------------------------- | -------------------------------------------- |
| GET    | `/shop/api/products/{id-or-slug}/digital-assets/` | Optional (public catalog) | Pre-purchase deliverable list + preview URLs |
| GET    | `/shop/api/digital-assets/preview/{token}/`      | None                      | Stream preview file                          |
| GET    | `/shop/api/orders/{id-or-number}/assets/`        | Bearer + `view_order`     | Purchased files for one order                |
| POST   | `/shop/api/digital-assets/assets/{id}/download/` | Bearer                    | Refresh signed download URL                  |
| GET    | `/shop/api/digital-assets/download/{token}/`     | None (signed token)       | Download bytes                               |
| GET    | `/shop/api/digital-assets/library/`              | Bearer                    | All active grants (incl. subscription)       |


`{id-or-number}` on orders accepts the numeric order `id` or the order `number` (a string, may be alphanumeric). `{id-or-slug}` on products accepts the numeric product `id` or its `slug`.

**Staff-only (admin app):**


| Method                | Path                                            | Purpose                                                       |
| --------------------- | ----------------------------------------------- | ------------------------------------------------------------- |
| GET/POST/PATCH/DELETE | `/shop/api/admin/digital-assets/`               | Manage product files (multipart upload on create)             |
| GET                   | `/shop/api/admin/digital-assets/{id}/download/` | Download master file (catalog management, not customer grant) |


### C.10 Frontend checklist

1. **Product list/card:** Optional badge when `is_digital` (from catalog fields).
2. **Product detail:** If `is_digital`, `GET …/products/{id}/digital-assets/`; list files; wire preview buttons to `preview_download_url`.
3. **Checkout:** No change — same basket/checkout as physical products.
4. **Order confirmation / detail:** If any `lines[].product.is_digital`, show downloads area when [eligible](#c5-when-downloads-are-available).
5. **Fetch assets:** `GET …/orders/{id}/assets/` with Bearer + `X-Partner-Id`.
6. **Download:** Use `download_url`; refresh via `POST …/assets/{id}/download/` when expired.
7. **Cash orders:** Explain pending state until `payment_authorized`; refetch assets after payment or status update.
8. **Errors:** Distinguish **403** (permission) from **200 + []** (not ready / no files).
9. **Subscription:** Use `GET …/digital-assets/library/` instead of order assets when `access_mode` is subscription.

### C.11 Troubleshooting empty `assets`


| Symptom                                   | Likely cause                                                             |
| ----------------------------------------- | ------------------------------------------------------------------------ |
| `200` + `[]`, order `pending`             | Payment not authorized yet (common for cash)                             |
| `200` + `[]`, status `payment_authorized` | Product has no active deliverables uploaded; or line product not digital |
| `200` + `[]`, guest order                 | No `order.user` — grants are not created                                 |
| `403` on `…/assets/`                      | Caller lacks `view_order` on this order                                  |
| Had files, now gone                       | Order cancelled/refunded — grants revoked                                |
| Preview works, purchase does not          | Order not authorized; or only preview assets exist on product            |


Partner staff using an admin app should use the **same** `GET /shop/api/orders/{id}/assets/` as the customer app (not the admin catalog download URL) to obtain **purchase-scoped** signed links.

---

## Appendix D: Reference implementation map

Screen-to-endpoint mapping and client module responsibilities: [`reference-client-map.md`](reference-client-map.md) (in the integrator skill pack, next to this guide's vendored copy)

That document lists journey phases, per-section behaviors (session merge, basket cache, payment polling), and links to TypeScript/curl examples.

---

## Appendix E: Production considerations

| Topic | Guidance |
| ----- | -------- |
| **CORS** | Browser storefronts need the API host to allow your origin. Probe before you build: `curl -i -X OPTIONS {API_BASE}/shop/api/products/ -H 'Origin: https://your-shop.example' -H 'Access-Control-Request-Method: GET'` — a correct deployment answers the preflight with `Access-Control-Allow-Origin` echoing your origin (plus `Vary: Origin`). If the preflight returns no allow-origin header (or the browser console shows a CORS error), your origin is not allowlisted: send the exact origin to whoever issued your `{PARTNER_ID}` and ask for it to be added. Server-to-server and mobile clients are not subject to CORS. |
| **Rate limits** | Shop catalog/basket/checkout endpoints have **no** application-level throttling by default. Digital asset download refresh is throttled (~30/min per user). Do not hammer list endpoints — use pagination. |
| **Session-Id** | **Required** for any flow with a cart ([Conventions](#conventions)). Persist locally; never rotate UUID on login. |
| **Checkout retries** | Client disable + recommended stable `Idempotency-Key` for guest and authenticated checkout ([Checkout idempotency](#checkout-idempotency-and-double-submit)). |
| **Payment polling** | Prefer `GET /orders/{id}/` after capture; use `GET …/checkout/payment-states/{id}/` for a lighter response. Poll 2–5s for async gateways. |
| **Webhooks** | `POST /payments/webhook/{variant}/` is server-side only. Storefronts poll order/payment state; do not expect client webhooks. |
| **reCAPTCHA / fraud** | Off by default: with no deployment captcha settings, `POST /checkout/` accepts no `recaptcha` field and none is required. If a deployment enables it, checkout validation returns `406` with a `recaptcha` key in the error body (same shape as other field errors) — obtain a reCAPTCHA v3 token for the deployment's configured action using the **site key in your integration handover**, and retry the same checkout (same `Idempotency-Key`) with `"recaptcha": "<v3 token>"` added at the top level of the checkout body. Tokens are single-use and short-lived: fetch a fresh one per attempt, never reuse a cached token. |
| **Cash / COD** | Storefront cannot call `complete-deferred-payment` ([§10.7](#107-deferred-payment-staff-only--not-for-storefront-clients)). Show confirmation; digital goods unlock after staff collection. |
| **Secrets** | Keep OIDC `client_secret` (if confidential client) and refresh tokens off the client in pure SPA setups; use PKCE public clients where supported. |
| **TLS** | Always use `https://` for `{API_BASE}` and `{OIDC_ISS}` in production. |
