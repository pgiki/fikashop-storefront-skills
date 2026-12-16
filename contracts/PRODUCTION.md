# Storefront production

From [docs/storefront-integration.md Appendix E](../docs/storefront-integration.md#appendix-e-production-considerations). Troubleshooting: [docs/TROUBLESHOOTING.md](../docs/TROUBLESHOOTING.md).

| Topic | Guidance |
|-------|----------|
| **CORS** | Probe the preflight before building: `curl -i -X OPTIONS {API_BASE}/shop/api/products/ -H 'Origin: https://your-shop.example' -H 'Access-Control-Request-Method: GET'` must return `Access-Control-Allow-Origin` echoing your origin. If it does not, your origin is not allowlisted — send the exact origin to whoever issued your `{PARTNER_ID}`. Non-browser clients are unaffected. |
| **Rate limits** | Shop catalog/basket/checkout: no default app throttling. Digital download refresh ~30/min per user. Use pagination. |
| **Session-Id** | Required for cart. Persist locally; never rotate UUID on login. |
| **Checkout retries** | Send a stable `Idempotency-Key`; reuse it for the same retry, and disable double-submit while the request is in flight. |
| **Payment polling** | Prefer `GET /orders/{id}/` after capture; `GET …/checkout/payment-states/{id}/` returns a lighter response. Poll 2–5s for async gateways. |
| **Webhooks** | `POST /payments/webhook/{variant}/` is server-side only. Storefronts poll order state. |
| **reCAPTCHA** | Off by default. If enabled for a deployment, a captcha-less checkout fails `406` with a `recaptcha` error key; retry the same checkout (same `Idempotency-Key`) with a fresh v3 token as top-level `"recaptcha"` (site key is in your integration handover; tokens are single-use). |
| **Cash / COD** | Storefront cannot call `complete-deferred-payment`. Show confirmation; digital goods unlock after staff collection. |
| **Secrets** | No `client_secret` in SPA bundles; use PKCE public clients. |
| **TLS** | Always `https://` for `{API_BASE}` and `{OIDC_ISS}`. |

## Payment capture checklist

- [ ] Use `payments[].reference` from order, not order id
- [ ] POST to `{API_BASE}/payments/process/{reference}/` (not `shop/api`)
- [ ] Handle `redirect` status for card/hosted checkout
- [ ] Poll until terminal success or show pending + retry from order history
- [ ] Prefill `input_fields` from shipping address and user profile

## Checkout checklist

- [ ] `X-Partner-Id` on checkout and payment-methods
- [ ] `Session-Id` on checkout
- [ ] `shipping_address.country` is ISO-2
- [ ] `location.coordinates` = `[lng, lat]`
- [ ] Payment key = `method_type`, `variant` = `code`
- [ ] Disable submit button during `POST /checkout/`

## Reference deployment

| Item | Value |
|------|-------|
| Reference API | `https://api.fikashop.app` (custom deployments may differ; use your assigned host) |
| Demo partner | **None.** This pack ships no demo store or credentials, and the reference host has no guaranteed demo partner — obtain `{PARTNER_ID}` (and OIDC details if needed) with your integration handover |
| OpenAPI | Swagger UI `{API_BASE}/docs/`; spec `{API_BASE}/docs/schema/` / `{API_BASE}/docs/openapi.yaml` |
