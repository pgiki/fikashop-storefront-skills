# Storefront fixtures

Example JSON payloads for agent tests and codegen. Source: [docs/storefront-integration.md](../../docs/storefront-integration.md).

**Related:** [INTEGRATION.md](../INTEGRATION.md) · [PAYMENT-FIELDS.md](../PAYMENT-FIELDS.md) · [status-map.json](../status-map.json)

| File | Endpoint / use |
|------|----------------|
| [start-session.json](start-session.json) | `GET /shop/api/start-session/` response |
| [partner-detail.json](partner-detail.json) | `GET /partners/{id}/` store profile + gating fields + `storefront` flags |
| [partner-categories.json](partner-categories.json) | `GET /partners/{id}/categories/` paginated menu (categories only) |
| [voucher-unknown.json](voucher-unknown.json) | `POST /basket/add-voucher/` `406` — `non_field_errors` body |
| [guest-checkout-order.json](guest-checkout-order.json) | Guest checkout response fields and token handoff |
| [basket.json](basket.json) | `GET /shop/api/basket/` with lines |
| [add-product-request.json](add-product-request.json) | `POST /basket/add-product/` body |
| [shipping-methods-request.json](shipping-methods-request.json) | `POST /basket/shipping-methods/` body |
| [shipping-methods-response.json](shipping-methods-response.json) | `POST /basket/shipping-methods/` response |
| [shipping-method-overflow-warning.json](shipping-method-overflow-warning.json) | Optional warehouse overflow warning on a quote |
| [payment-methods-available.json](payment-methods-available.json) | `GET …/payment-methods/available/` |
| [payment-method-currencies.json](payment-method-currencies.json) | `GET …/payment-methods/currencies/` |
| [checkout-request.json](checkout-request.json) | `POST /checkout/` M-Pesa delivery |
| [checkout-request-by-id.json](checkout-request-by-id.json) | `POST /checkout/` M-Pesa delivery — basket id + `user_address` only (no inline `shipping_address`) |
| [guest-checkout-request.json](guest-checkout-request.json) | `POST /checkout/` guest cash pickup |
| [checkout-order-mpesa.json](checkout-order-mpesa.json) | `POST /checkout/` response (pending payment) |
| [checkout-order-wallet.json](checkout-order-wallet.json) | `POST /checkout/` wallet payment |
| [checkout-order-cash-empty-payments.json](checkout-order-cash-empty-payments.json) | COD — `payments: []` |
| [checkout-425.json](checkout-425.json) | Concurrent checkout response; retry same key after `Retry-After` |
| [currency-400.json](currency-400.json) | Unsupported currency with `supported_currencies` |
| [order-detail.json](order-detail.json) | `GET /orders/{id}/` for payment UI |
| [payment-states.json](payment-states.json) | `GET …/checkout/payment-states/{id}/` |
| [payment-capture-request.json](payment-capture-request.json) | `POST /payments/process/{reference}/` |
| [payment-capture-success.json](payment-capture-success.json) | Capture STK success |
| [payment-capture-redirect.json](payment-capture-redirect.json) | Payment capture `redirect` status (provider redirect) |
| [hosted-session-create-request.json](hosted-session-create-request.json) | `POST /checkout/sessions/` create body (partner server) |
| [hosted-session.json](hosted-session.json) | `POST /checkout/sessions/` create response (`?token=` hosted URL) |
| [hosted-session-resolve.json](hosted-session-resolve.json) | `GET /checkout/sessions/resolve/` response (basket + partner, no partner metadata) |
| [hosted-checkout-submit-request.json](hosted-checkout-submit-request.json) | `POST /checkout/sessions/submit/` body |
| [hosted-payment-status.json](hosted-payment-status.json) | `GET /checkout/sessions/payment-status/` async processing response |
| [hosted-webhook-async-payment-succeeded.json](hosted-webhook-async-payment-succeeded.json) | `checkout.session.async_payment_succeeded` webhook payload |
| [product-detail-digital.json](product-detail-digital.json) | `GET /products/{id}/` digital product |
| [product-detail-modifiers.json](product-detail-modifiers.json) | `GET /products/{id}/` with modifier groups |
| [order-receipt.json](order-receipt.json) | `GET /orders/{id}/receipt/` |
