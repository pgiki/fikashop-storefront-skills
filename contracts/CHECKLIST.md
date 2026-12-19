# Quick-start checklist

Integrator QA list before go-live. Detailed steps: [docs/storefront-integration.md §13](../docs/storefront-integration.md#13-quick-start-checklist).

- [ ] Obtain the API host, `{PARTNER_ID}` and optional OIDC client details from the organization providing the store
- [ ] Configure API host, partner identifier and default country; configure OIDC only if sign-in is required ([GETTING-STARTED.md](../docs/GETTING-STARTED.md))
- [ ] Bootstrap HTTP client: `X-Partner-Id`, persisted `Session-Id: SID:ANON:{hostname}:{uuid}`, 401 refresh
- [ ] Store home: `GET /shop/api/partners/{PARTNER_ID}/` (profile + gating: `is_open`, `min_order_amount`, `storefront.allow_anonymous_checkout`) **and** `GET …/categories/` (menu only)
- [ ] Menu: `GET /products/?partner={PARTNER_ID}` (header alone does not filter) → detail → `POST /basket/add-product/` with `options` / `modifier_groups`
- [ ] Optional collections: `GET /ranges/?partner={PARTNER_ID}` → `GET /products/?partner={PARTNER_ID}&range={id}` ([CATALOG.md](CATALOG.md#product-groups-ranges))
- [ ] Optional promo code: `POST /basket/add-voucher/` or `DELETE /basket/vouchers/{code}/` → refresh basket totals ([INTEGRATION.md](INTEGRATION.md#voucher-promo-code))
- [ ] Delivery address (local + coordinates); `POST /basket/shipping-methods/`
- [ ] Checkout: `GET …/payment-methods/available/`; use guest checkout only if enabled for the store
- [ ] `POST /shop/api/checkout/` with `Idempotency-Key`; include `shipping_address`, `user_address`, or both as appropriate
- [ ] If `order.payments.length > 0`: `GET /orders/{id}/` → `POST /payments/process/{reference}/` with `action: capture`
- [ ] Poll order until payment is resolved; retain/send `X-Order-Token` for guest orders
- [ ] Show confirmation + optional `GET …/receipt/?format=pdf&document=receipt`
- [ ] **Optional hosted checkout:** partner staff create/obtain `X-Partner-Checkout-Key` in FikaShop Admin/Mobile → API keys (shown once; exact HTTPS return origins set at creation/rotation) or from the FikaShop operator, and store it on the partner server only; partner server creates session with the key + shopper `Session-Id` + `Idempotency-Key`; redirects to `session.url` (`?token=…`, never logged); hosted page uses `X-Hosted-Checkout-Token`; verify `payment_status === "paid"` server-side and handle signed `checkout.session.*` webhooks before fulfillment ([HOSTED-CHECKOUT.md](HOSTED-CHECKOUT.md))
- [ ] Digital products: [DIGITAL-ASSETS.md](DIGITAL-ASSETS.md)
- [ ] Review [PRODUCTION.md](PRODUCTION.md) (CORS, polling, captcha, secrets)
- [ ] Map screens to API tasks: [reference-client-map.md](../docs/reference-client-map.md)

## Smoke test (curl)

See [docs/examples/curl/smoke-test.sh](../docs/examples/curl/smoke-test.sh).
