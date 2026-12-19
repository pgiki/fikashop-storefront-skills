# Getting started

Prerequisites and first successful API call for a **single-partner** fikashop storefront.

## What FikaChu provisions

| Item | Example | You send as |
| ---- | ------- | ----------- |
| Partner store | Store provisioned for your integration | `X-Partner-Id: {PARTNER_ID}` (numeric ID or code) |
| API host | `https://api.fikashop.app` | `API_BASE` |
| Identity provider | `https://oidc.fikachu.com` | `OIDC_ISS` |
| OIDC client | Public app registration (if sign-in is needed) | `OIDC_CLIENT_ID` + redirect URI |
| Partner checkout key (optional hosted checkout) | `sk_fika_{test\|live}_…` created by partner staff | `X-Partner-Checkout-Key` (partner server only) |

You do **not** onboard stores via the storefront API. Ask the organisation operating your store for the API host, partner identifier, and (if needed) public OIDC client/redirect URI. There are no self-service demo credentials in this skill pack.

If you use optional hosted checkout, partner staff can create and manage the `X-Partner-Checkout-Key` in **FikaShop Admin → Settings → Security → API keys → Partner checkout keys**, or in **FikaShop Mobile → Settings → Developer → API keys** for staff/superuser accounts; otherwise ask the FikaShop operator. Choose test/live mode and the exact HTTPS return origins when creating the key. The full key is shown once—store it only in your partner server's secret manager and never in a browser or mobile storefront bundle. Rotating replaces the key and revokes the old one immediately; revoking disables it immediately.

## Environment variables

| Variable | Example | Purpose |
| -------- | ------- | ------- |
| `API_BASE` | `https://api.fikashop.app` | Shop + payments host |
| `OIDC_ISS` | `https://oidc.fikachu.com` | Authorize, token, userinfo |
| `OIDC_CLIENT_ID` | `your-client-id` | OAuth2 public client (PKCE) |
| `OIDC_REDIRECT_URI` | `https://your-store.com/auth` | Must match IdP registration |
| `PARTNER_ID` | supplied ID or store code | `X-Partner-Id` on every shop call, plus `?partner={PARTNER_ID}` on product/range/shipping/payment-method/checkout calls |
| `PARTNER_CHECKOUT_KEY` | `sk_fika_live_…` | **Server-side only** for optional hosted checkout; sent as `X-Partner-Checkout-Key`. Never expose in browser/mobile storefront code |
| `DEFAULT_COUNTRY_CODE` | `TZ` | Fallback ISO-2 for addresses |

Frameworks expose public environment values differently (for example `NEXT_PUBLIC_*`, `VITE_*`, or `EXPO_PUBLIC_*`). Do not put an OIDC client secret in a browser or mobile bundle.

## Session-Id (required for cart)

Format: `SID:{ANON|AUTH}:{api_hostname}:{uuid}`

1. Generate UUID v4 on first visit.
2. Persist in durable storage appropriate to your app. Keep refresh tokens server-side where possible on web; use secure platform storage on native.
3. On login: keep the **same UUID**, change `ANON` → `AUTH`, call `GET /shop/api/start-session/`.
4. On logout: clear tokens and create a **new** anon session.

See [docs/examples/client-setup.ts](examples/client-setup.ts).

## OIDC setup

1. If shoppers need accounts, register a **public** OAuth2 client at the supplied OIDC issuer with your redirect URI.
2. Use **Authorization Code + PKCE** (`S256`).
3. Scopes: `openid profile email phone offline_access` (for refresh tokens).
4. See [docs/examples/oidc-pkce-flow.md](examples/oidc-pkce-flow.md).

## First API call

Set the API host and partner identifier supplied for your integration, then verify the store scope and catalog:

```bash
export API_BASE="https://api.fikashop.app"
export PARTNER_ID="YOUR_PARTNER_ID"
API_HOST="$(python3 -c 'import sys, urllib.parse; print(urllib.parse.urlparse(sys.argv[1]).hostname)' "$API_BASE")"
export SESSION_ID="SID:ANON:${API_HOST}:$(python3 -c 'import uuid; print(uuid.uuid4())')"

# Store profile + gating fields (is_open, min_order_amount, storefront flags)
curl -sS "${API_BASE}/shop/api/partners/${PARTNER_ID}/" \
  -H "X-Partner-Id: ${PARTNER_ID}" \
  -H "Session-Id: ${SESSION_ID}" \
  -H "Accept: application/json" | head -c 500

# Menu categories (paginated envelope, categories only — no profile fields)
curl -sS "${API_BASE}/shop/api/partners/${PARTNER_ID}/categories/" \
  -H "X-Partner-Id: ${PARTNER_ID}" \
  -H "Session-Id: ${SESSION_ID}" \
  -H "Accept: application/json" | head -c 500
```

Or run the [curl examples](examples/curl/README.md) — start with [smoke-test.sh](examples/curl/smoke-test.sh). Optional curated shelves: [list-ranges.sh](examples/curl/list-ranges.sh).

## API reference tools

| Tool | URL |
| ---- | --- |
| OpenAPI (schemas) | `{API_BASE}/docs/` |

## Next steps

| Step | Doc |
| ---- | --- |
| Full journey | [storefront-integration.md](storefront-integration.md) |
| Agent fast path | [contracts/INTEGRATION.md](../contracts/INTEGRATION.md) |
| Optional hosted checkout | [contracts/HOSTED-CHECKOUT.md](../contracts/HOSTED-CHECKOUT.md) |
| QA checklist | [contracts/CHECKLIST.md](../contracts/CHECKLIST.md) |
| Reference client map | [reference-client-map.md](reference-client-map.md) |

## Framework notes

| Stack | Session-Id storage | Notes |
| ----- | ------------------ | ----- |
| SPA (Vite/CRA) | Durable browser storage or a server-side session/BFF | Use public build-time environment values; handle 401 refresh |
| Next.js | Prefer server-side session/BFF; if client-side, persist deliberately | Do not generate a new UUID per SSR request |
| Expo / RN | Secure platform storage with an in-memory token adapter | Use the API host name in `Session-Id`; do not expose confidential client secrets |

Access tokens in browser storage are exposed to same-origin script execution. For production web apps, consider a backend-for-frontend (BFF) that keeps refresh tokens server-side. The TypeScript client example uses injected storage; adapt it to your app's environment.
